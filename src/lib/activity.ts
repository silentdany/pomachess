import "server-only";

import { eq } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { cache as reactCache } from "react";

import { db, schema } from "@/db";

import { type GameStub } from "./activity-logic";
import { getUserGames, LichessError } from "./lichess";

// Activité des élèves, lue sur Lichess (parties publiques, sans token) et jamais
// stockée en base (règle 2). Un appel par élève : le résultat est mis en cache
// quelques minutes par école pour ne pas solliciter Lichess à chaque page.

const DAY = 24 * 3600_000;
export const ACTIVITY_DAYS = 30;

/** Parties des 30 derniers jours de ces élèves. `ok` faux si Lichess n'a pas tout donné. */
async function recentGames(students: string[], since: number): Promise<{ ok: boolean; games: GameStub[] }> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  const games: GameStub[] = [];
  let ok = true;
  for (const id of students) {
    try {
      for (const g of await getUserGames(id, { max: 200, since })) {
        games.push({ id: g.id, createdAt: g.createdAt, white: g.white.id, black: g.black.id, status: g.status });
      }
    } catch (error) {
      ok = false;
      // Sur un 429, on s'arrête : Lichess demande d'attendre une minute.
      if (error instanceof LichessError && error.rateLimited) break;
    }
  }
  return { ok, games };
}

/** Élèves de l'école (dans au moins un groupe), triés. */
export async function schoolStudents(schoolId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: schema.members.lichessId })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .where(eq(schema.groups.schoolId, schoolId));
  return rows.map((r) => r.id).sort();
}

/**
 * Activité de l'école pour la requête en cours : plusieurs composants (une cellule
 * par élève) attendent la même promesse au lieu de relancer la lecture.
 */
export const schoolActivity = reactCache(async (schoolId: string) => {
  const now = Date.now();
  return { now, ...(await schoolGames(schoolId, now)) };
});

/** Parties récentes des élèves de l'école. `since` arrondi au jour : une entrée de cache par école et par jour. */
export async function schoolGames(schoolId: string, now: number) {
  const students = await schoolStudents(schoolId);
  const since = Math.floor((now - ACTIVITY_DAYS * DAY) / DAY) * DAY;
  if (students.length === 0) return { students, ok: true, games: [] as GameStub[] };
  const { ok, games } = await recentGames(students, since);
  return { students, ok, games };
}
