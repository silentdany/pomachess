import "server-only";

import { eq, inArray } from "drizzle-orm";

import { db, schema } from "@/db";

import { toRule } from "./groups";
import type { Challenge, DeclineReason } from "./lichess";
import { type Access, computePerimeter, type Rule, sharedClocks } from "./rules";

/**
 * Qui peut jouer avec qui, et quand. Les copains sont les membres des mêmes
 * groupes, plus, si un de mes groupes est ouvert à l'école, les élèves de l'école
 * dont un groupe est ouvert aussi (la relation reste symétrique).
 * Règle d'un groupe : la sienne, sinon celle de l'école, sinon NO_RULE.
 * Un élève dans plusieurs groupes suit les règles les plus larges ; la pause bloque tout.
 * Ces règles ne s'appliquent que dans l'appli, pas sur lichess.org.
 */
export type Perimeter = {
  me: string;
  /** null : dans aucun groupe. */
  self: Access | null;
  friends: Map<string, Access>;
};

export async function getPerimeter(me: string, at = new Date()): Promise<Perimeter> {
  const mine = await db
    .select({ groupId: schema.members.groupId, schoolId: schema.groups.schoolId })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .where(eq(schema.members.lichessId, me));
  if (mine.length === 0) return { me, self: null, friends: new Map() };

  const schoolIds = [...new Set(mine.map((m) => m.schoolId))];
  const [schools, ruleRows, memberRows] = await Promise.all([
    db
      .select({ id: schema.schools.id, timezone: schema.schools.timezone })
      .from(schema.schools)
      .where(inArray(schema.schools.id, schoolIds)),
    db.select().from(schema.groupRules).where(inArray(schema.groupRules.schoolId, schoolIds)),
    db
      .select({
        id: schema.members.lichessId,
        groupId: schema.members.groupId,
        paused: schema.members.paused,
        schoolId: schema.groups.schoolId,
      })
      .from(schema.members)
      .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
      .where(inArray(schema.groups.schoolId, schoolIds)),
  ]);

  const byGroup = new Map<string, Rule>();
  const bySchool = new Map<string, Rule>();
  for (const row of ruleRows) {
    if (row.groupId) byGroup.set(row.groupId, toRule(row));
    else bySchool.set(row.schoolId, toRule(row));
  }
  const timeZones = new Map(schools.map((s) => [s.id, s.timezone]));
  return { me, ...computePerimeter(me, memberRows, { byGroup, bySchool, timeZones }, at) };
}

/** Peut-on jouer contre `id` maintenant (défi envoyé ou reçu) ? */
export function canPlayWith(p: Perimeter, id: string): boolean {
  const friend = p.friends.get(id);
  return (
    p.self !== null &&
    !p.self.paused &&
    p.self.now &&
    friend !== undefined &&
    !friend.paused &&
    friend.now &&
    sharedClocks(p.self, friend).length > 0
  );
}

/** Cadences proposées contre `id` : celles que les deux élèves ont le droit de jouer. */
export function clocksWith(p: Perimeter, id: string): number[] {
  const friend = p.friends.get(id);
  return p.self && friend ? sharedClocks(p.self, friend) : [];
}

/** Raison de refuser un défi reçu, ou null s'il est acceptable. */
export function declineReasonFor(p: Perimeter, c: Challenge): DeclineReason | null {
  const friend = p.friends.get(c.challenger.id);
  if (!p.self || p.self.paused || !friend || friend.paused) return "generic";
  if (!p.self.now || !friend.now) return "later";
  if (c.variant !== "standard") return "standard";
  if (c.rated) return "casual";
  if (!c.clock || !clocksWith(p, c.challenger.id).includes(c.clock.limit / 60)) return "timeControl";
  return null;
}
