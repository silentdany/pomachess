"use server";

import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { db, schema } from "@/db";
import { pairRound, ROUND_INTERVALS, schoolTimeToDate } from "@/lib/event-logic";
import { getEvent } from "@/lib/events";
import { createSwiss, LichessError, scheduleNextSwissRound, terminateSwiss } from "@/lib/lichess";
import { CLOCKS } from "@/lib/rules";
import { type StaffContext, staffForAction } from "@/lib/staff";

import type { ActionResult } from "../actions";

// Rondes et tournois suisses. Chaque action revérifie le droit maître et que
// l'événement, les groupes et les élèves appartiennent à l'école du maître.

const DENIED: ActionResult = { ok: false, message: "Action réservée aux maîtres. Reconnectez-vous par « Espace maître »." };

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function readClock(formData: FormData): number | null {
  const minutes = Number(text(formData, "cadence"));
  return (CLOCKS as readonly number[]).includes(minutes) ? minutes : null;
}

function lichessMessage(error: unknown, what: string): string {
  if (error instanceof LichessError) {
    console.error("Événement :", error.message);
    if (error.rateLimited) return "Lichess est occupé. Réessayez dans une minute.";
    if (error.status === 401 || error.status === 403) return "Lichess refuse. Reconnectez-vous par « Espace maître ».";
    if (error.status === 400) return `Lichess a refusé ${what}. Êtes-vous chef de l'équipe du club ?`;
  }
  return "Lichess ne répond pas. Réessayez.";
}

/** Élèves de l'école, pas en pause, parmi `ids` (ou de `groupIds`). */
async function activeStudents(ctx: StaffContext, by: { ids?: string[]; groupIds?: string[] }): Promise<string[]> {
  const conditions = [eq(schema.groups.schoolId, ctx.school.id), eq(schema.members.paused, false)];
  if (by.ids) conditions.push(inArray(schema.members.lichessId, by.ids));
  if (by.groupIds) conditions.push(inArray(schema.members.groupId, by.groupIds));
  const rows = await db
    .selectDistinct({ id: schema.members.lichessId })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .where(and(...conditions));
  return rows.map((r) => r.id).sort();
}

// ---------- Rondes ----------

/** Tire les paires parmi les élèves cochés et lance la ronde tout de suite. */
export async function creerRonde(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const minutes = readClock(formData);
  if (!minutes) return { ok: false, message: "Choisissez une cadence." };
  const asked = formData.getAll("joueurs").filter((v): v is string => typeof v === "string");
  if (asked.length > 200) return { ok: false, message: "200 joueurs au plus." };
  const players = await activeStudents(ctx, { ids: asked });
  if (players.length < 2) return { ok: false, message: "Cochez au moins deux élèves (hors pause)." };

  const [running] = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(
      and(eq(schema.events.schoolId, ctx.school.id), eq(schema.events.kind, "round"), eq(schema.events.status, "running")),
    )
    .limit(1);
  if (running) return { ok: false, message: "Une ronde est déjà en cours. Terminez-la d'abord." };

  const id = randomUUID();
  const name =
    text(formData, "nom").slice(0, 60) ||
    `Ronde du ${new Intl.DateTimeFormat("fr-FR", { timeZone: ctx.school.timezone, day: "numeric", month: "long" }).format(new Date())}`;
  await db.batch([
    db.insert(schema.events).values({
      id,
      schoolId: ctx.school.id,
      kind: "round",
      name,
      clockMinutes: minutes,
      status: "running",
    }),
    db.insert(schema.eventPairings).values(pairRound(players).map((p) => ({ eventId: id, ...p }))),
  ]);
  redirect(`/maitre/evenements/${id}`);
}

/** La ronde est finie : les bandeaux disparaissent côté élève. */
export async function terminerRonde(eventId: string): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const event = await getEvent(ctx.school.id, eventId);
  if (!event || event.kind !== "round") return { ok: false, message: "Ronde introuvable." };
  await db.update(schema.events).set({ status: "finished" }).where(eq(schema.events.id, event.id));
  refresh();
  return { ok: true };
}

// ---------- Tournois suisses ----------

export async function creerSuisse(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const name = text(formData, "nom");
  if (name.length < 2 || name.length > 30) return { ok: false, message: "Un nom de 2 à 30 caractères." };
  const minutes = readClock(formData);
  if (!minutes) return { ok: false, message: "Choisissez une cadence." };
  const nbRounds = Number(text(formData, "rondes"));
  if (!Number.isInteger(nbRounds) || nbRounds < 3 || nbRounds > 15) return { ok: false, message: "De 3 à 15 rondes." };
  const interval = Number(text(formData, "pause"));
  if (!ROUND_INTERVALS.some((r) => r.value === interval)) return { ok: false, message: "Choisissez la pause entre les rondes." };
  const startsAt = schoolTimeToDate(text(formData, "date"), text(formData, "heure"), ctx.school.timezone);
  const now = Date.now();
  if (!startsAt || startsAt.getTime() < now + 60_000) return { ok: false, message: "Le début doit être dans le futur." };
  if (startsAt.getTime() > now + 30 * 24 * 3600_000) return { ok: false, message: "Le début doit être dans les 30 jours." };

  const askedGroups = formData.getAll("groupes").filter((v): v is string => typeof v === "string");
  const groups = await db
    .select({ id: schema.groups.id })
    .from(schema.groups)
    .where(and(eq(schema.groups.schoolId, ctx.school.id), inArray(schema.groups.id, askedGroups.slice(0, 50))));
  if (groups.length === 0) return { ok: false, message: "Choisissez au moins un groupe." };
  // Seuls les élèves de ces groupes (hors pause) peuvent rejoindre le tournoi sur Lichess.
  const allowList = await activeStudents(ctx, { groupIds: groups.map((g) => g.id) });
  if (allowList.length < 2) return { ok: false, message: "Il faut au moins deux élèves (hors pause) dans ces groupes." };

  let lichessId: string;
  try {
    const swiss = await createSwiss(ctx.session.token, ctx.school.lichessTeamId, {
      name,
      minutes,
      nbRounds,
      startsAt: startsAt.getTime(),
      roundInterval: interval,
      allowList,
    });
    lichessId = swiss.id;
  } catch (error) {
    return { ok: false, message: lichessMessage(error, "le tournoi") };
  }

  const id = randomUUID();
  await db.batch([
    db.insert(schema.events).values({
      id,
      schoolId: ctx.school.id,
      kind: "swiss",
      lichessId,
      name,
      clockMinutes: minutes,
      startsAt,
      status: "planned",
    }),
    db.insert(schema.eventGroups).values(groups.map((g) => ({ eventId: id, groupId: g.id }))),
  ]);
  redirect(`/maitre/evenements/${id}`);
}

async function withSwiss(
  eventId: string,
  run: (ctx: StaffContext, lichessId: string, id: string) => Promise<ActionResult>,
): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const event = await getEvent(ctx.school.id, eventId);
  if (!event || event.kind !== "swiss" || !event.lichessId) return { ok: false, message: "Tournoi introuvable." };
  return run(ctx, event.lichessId, event.id);
}

/** Lance la ronde suivante dans 15 secondes (les rondes suivantes restent à lancer à la main). */
export async function lancerRondeSuivante(eventId: string): Promise<ActionResult> {
  return withSwiss(eventId, async (ctx, lichessId) => {
    try {
      await scheduleNextSwissRound(ctx.session.token, lichessId, Date.now() + 15_000);
    } catch (error) {
      return { ok: false, message: lichessMessage(error, "la ronde") };
    }
    refresh();
    return { ok: true, message: "La ronde commence dans 15 secondes." };
  });
}

export async function arreterSuisse(eventId: string): Promise<ActionResult> {
  return withSwiss(eventId, async (ctx, lichessId, id) => {
    try {
      await terminateSwiss(ctx.session.token, lichessId);
    } catch (error) {
      return { ok: false, message: lichessMessage(error, "l'arrêt") };
    }
    await db.update(schema.events).set({ status: "finished" }).where(eq(schema.events.id, id));
    refresh();
    return { ok: true };
  });
}

// ---------- Les deux ----------

/** Supprime l'événement chez nous (un suisse pas fini est d'abord arrêté sur Lichess). */
export async function supprimerEvenement(eventId: string): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const event = await getEvent(ctx.school.id, eventId);
  if (!event) return { ok: false, message: "Événement introuvable." };
  if (event.kind === "swiss" && event.lichessId && event.status !== "finished") {
    try {
      await terminateSwiss(ctx.session.token, event.lichessId);
    } catch (error) {
      // Déjà fini ou supprimé sur Lichess : on supprime quand même chez nous.
      if (!(error instanceof LichessError && (error.status === 400 || error.status === 404))) {
        return { ok: false, message: lichessMessage(error, "l'arrêt") };
      }
    }
  }
  await db.delete(schema.events).where(eq(schema.events.id, event.id));
  redirect("/maitre/evenements");
}
