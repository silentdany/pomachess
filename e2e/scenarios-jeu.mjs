// Suite des scénarios : côté élève, parties, rondes, suisse, activité, règles transverses.
// Lancé par scenarios.mjs, qui fournit le contexte (navigateurs connectés, base de test).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { APP, Browser, mock, sleep, text } from "./client.mjs";

const DAY = 24 * 3600_000;

export async function run(ctx) {
  const { t, has, hasNot, ok, sql, school, maitre, alice, bob, carla, groupId, groupRule, schoolRule } = ctx;
  const dodo = new Browser("dodo");
  await dodo.login("dodo");
  const zoe = new Browser("zoe");
  await zoe.login("zoe");
  const all = { maitre, alice, bob, carla, dodo, zoe };

  // ---------- aides ----------

  // formatToParts : en français, l'heure seule s'écrit « 22 h ».
  const parisHour = () =>
    Number(
      new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" })
        .formatToParts(new Date())
        .find((p) => p.type === "hour").value,
    );
  const isWeekend = () =>
    ["sam.", "dim."].includes(new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "Europe/Paris" }).format(new Date()));
  /** Plage horaire qui exclut l'heure actuelle à Paris. */
  const closedHours = () => {
    const h = parisHour();
    const [a, b] = h <= 20 ? [h + 2, h + 3] : [h - 3, h - 2];
    return [`${String(a).padStart(2, "0")}:00`, `${String(b).padStart(2, "0")}:00`];
  };
  const open = { cadences: [10, 15, 30], weekend: true };

  /** Copains d'un élève, d'après les props de « Ma classe ». */
  async function friends(b) {
    const { html } = await b.page("/classe");
    const out = {};
    for (const m of html.matchAll(/\\"id\\":\\"([a-z0-9_-]+)\\",\\"clocks\\":\[([\d,]*)\],\\"available\\":(true|false)/g)) {
      out[m[1]] = { clocks: m[2] ? m[2].split(",").map(Number) : [], available: m[3] === "true" };
    }
    return out;
  }

  const live = {};
  /** Flux d'événements de l'élève (comme « Ma classe » ouverte). */
  async function liveOf(b) {
    if (!live[b.user] || live[b.user].closed) {
      const s = b.stream("/api/evenements");
      s.done.then(() => (s.closed = true));
      live[b.user] = s;
      await s.wait((e) => e.type === "pret");
      await sleep(150);
    }
    return live[b.user];
  }
  function closeLive(b) {
    live[b.user]?.close();
    delete live[b.user];
  }

  function sendChallenge(b, body) {
    return b.stream("/api/defi", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: APP },
      body: JSON.stringify(body),
    });
  }

  /** Défi de a vers b, accepté par b. Rend la partie (id, blancs, noirs). */
  async function startGame(a, b, minutes = 10) {
    const inbox = await liveOf(b);
    const before = inbox.events.length;
    const defi = sendChallenge(a, { adversaire: b.user, minutes });
    const created = await defi.wait((e) => e.type === "defi-cree");
    await inbox.wait((e, i = inbox.events.indexOf(e)) => i >= before && e.type === "defi-recu" && e.id === created.id);
    ok(await b.action("/classe", "classe/actions.ts#accepterDefi", [created.id]));
    await defi.wait((e) => e.type === "defi-fin");
    const game = (await mock("state")).games.find((g) => g.id === created.id);
    const white = game.players.white.user.id === a.user ? a : b;
    return { id: created.id, white, black: white === a ? b : a };
  }

  async function play(game, moves) {
    for (const [i, uci] of moves.entries()) {
      const who = i % 2 === 0 ? game.white : game.black;
      const r = await who.action(`/partie/${game.id}`, "partie/[id]/actions.ts#jouerCoup", [game.id, uci]);
      assert.ok(r.result?.ok !== false, `coup ${uci} refusé : ${JSON.stringify(r.result)}`);
    }
  }
  const gameState = async (id) => (await mock("state")).games.find((g) => g.id === id);

  // État de départ : Test (alice, bob, maitre), Classe A (carla, dodo), règles larges.
  await schoolRule(open);
  await groupRule("Test", open);
  await groupRule("Classe A", open);

  // ---------- 4. Ma classe et règles ----------

  await t("4.1", "grille : seulement son groupe, statuts lus", async () => {
    await mock("online", { id: "bob", online: true });
    const f = await friends(alice);
    assert.deepEqual(Object.keys(f).sort(), ["bob", "maitre"]);
    const res = await alice.fetch("/api/copains/statuts");
    const statuses = await res.json();
    assert.deepEqual(statuses.map((s) => s.id).sort(), ["bob", "maitre"]);
    assert.equal(statuses.find((s) => s.id === "bob").online, true);
  });

  await t("4.2", "groupes fermés : B et C ne se voient pas", async () => {
    assert.ok(!("carla" in (await friends(alice))));
    assert.ok(!("alice" in (await friends(carla))));
  });

  await t("4.3", "« Toute l'école » d'un seul côté : toujours invisibles", async () => {
    ok(await groupRule("Classe A", { ...open, ouvert: "ecole" }));
    assert.ok(!("carla" in (await friends(alice))));
    assert.ok(!("alice" in (await friends(carla))));
  });

  await t("4.4", "« Toute l'école » des deux côtés : visibles", async () => {
    ok(await groupRule("Test", { ...open, ouvert: "ecole" }));
    assert.ok("carla" in (await friends(alice)));
    assert.ok("alice" in (await friends(carla)));
  });

  await t("4.5", "cadences : intersection, rien en commun = pas de défi", async () => {
    ok(await groupRule("Test", { ouvert: "ecole", cadences: [10], weekend: true }));
    ok(await groupRule("Classe A", { ouvert: "ecole", cadences: [15], weekend: true }));
    assert.deepEqual((await friends(alice)).carla.clocks, []);
    const refused = sendChallenge(alice, { adversaire: "carla", minutes: 15 });
    await refused.done;
    assert.equal(refused.events.status, 403);
    ok(await groupRule("Classe A", { ouvert: "ecole", cadences: [10, 15], weekend: true }));
    assert.deepEqual((await friends(alice)).carla.clocks, [10]);
  });

  await t("4.6", "hors horaires : bannière et défi refusé", async () => {
    ok(await groupRule("Test", { ouvert: "ecole", cadences: [10], horaires: closedHours(), weekend: true }));
    has((await alice.page("/classe")).html, "Ce n'est pas l'heure de jouer");
    const refused = sendChallenge(alice, { adversaire: "bob", minutes: 10 });
    await refused.done;
    assert.equal(refused.events.status, 403);
  });

  await t("4.7", "copain hors horaires : « Pas maintenant »", async () => {
    // alice reste dans les horaires (Test ouvert), carla (Classe A) est hors horaires.
    ok(await groupRule("Test", { ouvert: "ecole", cadences: [10], weekend: true }));
    ok(await groupRule("Classe A", { ouvert: "ecole", cadences: [10], horaires: closedHours(), weekend: true }));
    const f = await friends(alice);
    assert.equal(f.carla.available, false);
    has((await alice.page("/classe")).html, "Pas maintenant");
  });

  await t("4.8", "week-end décoché", async () => {
    ok(await groupRule("Classe A", { ouvert: "ecole", cadences: [10], weekend: false }));
    const f = await friends(alice);
    assert.equal(f.carla.available, !isWeekend(), isWeekend() ? "jouable le week-end" : "bloqué en semaine");
  });

  await t("4.9", "élève en pause : message, aucun copain", async () => {
    const g = await groupId("Test");
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "alice", true]));
    try {
      const html = (await alice.page("/classe")).html;
      has(html, "Les parties sont en pause pour toi");
      assert.deepEqual(await friends(alice), {});
      // Chez les copains, un élève en pause n'est pas défiable.
      const seen = (await friends(bob)).alice;
      assert.ok(!seen || !seen.available, "un élève en pause reste défiable");
      const s = sendChallenge(bob, { adversaire: "alice", minutes: 10 });
      await s.done;
      assert.equal(s.events.status, 403);
    } finally {
      ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "alice", false]));
    }
  });

  await t("4.10", "deux groupes : la règle la plus permissive gagne", async () => {
    // dodo est dans Classe A (fermée le week-end) et dans Test (ouvert).
    const g = await groupId("Test");
    const f = new FormData();
    f.append("eleve", "dodo");
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#ajouterEleves", [g, null, f]));
    ok(await groupRule("Classe A", { ouvert: "ecole", cadences: [10], horaires: closedHours(), weekend: true }));
    assert.equal((await friends(alice)).dodo?.available, true);
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#retirerEleve", [g, "dodo"]));
  });

  // Retour à : Test ouvert à l'école, Classe A ouverte à l'école, larges.
  await groupRule("Test", { ...open, ouvert: "groupe" });
  await groupRule("Classe A", { ...open, ouvert: "groupe" });

  await t("4.11", "défi d'un joueur hors périmètre : refusé tout seul, jamais montré", async () => {
    const inbox = await liveOf(alice);
    const before = inbox.events.length;
    const { id } = await mock("challenge", { from: "zoe", to: "alice", limit: 600 });
    await sleep(800);
    const declined = (await mock("state")).log.find((l) => l.what === "decline" && l.id === id);
    assert.ok(declined, "défi pas refusé");
    assert.equal(declined.by, "alice");
    assert.ok(!inbox.events.slice(before).some((e) => e.type === "defi-recu"), "défi montré à l'élève");
  });

  await t("4.12", "défi d'un copain hors horaires : refusé (« later »)", async () => {
    await groupRule("Test", { ...open, ouvert: "groupe", horaires: closedHours() });
    await liveOf(alice);
    const { id } = await mock("challenge", { from: "bob", to: "alice", limit: 600 });
    await sleep(800);
    const declined = (await mock("state")).log.find((l) => l.what === "decline" && l.id === id);
    assert.equal(declined?.reason, "later");
    await groupRule("Test", { ...open, ouvert: "groupe" });
  });

  await t("4.13", "appli fermée : le défi reste sur Lichess (limite connue)", async () => {
    closeLive(alice);
    await sleep(300);
    const { id } = await mock("challenge", { from: "zoe", to: "alice", limit: 600 });
    await sleep(500);
    assert.equal((await mock("state")).challenges.find((c) => c.id === id).status, "created");
    // À la réouverture, Lichess renvoie le défi en attente : il est refusé à ce moment-là.
    await liveOf(alice);
    await sleep(800);
    assert.equal((await mock("state")).challenges.find((c) => c.id === id).status, "declined");
  });

  await t("4.14", "aucun champ texte côté élève", async () => {
    for (const path of ["/classe", "/mes-parties"]) {
      const { html } = await alice.page(path);
      assert.ok(!/<textarea/i.test(html), `${path} : textarea`);
      assert.ok(!/<input(?![^>]*type="(hidden|radio|checkbox|submit)")[^>]*>/i.test(html), `${path} : champ texte`);
    }
  });

  // ---------- 5. Défi et partie ----------

  let mateGame = null;

  await t("5.1", "défi : le copain reçoit la bannière", async () => {
    const inbox = await liveOf(alice);
    const defi = sendChallenge(bob, { adversaire: "alice", minutes: 10 });
    const created = await defi.wait((e) => e.type === "defi-cree");
    const recu = await inbox.wait((e) => e.type === "defi-recu" && e.id === created.id);
    assert.equal(recu.de.id, "bob");
    assert.equal(recu.minutes, 10);
    assert.equal(recu.ronde, false);
    ctx.pending = { defi, id: created.id };
  });

  await t("5.2", "« Pas maintenant » : l'autre est prévenu", async () => {
    const { defi, id } = ctx.pending;
    ok(await alice.action("/classe", "classe/actions.ts#refuserDefi", [id]));
    const fin = await defi.wait((e) => e.type === "defi-fin");
    assert.equal(fin.etat, "refuse");
  });

  await t("5.2b", "annuler son défi : il disparaît chez l'autre", async () => {
    const inbox = await liveOf(alice);
    const defi = sendChallenge(bob, { adversaire: "alice", minutes: 10 });
    const { id } = await defi.wait((e) => e.type === "defi-cree");
    await inbox.wait((e) => e.type === "defi-recu" && e.id === id);
    ok(await bob.action("/classe", "classe/actions.ts#annulerDefi", [id]));
    await inbox.wait((e) => e.type === "defi-fini" && e.id === id && e.raison === "annule").catch(async (error) => {
      const c = (await mock("state")).challenges.find((x) => x.id === id);
      throw new Error(`${error.message} ; défi ${c?.status} ; reçus : ${JSON.stringify(inbox.events.slice(-4))}`);
    });
  });

  await t("5.x", "défis refusés par le serveur : autre origine, hors périmètre, cadence", async () => {
    const other = bob.stream("/api/defi", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://evil.test" },
      body: JSON.stringify({ adversaire: "alice", minutes: 10 }),
    });
    await other.done;
    assert.equal(other.events.status, 403);
    for (const body of [{ adversaire: "carla", minutes: 10 }, { adversaire: "alice", minutes: 5 }, { adversaire: "zoe", minutes: 10 }]) {
      const s = sendChallenge(bob, body);
      await s.done;
      assert.equal(s.events.status, 403, JSON.stringify(body));
    }
  });

  await t("5.4", "« Oui » : la partie commence des deux côtés", async () => {
    const bobLive = await liveOf(bob);
    const game = await startGame(bob, alice);
    await bobLive.wait((e) => e.type === "partie" && e.gameId === game.id);
    await live.alice.wait((e) => e.type === "partie" && e.gameId === game.id);
    ctx.game = game;
  });

  await t("5.5", "flux de partie : joueurs, couleur, état, pas de chat", async () => {
    const { game } = ctx;
    const flux = game.white.stream(`/api/partie/${game.id}/flux`);
    const p = await flux.wait((e) => e.type === "partie");
    assert.equal(p.color, "white");
    assert.equal(p.clock.initial, 600000);
    await flux.wait((e) => e.type === "etat");
    flux.close();
    assert.ok(!JSON.stringify(flux.events).includes("MESSAGE-INTERDIT"), "chat relayé");
    assert.ok(!flux.events.some((e) => !["partie", "etat", "adversaire-parti", "fin"].includes(e.type)), "type inattendu");
  });

  await t("5.6", "annuler avant le premier coup", async () => {
    const { game } = ctx;
    ok(await game.black.action(`/partie/${game.id}`, "partie/[id]/actions.ts#annulerPartie", [game.id]));
    assert.equal((await gameState(game.id)).status, "aborted");
  });

  await t("5.7", "prise en passant, roques (roi vers tour aussi), échec et mat", async () => {
    const game = await startGame(alice, bob);
    // 1.e4 a6 2.e5 d5 3.exd6 e.p. cxd6 4.Nf3 Bg4 5.Be2 Nc6 6.O-O (e1h1) Qd7 7.d4 O-O-O
    await play(game, ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6", "c7d6", "g1f3", "c8g4", "f1e2", "b8c6", "e1h1", "d8d7", "d2d4", "e8c8"]);
    const g = await gameState(game.id);
    assert.equal(g.status, "started");
    assert.ok(g.moves.includes("exd6") && g.moves.includes("O-O") && g.moves.includes("O-O-O"), g.moves);
    // Coup illégal et coup hors tour.
    const bad = await game.white.action(`/partie/${game.id}`, "partie/[id]/actions.ts#jouerCoup", [game.id, "e2e8"]);
    assert.equal(bad.result?.ok, false);
    const notMine = await game.black.action(`/partie/${game.id}`, "partie/[id]/actions.ts#jouerCoup", [game.id, "a6a5"]);
    assert.equal(notMine.result?.ok, false);
    ok(await game.white.action(`/partie/${game.id}`, "partie/[id]/actions.ts#abandonner", [game.id]));
    // Mat du berger inversé : 1.f3 e5 2.g4 Qh4#
    const fool = await startGame(alice, bob);
    await play(fool, ["f2f3", "e7e5", "g2g4", "d8h4"]);
    const done = await gameState(fool.id);
    assert.equal(done.status, "mate");
    assert.equal(done.winner, "black");
    mateGame = fool;
  });

  await t("5.8", "promotion", async () => {
    const game = await startGame(bob, alice);
    await play(game, ["h2h4", "g7g5", "h4g5", "h7h6", "g5h6", "f8g7", "h6g7", "g8f6", "g7h8q"]);
    const g = await gameState(game.id);
    assert.ok(/gxh8=Q\+?$/.test(g.moves), g.moves);
    ctx.promoGame = game;
  });

  await t("5.9", "nulle : proposer, refuser, puis accepter", async () => {
    const game = ctx.promoGame;
    const act = (b, a) => b.action(`/partie/${game.id}`, "partie/[id]/actions.ts#nulle", [game.id, a]);
    const flux = game.white.stream(`/api/partie/${game.id}/flux`);
    await flux.wait((e) => e.type === "etat");
    ok(await act(game.black, "yes"));
    await flux.wait((e) => e.type === "etat" && e.drawOffer === "black");
    ok(await act(game.white, "no"));
    await flux.wait((e, i = flux.events.indexOf(e)) => e.type === "etat" && e.drawOffer === null && i > 2);
    ok(await act(game.white, "yes"));
    ok(await act(game.black, "yes"));
    assert.equal((await gameState(game.id)).status, "draw");
    await flux.wait((e) => e.type === "fin");
  });

  await t("5.10", "recharger en pleine partie : tout revient", async () => {
    const game = await startGame(alice, bob);
    await play(game, ["d2d4", "d7d5", "c2c4"]);
    const flux = game.black.stream(`/api/partie/${game.id}/flux`);
    const etat = await flux.wait((e) => e.type === "etat");
    flux.close();
    assert.deepEqual(etat.moves, ["d2d4", "d7d5", "c2c4"]);
    ctx.goneGame = game;
  });

  await t("5.11", "l'adversaire part : compte à rebours puis victoire", async () => {
    const game = ctx.goneGame;
    const flux = game.white.stream(`/api/partie/${game.id}/flux`);
    await flux.wait((e) => e.type === "etat");
    await mock("gone", { game: game.id, user: game.black.user, claimIn: 0 });
    const gone = await flux.wait((e) => e.type === "adversaire-parti");
    assert.equal(gone.gone, true);
    ok(await game.white.action(`/partie/${game.id}`, "partie/[id]/actions.ts#reclamerVictoire", [game.id]));
    const g = await gameState(game.id);
    assert.equal(g.winner, "white");
    flux.close();
  });

  await t("5.12", "abandon", async () => {
    const game = await startGame(bob, alice);
    await play(game, ["e2e4", "e7e5"]);
    ok(await game.white.action(`/partie/${game.id}`, "partie/[id]/actions.ts#abandonner", [game.id]));
    const g = await gameState(game.id);
    assert.equal(g.status, "resign");
    assert.equal(g.winner, "black");
  });

  await t("5.14", "partie des autres : « interdit »", async () => {
    const game = await startGame(alice, bob);
    const flux = carla.stream(`/api/partie/${game.id}/flux`);
    await flux.wait((e) => e.type === "interdit");
    const move = await carla.action(`/partie/${game.id}`, "partie/[id]/actions.ts#jouerCoup", [game.id, "e2e4"]);
    assert.equal(move.result?.ok, false);
    ok(await game.white.action(`/partie/${game.id}`, "partie/[id]/actions.ts#annulerPartie", [game.id]));
  });

  // ---------- 6. Fin de partie (le rendu visuel est vérifié dans le navigateur) ----------

  await t("6.6", "« Rejouer » : le choix du temps s'ouvre pour ce copain", async () => {
    const { html } = await alice.page("/classe?defier=bob");
    assert.match(html, /\\"initialPick\\":\\"bob\\"/);
  });

  await t("6.7", "« Rejouer » vers un copain en pause ou hors périmètre : rien d'ouvert", async () => {
    const g = await groupId("Test");
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "bob", true]));
    assert.match((await alice.page("/classe?defier=bob")).html, /\\"initialPick\\":null/);
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "bob", false]));
    assert.match((await alice.page("/classe?defier=carla")).html, /\\"initialPick\\":null/);
  });

  // ---------- 7. Mes parties ----------

  await t("7.1", "liste : résultats, adversaires, cadence", async () => {
    await mock("past-game", { white: "alice", black: null, status: "resign", winner: "white", createdAt: Date.now() - 3 * DAY });
    const { html } = await alice.page("/mes-parties");
    for (const s of ["Gagnée", "Perdue", "Nulle", "Annulée", "contre Bob", "10 min", "contre Ordinateur niveau 3"]) has(html, s);
  });

  await t("7.2", "partie annulée : pas de lien", async () => {
    const aborted = (await mock("state")).games.find((g) => g.status === "aborted");
    const { html } = await alice.page("/mes-parties");
    assert.ok(!html.includes(`/mes-parties/${aborted.id}"`));
    assert.ok(html.includes(`/mes-parties/${mateGame.id}"`));
  });

  await t("7.4", "revue : titre, coups transmis au plateau", async () => {
    // Les Noirs ont maté ; les couleurs sont tirées au hasard.
    const winner = mateGame.black;
    const loser = mateGame.white;
    const { html, status } = await winner.page(`/mes-parties/${mateGame.id}`);
    assert.equal(status, 200);
    has(html, `Tu as gagné contre ${loser.user[0].toUpperCase()}${loser.user.slice(1)}`);
    assert.match(html, /Qh4#/);
    has((await loser.page(`/mes-parties/${mateGame.id}`)).html, "Tu as perdu contre");
  });

  await t("7.7", "partie des autres : introuvable", async () => {
    const p = await carla.page(`/mes-parties/${mateGame.id}`);
    assert.ok(!p.html.includes("Qh4#"), "les coups d'une partie des autres sont envoyés");
    assert.ok(!text(p.html).includes("contre"), "la partie des autres s'affiche");
    assert.match(p.html, /<meta name="robots" content="noindex"/, "pas une page introuvable");
    const q = await carla.page("/mes-parties/zzzzzzzz");
    assert.match(q.html, /<meta name="robots" content="noindex"/);
  });

  // ---------- 8. Rondes ----------

  const roundEvent = async () => (await sql`select id from events where school_id = ${school.id} and kind = 'round' order by created_at desc limit 1`)[0]?.id;
  const pairings = async (id) => sql`select board, white, black, game_id from event_pairings where event_id = ${id} order by board`;

  await t("8.1", "créer une ronde : tables tirées, un exempt", async () => {
    const f = new FormData();
    f.set("cadence", "10");
    f.set("nom", "Ronde test");
    for (const id of ["alice", "bob", "carla"]) f.append("joueurs", id);
    const r = await maitre.action("/maitre/evenements", "evenements/actions.ts#creerRonde", [null, f]);
    assert.ok(r.redirect, JSON.stringify(r.result));
    const tables = await pairings(await roundEvent());
    assert.equal(tables.length, 2);
    assert.equal(tables.filter((p) => p.black === null).length, 1, "pas d'exempt");
  });

  await t("8.2", "deuxième ronde refusée", async () => {
    const f = new FormData();
    f.set("cadence", "10");
    for (const id of ["alice", "bob"]) f.append("joueurs", id);
    const r = await maitre.action("/maitre/evenements", "evenements/actions.ts#creerRonde", [null, f]);
    assert.equal(r.result?.ok, false);
  });

  await t("8.3-8.4", "Blancs « Jouer », Noirs reçoivent le défi même hors horaires et hors périmètre", async () => {
    const id = await roundEvent();
    const table = (await pairings(id)).find((p) => p.black);
    const white = all[table.white];
    const black = all[table.black];
    const whitePage = text((await white.page("/classe")).html);
    const at = whitePage.indexOf("Mes parties");
    assert.ok(whitePage.includes("Tu joues contre") && whitePage.includes("avec les Blancs") && whitePage.includes("Jouer"), `${table.white} : ${whitePage.slice(at, at + 400)}`);
    has((await black.page("/classe")).html, "Attends son défi");
    // Les Noirs hors horaires.
    const blackGroup = table.black === "carla" ? "Classe A" : "Test";
    await groupRule(blackGroup, { ...open, horaires: closedHours() });
    const inbox = await liveOf(black);
    const defi = sendChallenge(white, { ronde: id });
    const created = await defi.wait((e) => e.type === "defi-cree");
    const recu = await inbox.wait((e) => e.type === "defi-recu" && e.id === created.id);
    assert.equal(recu.ronde, true);
    ok(await black.action("/classe", "classe/actions.ts#accepterDefi", [created.id]));
    await defi.wait((e) => e.type === "defi-fin" && e.etat === "accepte");
    const flux = black.stream(`/api/partie/${created.id}/flux`);
    const p = await flux.wait((e) => e.type === "partie" || e.type === "interdit");
    flux.close();
    assert.equal(p.type, "partie", "partie de ronde refusée par le relais");
    const g = await gameState(created.id);
    assert.equal(g.players.white.user.id, table.white, "les Blancs ne sont pas ceux de la table");
    assert.equal((await pairings(id)).find((p) => p.board === table.board).game_id, created.id);
    await groupRule(blackGroup, open);
    ctx.roundGame = { id: created.id, white, black };
  });

  await t("8.x", "un élève sans table ne peut pas lancer de défi de ronde", async () => {
    const s = sendChallenge(dodo, { ronde: await roundEvent() });
    await s.done;
    assert.equal(s.events.status, 403);
  });

  await t("8.5", "partie de ronde en cours : « Reprendre »", async () => {
    has((await ctx.roundGame.white.page("/classe")).html, "Reprendre");
  });

  await t("8.6-8.8", "résultats chez le maître, rien de classé chez l'élève", async () => {
    const g = ctx.roundGame;
    await play(g, ["f2f3", "e7e5", "g2g4", "d8h4"]);
    const id = await roundEvent();
    const page = (await maitre.page(`/maitre/evenements/${id}`)).html;
    has(page, "Exempt");
    has(page, "0 – 1");
    has(page, "1 partie finie sur 1");
    const exempt = (await pairings(id)).find((p) => !p.black).white;
    has((await all[exempt].page("/classe")).html, "Pas d'adversaire pour toi cette ronde");
    const done = (await g.black.page("/classe")).html;
    has(done, "Ta partie de la ronde est finie");
    for (const s of ["Classement", "Rang", "Points"]) hasNot(done, s);
  });

  await t("8.9-8.10", "terminer puis supprimer la ronde", async () => {
    const id = await roundEvent();
    ok(await maitre.action(`/maitre/evenements/${id}`, "evenements/actions.ts#terminerRonde", [id]));
    hasNot((await alice.page("/classe")).html, "Ta partie de la ronde");
    const r = await maitre.action(`/maitre/evenements/${id}`, "evenements/actions.ts#supprimerEvenement", [id]);
    assert.ok(r.result?.ok);
    assert.equal((await sql`select count(*)::int as n from event_pairings where event_id = ${id}`)[0].n, 0);
  });

  // ---------- 9. Tournoi suisse ----------

  const swissEvent = async () => (await sql`select id, lichess_id from events where school_id = ${school.id} and kind = 'swiss' order by created_at desc limit 1`)[0];

  await t("9.1-9.2", "créer un suisse : sans chat, non classé, liste fermée", async () => {
    const g = await groupId("Test");
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "maitre", true]));
    const f = new FormData();
    f.set("nom", "Tournoi test");
    f.set("cadence", "10");
    f.set("rondes", "3");
    f.set("pause", "99999999");
    const tomorrow = new Date(Date.now() + DAY).toISOString().slice(0, 10);
    f.set("date", tomorrow);
    f.set("heure", "17:00");
    f.append("groupes", await groupId("Test"));
    f.append("groupes", await groupId("Classe A"));
    const r = await maitre.action("/maitre/evenements", "evenements/actions.ts#creerSuisse", [null, f]);
    assert.ok(r.redirect, JSON.stringify(r.result));
    const created = (await mock("state")).log.find((l) => l.what === "swiss-new");
    assert.equal(created.params.chatFor, "0");
    assert.equal(created.params.rated, "false");
    assert.equal(created.params["clock.limit"], "600");
    assert.deepEqual(created.params["conditions.allowList"].split(",").sort(), ["alice", "bob", "carla", "dodo"]);
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "maitre", false]));
  });

  await t("9.3-9.4", "Participer, Je m'arrête, Participer", async () => {
    const ev = await swissEvent();
    has((await alice.page("/classe")).html, "Participer");
    ok(await alice.action("/classe", "classe/actions.ts#rejoindreTournoi", [ev.id]));
    has((await alice.page("/classe")).html, "Tu participes");
    ok(await alice.action("/classe", "classe/actions.ts#quitterTournoi", [ev.id]));
    ok(await alice.action("/classe", "classe/actions.ts#rejoindreTournoi", [ev.id]));
    ok(await carla.action("/classe", "classe/actions.ts#rejoindreTournoi", [ev.id]));
    const s = (await mock("state")).swisses.find((x) => x.id === ev.lichess_id);
    assert.deepEqual(s.joined.sort(), ["alice", "carla"]);
  });

  await t("9.5", "élève non invité : ni bannière ni inscription", async () => {
    const ev = await swissEvent();
    hasNot((await zoe.page("/classe")).html, "Tournoi test");
    const r = await zoe.action("/classe", "classe/actions.ts#rejoindreTournoi", [ev.id]);
    assert.equal(r.result?.ok, false);
  });

  await t("9.6-9.7", "départ : la partie arrive, jouable même hors périmètre (sans tournamentId, comme le vrai Lichess)", async () => {
    const ev = await swissEvent();
    // alice (Test) et carla (Classe A) ne se voient pas : seul le tournoi les autorise.
    assert.ok(!("carla" in (await friends(alice))));
    const inbox = await liveOf(alice);
    const { games: made } = await mock("swiss-round", { id: ev.lichess_id });
    assert.equal(made.length, 1);
    await inbox.wait((e) => e.type === "partie" && e.gameId === made[0]);
    const flux = alice.stream(`/api/partie/${made[0]}/flux`);
    const p = await flux.wait((e) => e.type === "partie" || e.type === "interdit");
    flux.close();
    assert.equal(p.type, "partie");
    const g = await gameState(made[0]);
    const white = g.players.white.user.id === "alice" ? alice : carla;
    await play({ id: made[0], white, black: white === alice ? carla : alice }, ["e2e4", "e7e5"]);
    ctx.swissGame = made[0];
  });

  await t("9.8-9.9", "maître : classement et commandes ; élève : aucun classement", async () => {
    const ev = await swissEvent();
    const page = (await maitre.page(`/maitre/evenements/${ev.id}`)).html;
    for (const s of ["Classement", "Visible par les maîtres seulement"]) has(page, s);
    ok(await maitre.action(`/maitre/evenements/${ev.id}`, "evenements/actions.ts#lancerRondeSuivante", [ev.id]));
    assert.ok((await mock("state")).swisses.find((x) => x.id === ev.lichess_id).nextRoundAt);
    for (const s of ["Classement", "Rang", "Points"]) hasNot((await alice.page("/classe")).html, s);
    ok(await maitre.action(`/maitre/evenements/${ev.id}`, "evenements/actions.ts#arreterSuisse", [ev.id]));
    assert.equal((await mock("state")).swisses.find((x) => x.id === ev.lichess_id).status, "finished");
  });

  // ---------- 10. Objectif et chiffres du maître ----------
  // Les chiffres sont en cache par liste d'élèves : on ajoute zoe pour forcer une lecture neuve.

  await t("10.1-10.3", "objectif : seules les parties terminées entre élèves de la semaine comptent", async () => {
    await mock("past-game", { white: "dodo", black: "alice", status: "resign", winner: "white", createdAt: Date.now() - 10 * DAY });
    await mock("past-game", { white: "alice", black: "bob", status: "aborted", createdAt: Date.now() - DAY });
    const g = await groupId("Classe A");
    const f = new FormData();
    f.append("eleve", "zoe");
    f.append("eleve", ctx.fresh);
    ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#ajouterEleves", [g, null, f]));
    const students = new Set(["maitre", "alice", "bob", "carla", "dodo", "zoe", ctx.fresh]);
    const monday = mondayParis();
    const expected = (await mock("state")).games.filter(
      (x) =>
        !["aborted", "noStart", "started"].includes(x.status) &&
        x.createdAt >= monday &&
        students.has(x.players.white.user?.id) &&
        students.has(x.players.black.user?.id),
    ).length;
    const html = (await alice.page("/classe")).html;
    has(html, "Objectif de la classe");
    const shown = /(\d+) sur 20/.exec(text(html))?.[1];
    assert.equal(Number(shown), expected, `affiché ${shown}, attendu ${expected}`);
  });

  await t("10.5-10.6", "réglage de l'objectif : bornes, puis atteint", async () => {
    for (const v of ["0", "501", "abc"]) {
      const f = new FormData();
      f.set("objectif", v);
      const r = await maitre.action("/maitre/reglages", "maitre/actions.ts#enregistrerObjectif", [null, f]);
      assert.equal(r.result?.ok, false, `objectif ${v} accepté`);
    }
    const f = new FormData();
    f.set("objectif", "1");
    ok(await maitre.action("/maitre/reglages", "maitre/actions.ts#enregistrerObjectif", [null, f]));
    has((await alice.page("/classe")).html, "bravo, c'est gagné");
  });

  await t("10.7-10.8", "tableau de bord : semaine et « À surveiller »", async () => {
    const html = (await maitre.page("/maitre")).html;
    has(html, "entre élèves cette semaine");
    has(html, "À surveiller");
    // maitre et zoe n'ont jamais joué ; dodo a joué il y a 10 jours.
    // Contenu final de la carte (après le streaming).
    const card = [...html.matchAll(/<div hidden id="S:\d+">([\s\S]*?)<\/div><script>/g)].map((x) => text(x[1])).find((s) => s.includes("À surveiller")) ?? "";
    assert.match(card, /\d+ \/ 1 parties? entre élèves cette semaine, pour un objectif de 1/, card);
    const list = card.split("14 jours :")[1] ?? "";
    // carla ne joue que si le tirage de la ronde (8.1) ne l'a pas mise exempte : sa partie de suisse reste en cours.
    const carlaPlayed = (await mock("state")).games.some(
      (g) =>
        [g.players.white.user?.id, g.players.black.user?.id].includes("carla") &&
        !["aborted", "noStart", "started", "created"].includes(g.status),
    );
    const flagged = ["Zoe", "Maitre", ...(carlaPlayed ? [] : ["Carla"])];
    const fine = ["Dodo", "Bob", "Alice", ...(carlaPlayed ? ["Carla"] : [])];
    for (const name of flagged) assert.ok(list.includes(name), `${name} absent : ${card}`);
    for (const name of fine) assert.ok(!list.includes(name), `${name} signalé à tort : ${card}`);
  });

  await t("10.9", "page de groupe : parties sur 7 jours et dernière partie", async () => {
    const html = text((await maitre.page(`/maitre/groupes/${await groupId("Classe A")}`)).html);
    has(html, "Parties (7 j)");
    has(html, "Dernière partie");
    has(html, "Il y a 10 jours");
    has(html, "Pas depuis 30 jours");
  });

  // ---------- 11. Règles non négociables ----------

  await t("11.2", "base : aucune donnée personnelle ni token", async () => {
    const cols = await sql`select table_name, column_name from information_schema.columns where table_schema = 'public'`;
    const names = cols.map((c) => `${c.table_name}.${c.column_name}`);
    for (const bad of ["token", "email", "first_name", "prenom", "age", "moves", "pgn", "message"]) {
      assert.ok(!names.some((n) => n.split(".")[1].includes(bad)), `colonne suspecte : ${bad}`);
    }
    for (const { table_name } of await sql`select table_name from information_schema.tables where table_schema = 'public'`) {
      const rows = await sql.query(`select * from "${table_name}"`);
      assert.ok(!JSON.stringify(rows).includes("lio_"), `token dans ${table_name}`);
      assert.ok(!JSON.stringify(rows).includes("MESSAGE-SECRET"), `message dans ${table_name}`);
    }
  });

  await t("11.3", "aucun token dans les journaux du serveur", async () => {
    const logs = readFileSync("/tmp/pomachess-e2e-app.log", "utf8");
    assert.ok(!logs.includes("lio_"), "token dans le journal");
  });

  await t("11.4", "cookie de session : httpOnly, SameSite=Lax, Secure en production", async () => {
    const b = new Browser("cookie");
    let res = await b.fetch("/auth/lichess");
    const oauth = new URL(res.headers.get("location"));
    oauth.searchParams.set("login_hint", "alice");
    res = await fetch(oauth, { redirect: "manual" });
    res = await b.fetch(res.headers.get("location"));
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("session="));
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Secure/i);
    assert.ok(!cookie.includes("lio_"), "token en clair dans le cookie");
  });

  await t("11.x", "User-Agent envoyé sur chaque appel à Lichess", async () => {
    const missing = (await mock("state")).log.filter((l) => l.what === "no-user-agent");
    assert.deepEqual(missing, []);
  });

  for (const b of Object.values(all)) closeLive(b);
}

/** Lundi 0 h, heure de Paris, en ms. */
function mondayParis() {
  const now = new Date();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday);
  const day = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day - dow));
  // Minuit à Paris = 23 h ou 22 h UTC la veille : on prend l'heure d'hiver, ce qui suffit en décembre.
  return day.getTime() - 3600_000;
}
