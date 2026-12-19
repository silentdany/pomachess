"use server";

import {
  acceptChallenge,
  cancelChallenge,
  declineChallenge,
  LichessError,
  joinSwiss,
  showChallenge,
  withdrawSwiss,
} from "@/lib/lichess";
import { challengeVerdict, studentEvents } from "@/lib/events";
import { getSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; message: string };

function failure(error: unknown, fallback: string): ActionResult {
  if (error instanceof LichessError) {
    console.error("Action défi :", error.message);
    if (error.rateLimited) return { ok: false, message: "Lichess est occupé. Réessaie dans une minute." };
    if (error.status === 404) return { ok: false, message: "Ce défi n'existe plus." };
  }
  return { ok: false, message: fallback };
}

const ID = /^[A-Za-z0-9]{8}$/;

/** « Oui » : on revérifie le défi chez Lichess et le périmètre avant d'accepter. */
export async function accepterDefi(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Reconnecte-toi." };
  if (!ID.test(id)) return { ok: false, message: "Ce défi n'existe plus." };
  try {
    const challenge = await showChallenge(session.token, id);
    if (!challenge || challenge.destUser?.id !== session.id || challenge.status !== "created") {
      return { ok: false, message: "Ce défi n'existe plus." };
    }
    const { reason } = await challengeVerdict(session.id, challenge);
    if (reason) {
      await declineChallenge(session.token, id, reason);
      return {
        ok: false,
        message: reason === "later" ? "Ce n'est pas l'heure de jouer." : "Tu ne peux pas jouer ce défi.",
      };
    }
    await acceptChallenge(session.token, id);
    return { ok: true };
  } catch (error) {
    return failure(error, "Ça n'a pas marché. Réessaie.");
  }
}

/** « Pas maintenant ». */
export async function refuserDefi(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Reconnecte-toi." };
  if (!ID.test(id)) return { ok: true };
  try {
    await declineChallenge(session.token, id, "later");
    return { ok: true };
  } catch (error) {
    return failure(error, "Ça n'a pas marché. Réessaie.");
  }
}

/** Annuler un défi envoyé. */
export async function annulerDefi(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, message: "Reconnecte-toi." };
  if (!ID.test(id)) return { ok: true };
  try {
    await cancelChallenge(session.token, id);
    return { ok: true };
  } catch (error) {
    return failure(error, "Ça n'a pas marché. Réessaie.");
  }
}

// ---------- Tournoi suisse ----------

async function mySwiss(eventId: string) {
  const session = await getSession();
  if (!session) return null;
  const { swiss } = await studentEvents(session.id);
  const event = swiss.find((s) => s.eventId === eventId);
  return event ? { session, event } : null;
}

function swissFailure(error: unknown): ActionResult {
  if (error instanceof LichessError) {
    console.error("Tournoi :", error.message);
    if (error.rateLimited) return { ok: false, message: "Lichess est occupé. Réessaie dans une minute." };
    // Token d'avant l'ajout du scope tournament:write.
    if (error.status === 401 || error.status === 403) {
      return { ok: false, message: "Clique sur « Sortir », puis reviens : il faut te reconnecter." };
    }
  }
  return { ok: false, message: "Ça n'a pas marché. Réessaie." };
}

/** « Participer » au tournoi suisse ouvert à un de ses groupes. */
export async function rejoindreTournoi(eventId: string): Promise<ActionResult> {
  const found = await mySwiss(eventId);
  if (!found) return { ok: false, message: "Ce tournoi n'est pas pour toi." };
  try {
    await joinSwiss(found.session.token, found.event.lichessId);
    return { ok: true };
  } catch (error) {
    return swissFailure(error);
  }
}

/** « Je m'arrête » : quitte un tournoi pas encore commencé, ou fait une pause. */
export async function quitterTournoi(eventId: string): Promise<ActionResult> {
  const found = await mySwiss(eventId);
  if (!found) return { ok: false, message: "Ce tournoi n'est pas pour toi." };
  try {
    await withdrawSwiss(found.session.token, found.event.lichessId);
    return { ok: true };
  } catch (error) {
    return swissFailure(error);
  }
}
