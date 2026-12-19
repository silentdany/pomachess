// Scénarios du plan de test (docs/plan-de-test.md), joués contre le faux Lichess.
// Prérequis : bash e2e/start.sh (appli sur 3001, faux Lichess sur 4100, branche Neon de test).
// Usage : node e2e/scenarios.mjs [filtre]   ex. « node e2e/scenarios.mjs 5. »

import assert from "node:assert/strict";

import { neon } from "@neondatabase/serverless";

import { APP, Browser, mock, text } from "./client.mjs";

const dbHost = process.env.E2E_DB_HOST;
if (!dbHost || !(process.env.DATABASE_URL ?? "").includes(`@${dbHost}`)) {
  // Garde-fou : uniquement la branche Neon de test.
  console.error("DATABASE_URL doit viser la branche Neon de test (E2E_DB_HOST).");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const TEAM = "mockclub";
const filter = process.argv[2] ?? "";

// ---------- mini exécuteur ----------

const results = [];
async function t(id, name, fn) {
  if (filter && !id.startsWith(filter)) return;
  try {
    await fn();
    results.push({ id, name, ok: true });
    console.log(`ok   ${id} ${name}`);
  } catch (error) {
    results.push({ id, name, ok: false, error: error.message });
    console.log(`FAIL ${id} ${name}\n     ${error.message.split("\n").slice(0, 6).join("\n     ")}`);
  }
}
const has = (html, s) => assert.ok(text(html).includes(s), `texte absent : « ${s} »`);
const hasNot = (html, s) => assert.ok(!text(html).includes(s) && !html.includes(s), `texte présent : « ${s} »`);
const ok = (r) => assert.ok(r.result?.ok, `action refusée : ${JSON.stringify(r.result ?? r.raw.slice(0, 300))}`);

// ---------- mise en place ----------

// « fresh » change à chaque lancement : le cache d'activité (indexé par la liste des
// élèves) est alors relu au lieu de resservir celui d'un lancement précédent.
const fresh = `n${Date.now().toString(36)}`;
const USERS = ["maitre", "alice", "bob", "carla", "dodo", "zoe", fresh].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
await mock("reset", {
  users: USERS,
  teams: { [TEAM]: { leaders: ["maitre"], members: ["maitre", "alice", "bob", "carla", "dodo", fresh] } },
});
await sql`delete from schools where lichess_team_id = ${TEAM}`;
const [school] = await sql`insert into schools (name, lichess_team_id, timezone) values ('École test', ${TEAM}, 'Europe/Paris') returning id`;
await sql`delete from staff where lichess_id = 'maitre'`;
await sql`insert into staff (lichess_id, school_id, role) values ('maitre', ${school.id}, 'teacher')`;

const maitre = new Browser("maitre");
const alice = new Browser("alice");
const bob = new Browser("bob");
const carla = new Browser("carla");
await maitre.login("maitre", "maitre");
await alice.login("alice");
await bob.login("bob");
await carla.login("carla");

async function groupId(name) {
  const [g] = await sql`select id from groups where school_id = ${school.id} and name = ${name}`;
  return g?.id;
}
function ruleForm({ ouvert = "groupe", cadences = [10, 15, 30], horaires = null, weekend = true } = {}) {
  const f = new FormData();
  f.set("ouvert", ouvert);
  for (const c of cadences) f.append("cadence", String(c));
  if (horaires) {
    f.set("horaires", "on");
    f.set("de", horaires[0]);
    f.set("a", horaires[1]);
  }
  if (weekend) f.set("weekend", "on");
  return f;
}
async function groupRule(name, opts) {
  return maitre.action(`/maitre/groupes/${await groupId(name)}`, "maitre/actions.ts#enregistrerReglesGroupe", [
    await groupId(name),
    null,
    ruleForm(opts),
  ]);
}
async function schoolRule(opts) {
  return maitre.action("/maitre/reglages", "maitre/actions.ts#enregistrerReglesEcole", [null, ruleForm(opts)]);
}

// ---------- 2. Connexion et session ----------

await t("2.1", "élève : scopes minimaux, arrivée sur Ma classe", async () => {
  const b = new Browser("eleve");
  const to = await b.login("dodo");
  assert.equal(b.lastScopes, "board:play challenge:read challenge:write tournament:write");
  assert.match(to, /\/classe$/);
  assert.ok(b.jar.has("session"));
});

await t("2.2", "maître : scopes d'équipe, arrivée sur le tableau de bord", async () => {
  const b = new Browser("prof");
  const to = await b.login("maitre", "maitre");
  assert.ok(b.lastScopes.includes("team:read") && b.lastScopes.includes("team:lead"));
  assert.match(to, /\/maitre$/);
});

await t("2.3", "élève sur /maitre : renvoyé vers Ma classe", async () => {
  const p = await alice.page("/maitre");
  assert.ok(p.redirected, `pas de redirection (statut ${p.status})`);
  assert.match(p.location, /\/classe$/);
});

await t("2.3b", "maître entré comme élève : message", async () => {
  const b = new Browser("maitre-eleve");
  await b.login("maitre", "eleve");
  has((await b.page("/maitre")).html, "Vous êtes entré comme élève");
});

await t("2.4", "Annuler sur Lichess : message doux", async () => {
  const b = new Browser("refus");
  const res = await b.fetch("/auth/lichess");
  const state = new URL(res.headers.get("location")).searchParams.get("state");
  const back = await b.fetch(`/auth/callback?error=access_denied&state=${state}`);
  const home = await b.page(back.headers.get("location").replace(APP, ""));
  has(home.html, "Tu n'as pas dit oui sur Lichess");
});

await t("2.5", "Sortir : cookie effacé, token révoqué", async () => {
  const b = new Browser("sortie");
  await b.login("bob");
  const before = (await mock("state")).tokens;
  await b.action("/classe", "auth/actions.ts#signOut", []);
  assert.ok(!b.jar.has("session"), "cookie session encore là");
  assert.equal((await mock("state")).tokens, before - 1);
});

await t("2.6", "sans session : toutes les pages renvoient à l'accueil", async () => {
  const b = new Browser("anonyme");
  for (const path of ["/classe", "/partie/abcdefgh", "/mes-parties", "/mes-parties/abcdefgh", "/maitre", "/maitre/reglages"]) {
    const p = await b.page(path);
    assert.ok([302, 307].includes(p.status), `${path} : ${p.status}`);
  }
});

// ---------- 3. Espace maître ----------

await t("3.1", "tableau de bord complet", async () => {
  const p = await maitre.page("/maitre");
  for (const s of ["Tableau de bord", "Nouveau groupe", "Activité", "Événements"]) has(p.html, s);
});

await t("3.2", "demande d'adhésion affichée sans son message", async () => {
  await mock("request", { team: TEAM, user: "zoe", message: "MESSAGE-SECRET-DE-ZOE" });
  const p = await maitre.page("/maitre");
  has(p.html, "Zoe");
  hasNot(p.html, "MESSAGE-SECRET-DE-ZOE");
});

await t("3.3", "refuser puis accepter une demande", async () => {
  ok(await maitre.action("/maitre", "maitre/actions.ts#repondreDemande", ["zoe", "decline"]));
  await mock("request", { team: TEAM, user: "zoe", message: "encore" });
  ok(await maitre.action("/maitre", "maitre/actions.ts#repondreDemande", ["zoe", "accept"]));
  const team = (await mock("state")).teams.find((x) => x.id === TEAM);
  assert.ok(team.members.includes("zoe"));
  has((await maitre.page("/maitre")).html, "membres du club sans groupe");
});

await t("3.4", "créer des groupes", async () => {
  for (const nom of ["Test", "Classe A", "Jetable"]) {
    const f = new FormData();
    f.set("nom", nom);
    f.set("creneau", "Mardi 16 h");
    // Succès = redirection vers la page du groupe créé.
    await maitre.action("/maitre", "maitre/actions.ts#creerGroupe", [null, f]);
    assert.ok(await groupId(nom), `groupe ${nom} non créé`);
  }
  const f = new FormData();
  f.set("nom", "test");
  const dup = await maitre.action("/maitre", "maitre/actions.ts#creerGroupe", [null, f]);
  assert.equal(dup.result?.ok, false, "nom en double accepté");
  has((await maitre.page("/maitre")).html, "Classe A");
});

await t("3.5", "ajouter des élèves : membres du club seulement", async () => {
  const add = async (group, ids) => {
    const f = new FormData();
    for (const id of ids) f.append("eleve", id);
    return maitre.action(`/maitre/groupes/${await groupId(group)}`, "maitre/actions.ts#ajouterEleves", [await groupId(group), null, f]);
  };
  ok(await add("Test", ["alice", "bob", "maitre"]));
  ok(await add("Classe A", ["carla", "dodo"]));
  const bad = await add("Classe A", ["lichess"]);
  assert.equal(bad.result?.ok, false);
  assert.match(bad.result.message, /pas dans le club : lichess/);
});

await t("3.6", "pause puis réactiver", async () => {
  const g = await groupId("Test");
  const pills = async () => (text((await maitre.page(`/maitre/groupes/${g}`)).html).match(/En pause(?!,)/g) ?? []).length;
  ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "bob", true]));
  assert.equal(await pills(), 1, "pastille « En pause » absente");
  ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#mettreEnPause", [g, "bob", false]));
  assert.equal(await pills(), 0, "pastille « En pause » restée");
});

await t("3.7", "retirer un élève, supprimer un groupe", async () => {
  const g = await groupId("Jetable");
  const f = new FormData();
  f.append("eleve", "dodo");
  ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#ajouterEleves", [g, null, f]));
  ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#retirerEleve", [g, "dodo"]));
  ok(await maitre.action(`/maitre/groupes/${g}`, "maitre/actions.ts#supprimerGroupe", [g]));
  assert.equal(await groupId("Jetable"), undefined);
});

await t("3.8", "règles d'école et de groupe", async () => {
  ok(await schoolRule({ cadences: [10, 15, 30] }));
  ok(await groupRule("Test", { cadences: [10, 15, 30] }));
  const p = await maitre.page(`/maitre/groupes/${await groupId("Test")}`);
  has(p.html, "Règles du groupe");
  const bad = await schoolRule({ cadences: [] });
  assert.equal(bad.result?.ok, false, "règle sans cadence acceptée");
});

await t("3.x", "un élève ne peut pas appeler une action du maître", async () => {
  const r = await alice.action("/classe", "maitre/actions.ts#creerGroupe", [null, (() => { const f = new FormData(); f.set("nom", "Pirate"); return f; })()]);
  assert.notEqual(r.result?.ok, true);
  assert.equal(await groupId("Pirate"), undefined);
});

// ---------- bilan ----------

// Suite : élèves, parties, événements, activité (scenarios-jeu.mjs).
const { run } = await import("./scenarios-jeu.mjs");
await run({ t, has, hasNot, ok, sql, school, maitre, alice, bob, carla, groupId, groupRule, schoolRule, TEAM, fresh });

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} réussis`);
process.exit(failed.length ? 1 : 0);
