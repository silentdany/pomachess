import type { NextRequest } from "next/server";

import { GAME_ID, gameStream, isRecord, LichessError } from "@/lib/lichess";
import { type Color, type GameEvent, NDJSON_HEADERS, type Player } from "@/lib/live";
import { eventGameAllowed } from "@/lib/events";
import { getPerimeter } from "@/lib/perimeter";
import { getSession } from "@/lib/session";

// Relais du flux de partie de la Board API. Règle 1 : les `chatLine` ne sont
// jamais relayées. Seuls les champs utiles au plateau passent.
// La première ligne Lichess est toujours `gameFull` : on peut fermer et rouvrir
// sans rien perdre. On ferme avant la limite de durée ; le client rouvre.

export const maxDuration = 300;
const LIFETIME_MS = 270_000;
const KEEPALIVE_MS = 15_000;

function player(v: unknown): Player | null {
  return isRecord(v) && typeof v.id === "string" && typeof v.name === "string" ? { id: v.id, name: v.name } : null;
}

function state(v: unknown): Extract<GameEvent, { type: "etat" }> | null {
  if (!isRecord(v) || typeof v.moves !== "string" || typeof v.status !== "string") return null;
  return {
    type: "etat",
    moves: v.moves.split(" ").filter(Boolean),
    wtime: typeof v.wtime === "number" ? v.wtime : 0,
    btime: typeof v.btime === "number" ? v.btime : 0,
    status: v.status,
    winner: v.winner === "white" || v.winner === "black" ? v.winner : null,
    drawOffer: v.wdraw === true ? "white" : v.bdraw === true ? "black" : null,
  };
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/partie/[id]/flux">) {
  const { id } = await ctx.params;
  if (!GAME_ID.test(id)) return new Response(null, { status: 404 });
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const perimeter = await getPerimeter(session.id);

  const upstream = new AbortController();
  const stopUpstream = () => upstream.abort();
  request.signal.addEventListener("abort", stopUpstream);
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: GameEvent | null) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(event ? `${JSON.stringify(event)}\n` : "\n"));
        } catch {
          closed = true;
        }
      };
      const lifetime = setTimeout(stopUpstream, LIFETIME_MS);
      const keepAlive = setInterval(() => send(null), KEEPALIVE_MS);

      let raison: Extract<GameEvent, { type: "fin" }>["raison"] = "terminee";
      try {
        for await (const ev of gameStream(session.token, id, upstream.signal)) {
          if (!isRecord(ev)) continue;
          if (ev.type === "gameFull") {
            const white = player(ev.white);
            const black = player(ev.black);
            const color: Color | null =
              white?.id === session.id ? "white" : black?.id === session.id ? "black" : null;
            const opponent = color === "white" ? black : white;
            // Seulement ses propres parties, contre un copain du périmètre ou dans un événement de l'école.
            const allowed =
              opponent !== null &&
              (perimeter.friends.has(opponent.id) ||
                (await eventGameAllowed(
                  session.id,
                  opponent.id,
                  typeof ev.tournamentId === "string" ? ev.tournamentId : null,
                )));
            if (!white || !black || !color || !opponent || !allowed) {
              send({ type: "interdit" });
              raison = "terminee";
              break;
            }
            const clock =
              isRecord(ev.clock) && typeof ev.clock.initial === "number" && typeof ev.clock.increment === "number"
                ? { initial: ev.clock.initial, increment: ev.clock.increment }
                : null;
            send({
              type: "partie",
              white,
              black,
              color,
              initialFen: typeof ev.initialFen === "string" ? ev.initialFen : "startpos",
              clock,
            });
            send(state(ev.state));
          } else if (ev.type === "gameState") {
            send(state(ev));
          } else if (ev.type === "opponentGone") {
            send({
              type: "adversaire-parti",
              gone: ev.gone === true,
              claimWinInSeconds: typeof ev.claimWinInSeconds === "number" ? ev.claimWinInSeconds : null,
            });
          }
          // chatLine et tout autre type : ignorés.
        }
      } catch (error) {
        if (upstream.signal.aborted) {
          raison = "renouveler";
        } else {
          raison = error instanceof LichessError && error.unauthorized ? "expiree" : "erreur";
          console.error("Flux de partie :", error instanceof Error ? error.message : "inconnue");
        }
      } finally {
        clearTimeout(lifetime);
        clearInterval(keepAlive);
        request.signal.removeEventListener("abort", stopUpstream);
        send({ type: "fin", raison });
        closed = true;
        upstream.abort();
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
