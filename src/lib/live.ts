// Messages ndjson envoyés par nos routes au navigateur. Partagé client / serveur :
// aucun token, uniquement ce que l'élève doit voir.

export type LiveEvent =
  | { type: "pret" }
  /** `ronde` : le défi de la ronde lancée par le maître. */
  | { type: "defi-recu"; id: string; de: { id: string; name: string }; minutes: number; ronde: boolean }
  | { type: "defi-fini"; id: string; raison: "annule" | "refuse" }
  | { type: "partie"; gameId: string }
  | { type: "partie-finie"; gameId: string }
  /** Fin du flux : à renouveler (durée max), remplacé (autre onglet), token expiré, ou erreur. */
  | { type: "fin"; raison: "renouveler" | "remplace" | "expiree" | "erreur" };

export type ChallengeStreamEvent =
  | { type: "defi-cree"; id: string }
  | { type: "defi-fin"; etat: "accepte" | "refuse" | "annule" | "expire" }
  | { type: "erreur"; message: string };

export type Color = "white" | "black";
export type Player = { id: string; name: string };

/** Messages du relais de partie (/api/partie/[id]/flux). Jamais de chat. */
export type GameEvent =
  | {
      type: "partie";
      white: Player;
      black: Player;
      /** Couleur de l'élève. */
      color: Color;
      /** "startpos" ou une FEN. */
      initialFen: string;
      /** Pendule en millisecondes. */
      clock: { initial: number; increment: number } | null;
    }
  | {
      type: "etat";
      /** Coups en UCI (roque possiblement noté roi vers tour). */
      moves: string[];
      wtime: number;
      btime: number;
      status: string;
      winner: Color | null;
      /** Qui propose la nulle en ce moment. */
      drawOffer: Color | null;
    }
  | { type: "adversaire-parti"; gone: boolean; claimWinInSeconds: number | null }
  | { type: "interdit" }
  /** Fin du relais : partie terminée, à renouveler (durée max), ou erreur. */
  | { type: "fin"; raison: "terminee" | "renouveler" | "expiree" | "erreur" };

/** Lit un corps ndjson ligne par ligne (navigateur ou serveur). */
export async function* readNdjson<T>(body: ReadableStream<Uint8Array>): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) yield JSON.parse(line) as T;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export const NDJSON_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Accel-Buffering": "no",
};
