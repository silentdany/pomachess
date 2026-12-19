// Crée un groupe (s'il n'existe pas) et y ajoute des élèves, en attendant l'espace maître.
// Usage : npm run group:add -- --team <id-equipe-lichess> --group "<nom>" --members pseudo1,pseudo2
// Les ids Lichess sont stockés en minuscules. Aucune autre donnée n'est enregistrée.
import { parseArgs } from "node:util";

import { neon } from "@neondatabase/serverless";

const { values } = parseArgs({
  options: {
    team: { type: "string" },
    group: { type: "string" },
    members: { type: "string" },
    slot: { type: "string" },
  },
});

if (!values.team || !values.group || !values.members) {
  console.error('Usage : npm run group:add -- --team <id> --group "<nom>" --members pseudo1,pseudo2 [--slot "<créneau>"]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL manquante (lancer via npm run group:add, qui lit .env.local).");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const teamId = values.team.trim().toLowerCase();
const ids = [...new Set(values.members.split(",").map((m) => m.trim().toLowerCase()).filter(Boolean))];

const [school] = await sql`select id, name from schools where lichess_team_id = ${teamId}`;
if (!school) {
  console.error(`Aucune école pour l'équipe ${teamId}. Lancer d'abord npm run school:add.`);
  process.exit(1);
}

const [group] = await sql`
  insert into groups (school_id, name, slot_label) values (${school.id}, ${values.group.trim()}, ${values.slot ?? null})
  on conflict (school_id, name) do update set slot_label = coalesce(excluded.slot_label, groups.slot_label)
  returning id, name`;
for (const id of ids) {
  await sql`insert into members (lichess_id, group_id) values (${id}, ${group.id}) on conflict do nothing`;
}
const rows = await sql`select lichess_id from members where group_id = ${group.id} order by lichess_id`;

console.log(`Groupe « ${group.name} » (${school.name}) : ${rows.map((r) => r.lichess_id).join(", ")}.`);
