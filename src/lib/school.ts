import "server-only";

import { eq } from "drizzle-orm";

import { db, schema } from "@/db";

import type { Session } from "./session";

export type SchoolAccess = {
  school: typeof schema.schools.$inferSelect;
  /** Rôle maître ou co-maître, ou null pour un élève. */
  staffRole: (typeof schema.staffRole.enumValues)[number] | null;
};

/**
 * École de l'utilisateur, sans appel à Lichess : un maître par la table staff,
 * un élève par ses groupes (le roster Lichess reste réservé au maître).
 */
export async function findSchool(session: Session): Promise<SchoolAccess | null> {
  const [staff] = await db
    .select({ school: schema.schools, role: schema.staff.role })
    .from(schema.staff)
    .innerJoin(schema.schools, eq(schema.staff.schoolId, schema.schools.id))
    .where(eq(schema.staff.lichessId, session.id))
    .limit(1);
  if (staff) return { school: staff.school, staffRole: staff.role };

  const [member] = await db
    .select({ school: schema.schools })
    .from(schema.members)
    .innerJoin(schema.groups, eq(schema.members.groupId, schema.groups.id))
    .innerJoin(schema.schools, eq(schema.groups.schoolId, schema.schools.id))
    .where(eq(schema.members.lichessId, session.id))
    .limit(1);
  return member ? { school: member.school, staffRole: null } : null;
}
