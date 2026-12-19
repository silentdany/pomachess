"use server";

import {
  boardAbort,
  boardClaimVictory,
  boardDraw,
  boardMove,
  boardResign,
  GAME_ID,
  LichessError,
  UCI,
} from "@/lib/lichess";
import { getSession } from "@/lib/session";

// Actions de jeu. Lichess vérifie lui-même que la partie est celle du token et
// que le coup est légal ; on valide seulement le format avant d'appeler.

export type GameActionResult = { ok: true } | { ok: false; message: string };

async function run(gameId: string, act: (token: string) => Promise<void>): Promise<GameActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Reconnecte-toi." };
  if (!GAME_ID.test(gameId)) return { ok: false, message: "Partie introuvable." };
  try {
    await act(session.token);
    return { ok: true };
  } catch (error) {
    if (error instanceof LichessError) {
      console.error("Action de partie :", error.message);
      if (error.rateLimited) return { ok: false, message: "Lichess est occupé. Attends un peu." };
    }
    return { ok: false, message: "Ça n'a pas marché." };
  }
}

export async function jouerCoup(gameId: string, uci: string): Promise<GameActionResult> {
  if (!UCI.test(uci)) return { ok: false, message: "Coup impossible." };
  return run(gameId, (token) => boardMove(token, gameId, uci));
}

export async function abandonner(gameId: string): Promise<GameActionResult> {
  return run(gameId, (token) => boardResign(token, gameId));
}

/** Avant le premier coup de chacun : la partie est annulée, pas perdue. */
export async function annulerPartie(gameId: string): Promise<GameActionResult> {
  return run(gameId, (token) => boardAbort(token, gameId));
}

export async function nulle(gameId: string, answer: "yes" | "no"): Promise<GameActionResult> {
  if (answer !== "yes" && answer !== "no") return { ok: false, message: "Ça n'a pas marché." };
  return run(gameId, (token) => boardDraw(token, gameId, answer));
}

export async function reclamerVictoire(gameId: string): Promise<GameActionResult> {
  return run(gameId, (token) => boardClaimVictory(token, gameId));
}
