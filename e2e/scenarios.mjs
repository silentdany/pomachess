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
const USERS = ["maitre", "alice", "bob", "carla", "dodo", "zoe", "prof2", "prof3", "prof4", "prof5", fresh].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
await mock("reset", {
  users: USERS,
  teams: {
    [TEAM]: { leaders: ["maitre", "prof4"], members: ["maitre", "alice", "bob", "carla", "dodo", fresh] },
    // Onboarding maître : un club fermé à relier, et un club ouvert (refusé).
    clubneuf: { leaders: ["prof2", "prof3"], members: ["prof2"] },
    clubouvert: { leaders: ["prof2"], members: ["prof2"], open: true },
    // L'équipe d'une classe Lichess : id de la classe, casse comprise.
    AbCd1234: { leaders: ["prof5"], members: ["prof5", "zoe"], clas: true },
  },
});
await sql`delete from schools where lichess_team_id = ${TEAM}`;
const [school] = await sql`insert into schools (name, lichess_team_id, timezone) values ('École test', ${TEAM}, 'Europe/Paris') returning id`;
await sql`delete from staff where lichess_id in ('maitre', 'prof2', 'prof3', 'prof4', 'prof5')`;
await sql`delete from schools where lichess_team_id in ('clubneuf', 'clubouvert', 'AbCd1234')`;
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

// ---------- 12. Onboarding maître ----------

function ecoleForm(nom, club, fuseau = "Europe/Paris") {
  const f = new FormData();
  f.set("nom", nom);
  f.set("club", club);
  f.set("fuseau", fuseau);
  return f;
}

await t("12.1", "maître sans école : renvoyé vers « Créer votre école »", async () => {
  const b = new Browser("prof2");
  const to = await b.login("prof2", "maitre");
  assert.match(to, /\/maitre$/);
  const p = await b.page("/maitre");
  assert.match(p.location ?? "", /\/maitre\/ecole$/);
  const e = await b.page("/maitre/ecole");
  has(e.html, "Créer votre école");
  has(e.html, "Lichess Classes");
  // Un élève sans école reste côté élève.
  const eleve = new Browser("prof3-eleve");
  await eleve.login("prof3");
  assert.match((await eleve.page("/maitre")).location ?? "", /\/classe$/);
});

await t("12.2", "création refusée : lien faux, club inconnu, pas chef, club ouvert", async () => {
  const b = new Browser("prof2-refus");
  await b.login("prof2", "maitre");
  const tries = [
    ["pas un lien !", "Collez le lien"],
    ["lichess.org/team/inconnu", "n'existe pas"],
    [`lichess.org/team/${TEAM}`, "chef de ce club"],
    ["https://lichess.org/team/clubouvert", "ouvert à tous"],
  ];
  for (const [club, msg] of tries) {
    const r = await b.action("/maitre/ecole", "maitre/ecole/actions.ts#creerEcole", [null, ecoleForm("École Test", club)]);
    assert.equal(r.result?.ok, false, `acceptée : ${club}`);
    assert.ok(r.result.message.includes(msg), `message inattendu pour ${club} : ${r.result.message}`);
  }
  const bad = await b.action("/maitre/ecole", "maitre/ecole/actions.ts#creerEcole", [null, ecoleForm("École Test", "clubneuf", "Mars/Olympus")]);
  assert.equal(bad.result?.ok, false, "fuseau inconnu accepté");
  const [n] = await sql`select count(*)::int as n from staff where lichess_id = 'prof2'`;
  assert.equal(n.n, 0);
});

await t("12.3", "création : école et maître enregistrés, mise en route affichée", async () => {
  const b = new Browser("prof2-ok");
  await b.login("prof2", "maitre");
  const r = await b.action("/maitre/ecole", "maitre/ecole/actions.ts#creerEcole", [
    null,
    ecoleForm("  École des Tilleuls ", "https://lichess.org/team/clubneuf/members", "Indian/Reunion"),
  ]);
  assert.match(r.redirect ?? "", /\/maitre(;|$)/, JSON.stringify(r.result));
  const [row] = await sql`select s.name, s.timezone, st.role from schools s join staff st on st.school_id = s.id
    where s.lichess_team_id = 'clubneuf' and st.lichess_id = 'prof2'`;
  assert.deepEqual(row, { name: "École des Tilleuls", timezone: "Indian/Reunion", role: "teacher" });
  const p = await b.page("/maitre");
  has(p.html, "Mise en route");
  has(p.html, "0 sur 4");
  has(p.html, "Mot aux familles");
  // Revenir sur la page de création : renvoyé au tableau de bord.
  assert.match((await b.page("/maitre/ecole")).location ?? "", /\/maitre$/);
});

await t("12.4", "club déjà relié, et élève qui tente l'action : refusés", async () => {
  const b = new Browser("prof3-double");
  await b.login("prof3", "maitre");
  const r = await b.action("/maitre/ecole", "maitre/ecole/actions.ts#creerEcole", [null, ecoleForm("Autre", "clubneuf")]);
  assert.equal(r.result?.ok, false);
  assert.ok(r.result.message.includes("déjà relié"), r.result.message);
  const e = new Browser("prof3-eleve2");
  await e.login("prof3");
  const r2 = await e.action("/classe", "maitre/ecole/actions.ts#creerEcole", [null, ecoleForm("Pirate", "clubneuf")]);
  assert.notEqual(r2.result?.ok, true);
  const [n] = await sql`select count(*)::int as n from staff where lichess_id = 'prof3'`;
  assert.equal(n.n, 0);
});

await t("12.5", "école prête : plus de mise en route ; mot aux familles complet", async () => {
  hasNot((await maitre.page("/maitre")).html, "Mise en route");
  const p = await maitre.page("/maitre/familles");
  has(p.html, "Votre enfant joue aux échecs avec sa classe");
  has(p.html, `lichess.org/team/${TEAM}`);
  has(p.html, "École test");
  has(p.html, "Aucun message.");
  has(p.html, "quand l'appli est ouverte");
  assert.match((await alice.page("/maitre/familles")).location ?? "", /\/classe$/);
});

await t("12.6", "relier une classe Lichess par son lien : élèves lus, pas de demandes d'adhésion", async () => {
  const b = new Browser("prof5");
  await b.login("prof5", "maitre");
  const create = (club) => b.action("/maitre/ecole", "maitre/ecole/actions.ts#creerEcole", [null, ecoleForm("École Classe", club)]);
  const sansEquipe = await create("https://lichess.org/class/ZzYy9999");
  assert.equal(sansEquipe.result?.ok, false);
  assert.ok(sansEquipe.result.message.includes("n'a pas encore d'équipe"), sansEquipe.result.message);
  const r = await create("https://lichess.org/class/AbCd1234/students");
  assert.match(r.redirect ?? "", /\/maitre(;|$)/, JSON.stringify(r.result));
  const { html } = await b.page("/maitre");
  has(html, "Classe Lichess");
  has(html, "Zoe"); // élève de la classe, pas encore placée dans un groupe
  has(html, "2 sur 4"); // comptes et équipe : déjà faits
  for (const s of ["demandes en attente", "ne répond pas", "refuse l'accès"]) hasNot(html, s);
  hasNot((await b.page("/maitre/familles")).html, "demandez à rejoindre");
});

// ---------- 13. Équipe enseignante ----------

function collegueForm(pseudo) {
  const f = new FormData();
  f.set("pseudo", pseudo);
  return f;
}

await t("13.1", "collègue refusé : pas un pseudo, pas chef du club, déjà maître, élève", async () => {
  const tries = [
    ["pas un pseudo !", "Entrez un pseudo"],
    ["bob", "chef du club"],
    ["maitre", "déjà partie de l'équipe"],
    ["prof2", "autre école"],
  ];
  for (const [pseudo, msg] of tries) {
    const r = await maitre.action("/maitre/reglages", "maitre/actions.ts#ajouterCollegue", [null, collegueForm(pseudo)]);
    assert.equal(r.result?.ok, false, `accepté : ${pseudo}`);
    assert.ok(r.result.message.includes(msg), `message inattendu pour ${pseudo} : ${r.result.message}`);
  }
  const r = await alice.action("/classe", "maitre/actions.ts#ajouterCollegue", [null, collegueForm("prof4")]);
  assert.notEqual(r.result?.ok, true);
  const [n] = await sql`select count(*)::int as n from staff where lichess_id = 'prof4'`;
  assert.equal(n.n, 0);
});

const prof4 = new Browser("prof4");
await t("13.2", "collègue ajouté par son lien de profil : il entre dans l'espace maître", async () => {
  ok(await maitre.action("/maitre/reglages", "maitre/actions.ts#ajouterCollegue", [null, collegueForm("https://lichess.org/@/Prof4")]));
  const [row] = await sql`select role from staff where lichess_id = 'prof4' and school_id = ${school.id}`;
  assert.equal(row?.role, "co_teacher");
  const to = await prof4.login("prof4", "maitre");
  assert.match(to, /\/maitre$/);
  has((await prof4.page("/maitre")).html, "École test");
  const p = await maitre.page("/maitre/reglages");
  has(p.html, "Équipe enseignante");
  has(p.html, "prof4");
  has(p.html, "Collègue");
});

await t("13.3", "un collègue ne gère pas l'équipe ; accès retiré par le maître", async () => {
  const r = await prof4.action("/maitre/reglages", "maitre/actions.ts#ajouterCollegue", [null, collegueForm("bob")]);
  assert.equal(r.result?.ok, false);
  assert.ok(r.result.message.includes("Seul le maître"), r.result.message);
  const r2 = await prof4.action("/maitre/reglages", "maitre/actions.ts#retirerCollegue", ["maitre"]);
  assert.equal(r2.result?.ok, false);
  hasNot((await prof4.page("/maitre/reglages")).html, "Donner l'accès");
  ok(await maitre.action("/maitre/reglages", "maitre/actions.ts#retirerCollegue", ["prof4"]));
  assert.match((await prof4.page("/maitre")).location ?? "", /\/maitre\/ecole$/);
  const [n] = await sql`select count(*)::int as n from staff where lichess_id = 'maitre'`;
  assert.equal(n.n, 1);
});

// ---------- bilan ----------

// Suite : élèves, parties, événements, activité (scenarios-jeu.mjs).
const { run } = await import("./scenarios-jeu.mjs");
await run({ t, has, hasNot, ok, sql, school, maitre, alice, bob, carla, groupId, groupRule, schoolRule, TEAM, fresh });

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} réussis`);
process.exit(failed.length ? 1 : 0);
