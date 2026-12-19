import "server-only";

import { and, eq, inArray, ne, sql } from "drizzle-orm";

import { db, schema } from "@/db";
import { ALLOWED_CLOCKS } from "@/db/schema";

import type { Challenge, DeclineReason } from "./lichess";

/**
 * Qui peut jouer avec qui. Les copains sont les membres des mêmes groupes.
 * `paused` bloque tout : un élève en pause dans un groupe ne joue avec personne.
 * Les règles de groupe (horaires, cadences par groupe) arrivent à l'étape 6 ;
 * en attendant, les cadences autorisées sont celles de l'appli.
 */
export type Perimeter = {
  me: string;
  selfPaused: boolean;
  /** Copains (ids Lichess) avec leur état de pause global. */
  friends: Map<string, { paused: boolean }>;
  clocks: readonly number[];
};

export async function getPerimeter(me: string): Promise<Perimeter> {
  const mine = await db
    .select({ groupId: schema.members.groupId, paused: schema.members.paused })
    .from(schema.members)
    .where(eq(schema.members.lichessId, me));

  const friends = new Map<string, { paused: boolean }>();
  const groupIds = mine.map((m) => m.groupId);
  if (groupIds.length > 0) {
    const friendIds = db
      .selectDistinct({ id: schema.members.lichessId })
      .from(schema.members)
      .where(and(inArray(schema.members.groupId, groupIds), ne(schema.members.lichessId, me)));
    const rows = await db
      .select({
        id: schema.members.lichessId,
        paused: sql<boolean>`bool_or(${schema.members.paused})`,
      })
      .from(schema.members)
      .where(inArray(schema.members.lichessId, friendIds))
      .groupBy(schema.members.lichessId);
    for (const row of rows) friends.set(row.id, { paused: row.paused });
  }

  return { me, selfPaused: mine.some((m) => m.paused), friends, clocks: ALLOWED_CLOCKS };
}

/** Peut-on jouer contre `id` (défi envoyé ou reçu) ? */
export function canPlayWith(p: Perimeter, id: string): boolean {
  const friend = p.friends.get(id);
  return !p.selfPaused && friend !== undefined && !friend.paused;
}

/** Raison de refuser un défi reçu, ou null s'il est acceptable. */
export function declineReasonFor(p: Perimeter, c: Challenge): DeclineReason | null {
  if (!canPlayWith(p, c.challenger.id)) return "generic";
  if (c.variant !== "standard") return "standard";
  if (c.rated) return "casual";
  if (!c.clock || !p.clocks.includes(c.clock.limit / 60)) return "timeControl";
  return null;
}
