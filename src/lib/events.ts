import "server-only";

import { and, desc, eq, inArray, or, sql } from "drizzle-orm";

import { db, schema } from "@/db";

import type { Challenge, DeclineReason } from "./lichess";
import { declineReasonFor, getPerimeter } from "./perimeter";

// Événements : rondes (défis directs appariés par l'appli) et tournois suisses
// (créés sur Lichess). Les rondes passent outre le périmètre et les horaires : c'est
// le maître qui les lance. Les résultats se lisent en direct sur Lichess.

export type EventRow = typeof schema.events.$inferSelect;

export async function listEvents(schoolId: string): Promise<EventRow[]> {
  return db
    .select()
    .from(schema.events)
    .where(eq(schema.events.schoolId, schoolId))
    .orderBy(desc(schema.events.createdAt))
    .limit(50);
}

export async function getEvent(schoolId: string, id: string): Promise<EventRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, id), eq(schema.events.schoolId, schoolId)))
    .limit(1);
  return row ?? null;
}

export async function getPairings(eventId: string) {
  return db
    .select()
    .from(schema.eventPairings)
    .where(eq(schema.eventPairings.eventId, eventId))
    .orderBy(schema.eventPairings.board);
}

export async function getEventGroups(eventId: string) {
  return db
    .select({ id: schema.groups.id, name: schema.groups.name })
    .from(schema.eventGroups)
    .innerJoin(schema.groups, eq(schema.eventGroups.groupId, schema.groups.id))
    .where(eq(schema.eventGroups.eventId, eventId))
    .orderBy(schema.groups.name);
}

// ---------- Côté élève ----------

export type StudentRound = {
  eventId: string;
  name: string;
  minutes: number;
  /** null : exempt cette ronde. */
  color: "white" | "black" | null;
  opponent: string | null;
  gameId: string | null;
};

export type StudentSwiss = {
  eventId: string;
  lichessId: string;
  name: string;
  minutes: number;
  startsAt: Date | null;
  status: EventRow["status"];
};

/** Rondes en cours où l'élève est apparié, et tournois suisses ouverts à un de ses groupes. */
export async function studentEvents(me: string): Promise<{ rounds: StudentRound[]; swiss: StudentSwiss[] }> {
  const [pairings, swiss] = await Promise.all([
    db
      .select({ event: schema.events, pairing: schema.eventPairings })
      .from(schema.eventPairings)
      .innerJoin(schema.events, eq(schema.eventPairings.eventId, schema.events.id))
      .where(
        and(
          eq(schema.events.status, "running"),
          or(eq(schema.eventPairings.white, me), eq(schema.eventPairings.black, me)),
        ),
      ),
    db
      .selectDistinct({ event: schema.events })
      .from(schema.events)
      .innerJoin(schema.eventGroups, eq(schema.eventGroups.eventId, schema.events.id))
      .innerJoin(schema.members, eq(schema.members.groupId, schema.eventGroups.groupId))
      .where(
        and(
          eq(schema.events.kind, "swiss"),
          inArray(schema.events.status, ["planned", "running"]),
          eq(schema.members.lichessId, me),
        ),
      ),
  ]);
  return {
    rounds: pairings.map(({ event, pairing }) => {
      const white = pairing.white === me;
      return {
        eventId: event.id,
        name: event.name,
        minutes: event.clockMinutes,
        color: pairing.black === null ? null : white ? "white" : "black",
        opponent: white ? pairing.black : pairing.white,
        gameId: pairing.gameId,
      };
    }),
    swiss: swiss.map(({ event }) => ({
      eventId: event.id,
      lichessId: event.lichessId ?? "",
      name: event.name,
      minutes: event.clockMinutes,
      startsAt: event.startsAt,
      status: event.status,
    })),
  };
}

/** La table de l'élève avec les Blancs dans une ronde en cours (c'est lui qui envoie le défi). */
export async function myWhiteTable(me: string, eventId: string) {
  if (!/^[0-9a-f-]{36}$/.test(eventId)) return null;
  const [row] = await db
    .select({ board: schema.eventPairings.board, black: schema.eventPairings.black, minutes: schema.events.clockMinutes })
    .from(schema.eventPairings)
    .innerJoin(schema.events, eq(schema.eventPairings.eventId, schema.events.id))
    .where(
      and(
        eq(schema.eventPairings.eventId, eventId),
        eq(schema.eventPairings.white, me),
        eq(schema.events.status, "running"),
      ),
    )
    .limit(1);
  return row && row.black ? { board: row.board, opponent: row.black, minutes: row.minutes } : null;
}

export async function setTableGame(eventId: string, board: number, gameId: string): Promise<void> {
  await db
    .update(schema.eventPairings)
    .set({ gameId })
    .where(and(eq(schema.eventPairings.eventId, eventId), eq(schema.eventPairings.board, board)));
}

/** Le défi reçu est-il celui de la ronde (bon adversaire, bonne cadence, amical, standard) ? */
async function isRoundChallenge(me: string, c: Challenge): Promise<boolean> {
  if (c.rated || c.variant !== "standard" || !c.clock || c.clock.increment !== 0) return false;
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(schema.eventPairings)
    .innerJoin(schema.events, eq(schema.eventPairings.eventId, schema.events.id))
    .where(
      and(
        eq(schema.events.status, "running"),
        eq(schema.events.clockMinutes, c.clock.limit / 60),
        eq(schema.eventPairings.white, c.challenger.id),
        eq(schema.eventPairings.black, me),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Raison de refuser un défi reçu, ou null. Un défi de ronde passe toujours ; les
 * autres suivent le périmètre (groupes, pause, horaires, cadences).
 */
export async function challengeVerdict(
  me: string,
  c: Challenge,
): Promise<{ reason: DeclineReason | null; round: boolean }> {
  if (await isRoundChallenge(me, c)) return { reason: null, round: true };
  return { reason: declineReasonFor(await getPerimeter(me), c), round: false };
}

/**
 * Une partie hors périmètre est permise si elle vient d'un événement : table de ronde
 * entre les deux élèves, ou tournoi suisse de l'école ouvert à un groupe de l'élève.
 */
export async function eventGameAllowed(me: string, opponent: string, tournamentId: string | null): Promise<boolean> {
  const [table] = await db
    .select({ one: sql<number>`1` })
    .from(schema.eventPairings)
    .innerJoin(schema.events, eq(schema.eventPairings.eventId, schema.events.id))
    .where(
      and(
        inArray(schema.events.status, ["running", "finished"]),
        or(
          and(eq(schema.eventPairings.white, me), eq(schema.eventPairings.black, opponent)),
          and(eq(schema.eventPairings.white, opponent), eq(schema.eventPairings.black, me)),
        ),
      ),
    )
    .limit(1);
  if (table) return true;

  // Tournois suisses ouverts à un de mes groupes.
  const swiss = await db
    .selectDistinct({ id: schema.events.id, lichessId: schema.events.lichessId, status: schema.events.status })
    .from(schema.events)
    .innerJoin(schema.eventGroups, eq(schema.eventGroups.eventId, schema.events.id))
    .innerJoin(schema.members, eq(schema.members.groupId, schema.eventGroups.groupId))
    .where(and(eq(schema.events.kind, "swiss"), eq(schema.members.lichessId, me)));
  if (tournamentId && swiss.some((s) => s.lichessId === tournamentId && s.status !== "cancelled")) return true;

  // Sans id de tournoi : un suisse en cours, et l'adversaire invité au même tournoi.
  const running = swiss.filter((s) => s.status === "running" || s.status === "planned").map((s) => s.id);
  if (running.length === 0) return false;
  const [mate] = await db
    .select({ one: sql<number>`1` })
    .from(schema.eventGroups)
    .innerJoin(schema.members, eq(schema.members.groupId, schema.eventGroups.groupId))
    .where(and(inArray(schema.eventGroups.eventId, running), eq(schema.members.lichessId, opponent)))
    .limit(1);
  return mate !== undefined;
}
