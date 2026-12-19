import type { NextRequest } from "next/server";

import {
  declineChallenge,
  type DeclineReason,
  isRecord,
  LichessError,
  parseChallenge,
  streamNdjson,
} from "@/lib/lichess";
import { type LiveEvent, NDJSON_HEADERS } from "@/lib/live";
import { challengeVerdict } from "@/lib/events";
import { getSession, type Session } from "@/lib/session";

// Relais du flux d'événements Lichess (/api/stream/event) vers le navigateur.
// Le token reste ici. Les défis hors périmètre sont refusés tout de suite, sans
// jamais être montrés à l'élève. Ça ne protège que tant que l'appli est ouverte.
//
// Lichess n'accepte qu'un flux par token et renvoie tous les défis et parties en
// cours à l'ouverture : on peut donc fermer et rouvrir sans rien perdre. On ferme
// avant la limite de durée de la fonction ; le client rouvre aussitôt.

export const maxDuration = 300;
const LIFETIME_MS = 270_000;
const KEEPALIVE_MS = 15_000;

async function translate(ev: unknown, session: Session): Promise<LiveEvent | null> {
  if (!isRecord(ev)) return null;
  switch (ev.type) {
    case "challenge": {
      const c = parseChallenge(ev.challenge);
      // Défis envoyés par l'élève : suivis par /api/defi, pas ici.
      if (!c || c.challenger.id === session.id || c.status !== "created") return null;
      // Périmètre relu à chaque défi : les horaires et les groupes changent pendant le flux.
      // Un défi de ronde lancée par le maître passe toujours.
      let reason: DeclineReason | null;
      let round = false;
      try {
        ({ reason, round } = await challengeVerdict(session.id, c));
      } catch (error) {
        console.error("Périmètre illisible, défi refusé :", error instanceof Error ? error.message : "inconnue");
        reason = "generic";
      }
      if (reason) {
        try {
          await declineChallenge(session.token, c.id, reason);
        } catch (error) {
          console.error("Refus automatique échoué :", error instanceof Error ? error.message : "inconnue");
        }
        return null;
      }
      return { type: "defi-recu", id: c.id, de: c.challenger, minutes: (c.clock?.limit ?? 0) / 60, ronde: round };
    }
    case "challengeCanceled":
    case "challengeDeclined": {
      const c = parseChallenge(ev.challenge);
      return c ? { type: "defi-fini", id: c.id, raison: ev.type === "challengeCanceled" ? "annule" : "refuse" } : null;
    }
    case "gameStart":
    case "gameFinish": {
      const game = ev.game;
      if (!isRecord(game) || typeof game.gameId !== "string") return null;
      return { type: ev.type === "gameStart" ? "partie" : "partie-finie", gameId: game.gameId };
    }
    default:
      return null;
  }
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  const upstream = new AbortController();
  const stopUpstream = () => upstream.abort();
  request.signal.addEventListener("abort", stopUpstream);
  const encoder = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: LiveEvent | null) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(event ? `${JSON.stringify(event)}\n` : "\n"));
        } catch {
          closed = true;
        }
      };
      const lifetime = setTimeout(stopUpstream, LIFETIME_MS);
      const keepAlive = setInterval(() => send(null), KEEPALIVE_MS);

      // Fin naturelle du flux Lichess = un autre flux a pris la place (autre onglet).
      let raison: Extract<LiveEvent, { type: "fin" }>["raison"] = "remplace";
      try {
        send({ type: "pret" });
        for await (const ev of streamNdjson("/api/stream/event", {
          token: session.token,
          signal: upstream.signal,
        })) {
          send(await translate(ev, session));
        }
      } catch (error) {
        if (upstream.signal.aborted) {
          raison = "renouveler";
        } else {
          raison = error instanceof LichessError && error.unauthorized ? "expiree" : "erreur";
          console.error("Flux d'événements :", error instanceof Error ? error.message : "inconnue");
        }
      } finally {
        clearTimeout(lifetime);
        clearInterval(keepAlive);
        request.signal.removeEventListener("abort", stopUpstream);
        send({ type: "fin", raison });
        closed = true;
        try {
          controller.close();
        } catch {
          // déjà fermé par le client
        }
      }
    },
    cancel() {
      upstream.abort();
    },
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}
