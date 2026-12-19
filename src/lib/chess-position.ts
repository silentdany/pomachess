import { Chess, type Square } from "chess.js";

// Logique d'échecs côté client (chess.js) : rejouer la partie, coups légaux,
// notation en français. Aucune aide moteur (règle 4) : seulement les règles.

export type Replay = {
  chess: Chess;
  lastMove?: [Square, Square];
  lastSan?: string;
};

const CASTLE_KING_TO_ROOK: Record<string, string> = {
  e1h1: "e1g1",
  e1a1: "e1c1",
  e8h8: "e8g8",
  e8a8: "e8c8",
};

/** Lichess peut noter le roque roi vers tour (e1h1) ; chess.js attend e1g1. */
function normalize(chess: Chess, uci: string): string {
  const standard = CASTLE_KING_TO_ROOK[uci.slice(0, 4)];
  if (!standard) return uci;
  const piece = chess.get(uci.slice(0, 2) as Square);
  return piece?.type === "k" ? standard : uci;
}

export function replay(initialFen: string, moves: string[]): Replay {
  const chess = initialFen === "startpos" ? new Chess() : new Chess(initialFen);
  let lastMove: [Square, Square] | undefined;
  let lastSan: string | undefined;
  for (const raw of moves) {
    const uci = normalize(chess, raw);
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      lastMove = [m.from, m.to];
      lastSan = m.san;
    } catch {
      break; // ne devrait pas arriver : Lichess n'envoie que des coups légaux
    }
  }
  return { chess, lastMove, lastSan };
}

/** Coups légaux, au format attendu par chessground. */
export function legalDests(chess: Chess): Map<Square, Square[]> {
  const dests = new Map<Square, Square[]>();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from);
    if (list) list.push(m.to);
    else dests.set(m.from, [m.to]);
  }
  return dests;
}

export function needsPromotion(chess: Chess, from: Square, to: Square): boolean {
  return chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion !== undefined);
}

/** Notation française : R roi, D dame, T tour, F fou, C cavalier. */
export function frenchSan(san: string): string {
  const letters: Record<string, string> = { K: "R", Q: "D", R: "T", B: "F", N: "C" };
  return san.replace(/[KQRBN]/g, (l) => letters[l] ?? l);
}

/** Couleur de la case, pour colorer le dernier coup selon le fond (clair / foncé). */
export function squareIsLight(square: Square): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 1;
}

/** Une position de la revue : après `ply` demi-coups. */
export type ReviewStep = { fen: string; lastMove?: [Square, Square]; san?: string; check: boolean };

/**
 * Toutes les positions d'une partie terminée, coups en SAN (export Lichess).
 * Pour revoir la partie coup par coup : aucune évaluation, aucune aide (règle 4).
 */
export function replaySan(initialFen: string | null, sans: string[]): ReviewStep[] {
  const chess = initialFen ? new Chess(initialFen) : new Chess();
  const steps: ReviewStep[] = [{ fen: chess.fen(), check: chess.inCheck() }];
  for (const san of sans) {
    try {
      const m = chess.move(san);
      steps.push({ fen: chess.fen(), lastMove: [m.from, m.to], san: m.san, check: chess.inCheck() });
    } catch {
      break;
    }
  }
  return steps;
}
