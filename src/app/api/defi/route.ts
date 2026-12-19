import type { NextRequest } from "next/server";

import { isSameOrigin } from "@/lib/http";
import { challengeStream, isRecord, LichessError, parseChallenge } from "@/lib/lichess";
import { type ChallengeStreamEvent, NDJSON_HEADERS } from "@/lib/live";
import { myWhiteTable, setTableGame } from "@/lib/events";
import { canPlayWith, clocksWith, getPerimeter } from "@/lib/perimeter";
import { getSession } from "@/lib/session";

// Envoie un défi et garde la connexion ouverte (keepAliveStream) tant que l'élève
// attend la réponse. Fermer la requête côté navigateur laisse le défi expirer ;
// « Annuler » l'annule tout de suite (action annulerDefi).

export const maxDuration = 300;

const DONE: Record<string, Extract<ChallengeStreamEvent, { type: "defi-fin" }>["etat"]> = {
  accepted: "accepte",
  declined: "refuse",
  canceled: "annule",
};

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  const input: unknown = await request.json().catch(() => null);
  let opponent = isRecord(input) && typeof input.adversaire === "string" ? input.adversaire : "";
  let minutes = isRecord(input) && typeof input.minutes === "number" ? input.minutes : 0;
  const roundId = isRecord(input) && typeof input.ronde === "string" ? input.ronde : null;

  // Défi de ronde : l'adversaire et la cadence viennent de la table, l'élève a les Blancs.
  let table: { eventId: string; board: number } | null = null;
  if (roundId) {
    const mine = await myWhiteTable(session.id, roundId);
    if (!mine) return new Response(null, { status: 403 });
    opponent = mine.opponent;
    minutes = mine.minutes;
    table = { eventId: roundId, board: mine.board };
  } else {
    const perimeter = await getPerimeter(session.id);
    // Règles des deux élèves : périmètre, pause, horaires et cadences communes.
    if (!canPlayWith(perimeter, opponent) || !clocksWith(perimeter, opponent).includes(minutes)) {
      return new Response(null, { status: 403 });
    }
  }

  const upstream = new AbortController();
  const stopUpstream = () => upstream.abort();
  request.signal.addEventListener("abort", stopUpstream);
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChallengeStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          // client parti
        }
      };
      let ended = false;
      try {
        const color = table ? "white" : "random";
        for await (const msg of challengeStream(session.token, opponent, minutes, upstream.signal, color)) {
          if (isRecord(msg) && typeof msg.done === "string") {
            send({ type: "defi-fin", etat: DONE[msg.done] ?? "expire" });
            ended = true;
          } else {
            const created = parseChallenge(isRecord(msg) && isRecord(msg.challenge) ? msg.challenge : msg);
            if (created) {
              // L'id de la partie est celui du défi : la table le garde pour les résultats.
              if (table) await setTableGame(table.eventId, table.board, created.id);
              send({ type: "defi-cree", id: created.id });
            }
          }
        }
        if (!ended) send({ type: "defi-fin", etat: "expire" });
      } catch (error) {
        if (!upstream.signal.aborted) {
          console.error("Défi :", error instanceof Error ? error.message : "inconnue");
          send({
            type: "erreur",
            message:
              error instanceof LichessError && error.rateLimited
                ? "Lichess est occupé. Réessaie dans une minute."
                : "Le défi n'est pas parti. Réessaie.",
          });
        }
      } finally {
        request.signal.removeEventListener("abort", stopUpstream);
        try {
          controller.close();
        } catch {
          // déjà fermé
        }
      }
    },
    cancel() {
      upstream.abort();
    },
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}
