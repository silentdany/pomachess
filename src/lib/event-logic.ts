// Événements : logique pure (sans base ni réseau), testée seule.

export type Pairing = { board: number; white: string; black: string | null };

/**
 * Tire les paires d'une ronde au hasard, couleurs comprises. Nombre impair :
 * le dernier tiré est exempt (`black` nul), sur la dernière table.
 */
export function pairRound(players: string[], random: () => number = Math.random): Pairing[] {
  const pool = [...new Set(players)];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const pairings: Pairing[] = [];
  for (let i = 0; i + 1 < pool.length; i += 2) {
    pairings.push({ board: pairings.length + 1, white: pool[i], black: pool[i + 1] });
  }
  if (pool.length % 2 === 1) pairings.push({ board: pairings.length + 1, white: pool[pool.length - 1], black: null });
  return pairings;
}

/** Décalage du fuseau à un instant donné, en minutes (Paris l'hiver : +60). */
function offsetMinutes(timeZone: string, at: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** "2026-12-19" + "14:30" en heure locale de l'école → instant UTC. null si invalide. */
export function schoolTimeToDate(date: string, time: string, timeZone: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!d || !t) return null;
  const naive = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  // Date.UTC accepte le 40 du 13e mois en reportant : on refuse ce qui ne revient pas tel quel.
  const check = new Date(naive);
  if (check.getUTCMonth() !== Number(d[2]) - 1 || check.getUTCDate() !== Number(d[3])) return null;
  // Deux passes : le décalage peut changer autour du passage à l'heure d'été.
  let guess = naive - offsetMinutes(timeZone, new Date(naive)) * 60_000;
  guess = naive - offsetMinutes(timeZone, new Date(guess)) * 60_000;
  return new Date(guess);
}

/** Date et heure "YYYY-MM-DD" / "HH:MM" à l'heure de l'école (valeurs des champs du formulaire). */
export function schoolDateParts(at: Date, timeZone: string): { date: string; time: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Partie lue sur Lichess : statut et vainqueur seulement. */
export type GameOutcome = { status: string; winner: "white" | "black" | null };

/** Où en est une table de ronde, vu par le maître. */
export type TableState =
  | { kind: "exempt" }
  | { kind: "pas-commencee" }
  | { kind: "en-cours" }
  | { kind: "annulee" }
  | { kind: "finie"; score: "1 – 0" | "0 – 1" | "½ – ½" };

const NOT_PLAYED = new Set(["aborted", "noStart"]);

export function tableState(black: string | null, gameId: string | null, game: GameOutcome | undefined): TableState {
  if (black === null) return { kind: "exempt" };
  if (!gameId || !game) return gameId ? { kind: "en-cours" } : { kind: "pas-commencee" };
  if (game.status === "created" || game.status === "started") return { kind: "en-cours" };
  if (NOT_PLAYED.has(game.status)) return { kind: "annulee" };
  return { kind: "finie", score: game.winner === "white" ? "1 – 0" : game.winner === "black" ? "0 – 1" : "½ – ½" };
}

/** Points d'un classement : 2.5 → "2,5". */
export function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1).replace(".", ",");
}

/** Statut Lichess d'un suisse → statut de l'événement. */
export function swissStatus(status: string): "planned" | "running" | "finished" {
  return status === "started" ? "running" : status === "finished" ? "finished" : "planned";
}

/** Pause entre les rondes d'un suisse, en secondes (99999999 : le maître lance chaque ronde). */
export const ROUND_INTERVALS = [
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 300, label: "5 minutes" },
  { value: 99999999, label: "Je lance chaque ronde" },
] as const;
