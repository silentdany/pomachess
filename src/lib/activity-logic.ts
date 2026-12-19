// Activité des élèves : logique pure, testée seule. Les parties viennent de Lichess,
// lues en direct et jamais stockées (règle 2). Aucun classement entre élèves (règle 5).

import { schoolDateParts, schoolTimeToDate } from "./event-logic";

/** Une partie réduite à ce qu'il faut pour compter. */
export type GameStub = { id: string; createdAt: number; white: string | null; black: string | null; status: string };

const DAY = 24 * 3600_000;
/** Parties qui ne comptent pas : annulées avant le premier coup. */
const NOT_PLAYED = new Set(["aborted", "noStart", "created", "started"]);

export const counts = (g: GameStub) => !NOT_PLAYED.has(g.status);

/** Lundi 0 h, à l'heure de l'école, de la semaine qui contient `at`. */
export function weekStart(at: Date, timeZone: string): Date {
  const { date } = schoolDateParts(at, timeZone);
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = dimanche
  const monday = new Date(Date.UTC(y, m - 1, d - ((weekday + 6) % 7)));
  return schoolTimeToDate(monday.toISOString().slice(0, 10), "00:00", timeZone) ?? at;
}

export type StudentActivity = { games7d: number; lastAt: number | null };

/** Par élève : parties sur 7 jours (tout adversaire) et date de la dernière partie. */
export function studentActivity(games: GameStub[], students: string[], now: number): Map<string, StudentActivity> {
  const out = new Map<string, StudentActivity>(students.map((s) => [s, { games7d: 0, lastAt: null }]));
  const seen = new Set<string>();
  for (const g of games) {
    if (!counts(g) || seen.has(g.id)) continue;
    seen.add(g.id);
    for (const p of [g.white, g.black]) {
      const a = p ? out.get(p) : undefined;
      if (!a) continue;
      if (g.createdAt >= now - 7 * DAY) a.games7d++;
      if (a.lastAt === null || g.createdAt > a.lastAt) a.lastAt = g.createdAt;
    }
  }
  return out;
}

/** Élèves sans partie depuis `days` jours (ou jamais), triés par id. */
export function driftingAway(activity: Map<string, StudentActivity>, now: number, days = 14): string[] {
  return [...activity]
    .filter(([, a]) => a.lastAt === null || a.lastAt < now - days * DAY)
    .map(([id]) => id)
    .sort();
}

/** Objectif commun : parties jouées entre deux élèves de l'école depuis `since`, chacune comptée une fois. */
export function classGames(games: GameStub[], students: Set<string>, since: number): number {
  const ids = new Set<string>();
  for (const g of games) {
    if (counts(g) && g.createdAt >= since && g.white && g.black && students.has(g.white) && students.has(g.black)) {
      ids.add(g.id);
    }
  }
  return ids.size;
}

/** "il y a 3 jours", "aujourd'hui", "jamais" : pour le maître. */
export function sinceText(lastAt: number | null, now: number): string {
  if (lastAt === null) return "Pas depuis 30 jours";
  const days = Math.floor((now - lastAt) / DAY);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Hier";
  return `Il y a ${days} jours`;
}

/** Résultat d'une partie vue par un élève. */
export function outcomeFor(
  game: { status: string; winner: "white" | "black" | null; white: { id: string | null }; black: { id: string | null } },
  me: string,
): "gagnee" | "perdue" | "nulle" | "annulee" {
  if (game.status === "aborted" || game.status === "noStart") return "annulee";
  if (!game.winner) return "nulle";
  const myColor = game.white.id === me ? "white" : "black";
  return game.winner === myColor ? "gagnee" : "perdue";
}
