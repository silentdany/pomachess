import "server-only";

import { eq, inArray } from "drizzle-orm";

import { db, schema } from "@/db";

import { getTeamsOf } from "./lichess";
import type { Session } from "./session";

export type SchoolAccess = {
  school: typeof schema.schools.$inferSelect;
  /** Rôle maître ou co-maître, ou null pour un élève. */
  staffRole: (typeof schema.staffRole.enumValues)[number] | null;
};

/**
 * École de l'utilisateur. Un maître est trouvé par la table staff ;
 * un élève par son appartenance à l'équipe Lichess d'une école connue.
 */
export async function findSchool(session: Session): Promise<SchoolAccess | null> {
  const staffRows = await db
    .select({ school: schema.schools, role: schema.staff.role })
    .from(schema.staff)
    .innerJoin(schema.schools, eq(schema.staff.schoolId, schema.schools.id))
    .where(eq(schema.staff.lichessId, session.id))
    .limit(1);
  if (staffRows[0]) return { school: staffRows[0].school, staffRole: staffRows[0].role };

  const teams = await getTeamsOf(session.username, session.token);
  if (teams.length === 0) return null;
  const [school] = await db
    .select()
    .from(schema.schools)
    .where(
      inArray(
        schema.schools.lichessTeamId,
        teams.map((t) => t.id),
      ),
    )
    .limit(1);
  return school ? { school, staffRole: null } : null;
}
