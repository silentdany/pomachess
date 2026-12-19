// Ajoute (ou renomme) une école et son maître, en attendant l'espace maître.
// Usage : npm run school:add -- --team <id-equipe-lichess> --name "École ..." --teacher <pseudo-lichess>
// Les ids Lichess sont stockés en minuscules. Aucune autre donnée n'est enregistrée.
import { parseArgs } from "node:util";

import { neon } from "@neondatabase/serverless";

const { values } = parseArgs({
  options: {
    team: { type: "string" },
    name: { type: "string" },
    teacher: { type: "string" },
    role: { type: "string", default: "teacher" },
  },
});

if (!values.team || !values.name || !values.teacher) {
  console.error('Usage : npm run school:add -- --team <id> --name "<nom>" --teacher <pseudo> [--role co_teacher]');
  process.exit(1);
}
if (values.role !== "teacher" && values.role !== "co_teacher") {
  console.error("--role vaut teacher ou co_teacher.");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL manquante (lancer via npm run school:add, qui lit .env.local).");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const teamId = values.team.trim().toLowerCase();
const teacher = values.teacher.trim().toLowerCase();

const [school] = await sql`
  insert into schools (name, lichess_team_id) values (${values.name.trim()}, ${teamId})
  on conflict (lichess_team_id) do update set name = excluded.name
  returning id, name`;
await sql`
  insert into staff (lichess_id, school_id, role) values (${teacher}, ${school.id}, ${values.role})
  on conflict (lichess_id, school_id) do update set role = excluded.role`;

console.log(`École « ${school.name} » (équipe ${teamId}) : ${teacher} est ${values.role}.`);
