import "server-only";

import { and, asc, count, eq, sql } from "drizzle-orm";

import { db, schema } from "@/db";

import type { Rule } from "./rules";

export { describeRule, NO_RULE, type Rule } from "./rules";

// Lectures de l'espace maître : groupes, membres, règles.

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);

/** Ligne de group_rules vers Rule (heures "HH:MM", cadences triées). */
export function toRule(row: typeof schema.groupRules.$inferSelect): Rule {
  return {
    clocks: [...row.clocks].sort((a, b) => a - b),
    playFrom: hhmm(row.playFrom),
    playUntil: hhmm(row.playUntil),
    weekend: row.weekend,
    openToSchool: row.openToSchool,
  };
}

export type GroupSummary = {
  id: string;
  name: string;
  slotLabel: string | null;
  members: number;
  paused: number;
  ownRule: boolean;
};

export async function listGroups(schoolId: string): Promise<GroupSummary[]> {
  const rows = await db
    .select({
      id: schema.groups.id,
      name: schema.groups.name,
      slotLabel: schema.groups.slotLabel,
      members: count(schema.members.lichessId),
      paused: sql<number>`count(*) filter (where ${schema.members.paused})`.mapWith(Number),
      ownRule: sql<boolean>`bool_or(${schema.groupRules.id} is not null)`,
    })
    .from(schema.groups)
    .leftJoin(schema.members, eq(schema.members.groupId, schema.groups.id))
    .leftJoin(schema.groupRules, eq(schema.groupRules.groupId, schema.groups.id))
    .where(eq(schema.groups.schoolId, schoolId))
    .groupBy(schema.groups.id)
    .orderBy(asc(schema.groups.name));
  return rows.map((r) => ({ ...r, ownRule: r.ownRule === true }));
}

/** Élèves de chaque groupe de l'école. */
export async function groupStudents(schoolId: string): Promise<Map<string, string[]>> {
  const rows = await db
    .select({ groupId: schema.members.groupId, id: schema.members.lichessId })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .where(eq(schema.groups.schoolId, schoolId))
    .orderBy(asc(schema.members.lichessId));
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.groupId, [...(out.get(r.groupId) ?? []), r.id]);
  return out;
}

/** Ids des élèves placés dans au moins un groupe de l'école. */
export async function groupedIds(schoolId: string): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: schema.members.lichessId })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .where(eq(schema.groups.schoolId, schoolId));
  return new Set(rows.map((r) => r.id));
}

export async function getMembers(groupId: string) {
  return db
    .select({ id: schema.members.lichessId, paused: schema.members.paused, joinedAt: schema.members.joinedAt })
    .from(schema.members)
    .where(eq(schema.members.groupId, groupId))
    .orderBy(asc(schema.members.lichessId));
}

export async function getGroupRule(groupId: string): Promise<Rule | null> {
  const [row] = await db.select().from(schema.groupRules).where(eq(schema.groupRules.groupId, groupId)).limit(1);
  return row ? toRule(row) : null;
}

export async function getSchoolRule(schoolId: string): Promise<Rule | null> {
  const [row] = await db
    .select()
    .from(schema.groupRules)
    .where(and(eq(schema.groupRules.schoolId, schoolId), eq(schema.groupRules.scope, "school")))
    .limit(1);
  return row ? toRule(row) : null;
}
