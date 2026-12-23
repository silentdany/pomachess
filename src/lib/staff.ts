import "server-only";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/db";

import { getAccount, getTeamMembers, getTeamRequests, type JoinRequest, LichessError, type TeamMember } from "./lichess";
import { isClassTeam } from "./lichess-class";
import { getSession, type Session } from "./session";

// Espace maître. Le droit vient seulement de la table `staff` ; l'espace choisi à la
// connexion (« Espace maître ») ne fait que donner au token les scopes d'équipe.

export type School = typeof schema.schools.$inferSelect;
export type StaffContext = {
  session: Session;
  school: School;
  role: (typeof schema.staffRole.enumValues)[number];
};

async function staffRow(lichessId: string) {
  const [row] = await db
    .select({ school: schema.schools, role: schema.staff.role })
    .from(schema.staff)
    .innerJoin(schema.schools, eq(schema.staff.schoolId, schema.schools.id))
    .where(eq(schema.staff.lichessId, lichessId))
    .limit(1);
  return row ?? null;
}

/** L'école dont ce compte est maître, ou null. */
export async function schoolOfStaff(lichessId: string) {
  return (await staffRow(lichessId))?.school ?? null;
}

/**
 * Pour une page de l'espace maître. Pas de session : accueil. Pas maître : Ma classe,
 * ou la création d'une école si le compte est entré par « Espace maître ».
 * Maître entré comme élève : `espace` (le token n'a pas les scopes d'équipe).
 */
export async function requireStaff(): Promise<{ ok: true; ctx: StaffContext } | { ok: false; reason: "espace" }> {
  const session = await getSession();
  if (!session) redirect("/");
  const row = await staffRow(session.id);
  if (!row) redirect(session.space === "maitre" ? "/maitre/ecole" : "/classe");
  if (session.space !== "maitre") return { ok: false, reason: "espace" };
  return { ok: true, ctx: { session, school: row.school, role: row.role } };
}

/** Pour une server action : le contexte maître, ou null (l'action refuse alors). */
export async function staffForAction(): Promise<StaffContext | null> {
  const session = await getSession();
  if (!session || session.space !== "maitre") return null;
  const row = await staffRow(session.id);
  return row ? { session, school: row.school, role: row.role } : null;
}

/** Le groupe, s'il appartient bien à l'école du maître. */
export async function groupOfSchool(schoolId: string, groupId: string) {
  if (!/^[0-9a-f-]{36}$/.test(groupId)) return null;
  const [group] = await db
    .select()
    .from(schema.groups)
    .where(and(eq(schema.groups.id, groupId), eq(schema.groups.schoolId, schoolId)))
    .limit(1);
  return group ?? null;
}

// ---------- Club Lichess (roster et demandes) ----------

export type Club =
  | { kind: "ok"; members: TeamMember[]; requests: JoinRequest[] }
  | { kind: "erreur"; message: string };

/**
 * L'équipe d'une classe Lichess n'a pas de demandes d'adhésion, et ses enseignants n'ont pas
 * le droit de les lire : Lichess répond 400. Ce n'est pas une panne, il n'y a rien à lire.
 */
async function readRequests(teamId: string, token: string): Promise<JoinRequest[]> {
  try {
    return await getTeamRequests(teamId, token);
  } catch (error) {
    if (error instanceof LichessError && error.status === 400) return [];
    throw error;
  }
}

/**
 * Membres et demandes d'adhésion du club. Lichess répond 401 aussi bien pour un
 * token mort que pour un token sans `team:read` : on tranche avec /api/account.
 * Token mort : redirection vers /auth/expiree.
 */
export async function readClub(ctx: StaffContext, withRequests: boolean): Promise<Club> {
  const { token } = ctx.session;
  const teamId = ctx.school.lichessTeamId;
  let expired = false;
  let result: Club;
  try {
    const members = await getTeamMembers(teamId, token);
    const requests = withRequests && !isClassTeam(teamId) ? await readRequests(teamId, token) : [];
    result = { kind: "ok", members, requests };
  } catch (error) {
    if (!(error instanceof LichessError)) throw error;
    if (error.status === 401 || error.status === 403) {
      try {
        await getAccount(token);
        result = { kind: "erreur", message: "Lichess refuse l'accès au club. Êtes-vous chef de l'équipe ?" };
      } catch (again) {
        if (!(again instanceof LichessError && again.unauthorized)) throw again;
        expired = true;
        result = { kind: "erreur", message: "" };
      }
    } else {
      result = {
        kind: "erreur",
        message: error.rateLimited ? "Lichess est occupé. Réessayez dans une minute." : "Lichess ne répond pas.",
      };
    }
  }
  // redirect() hors du try : il fonctionne en lançant une exception.
  if (expired) redirect("/auth/expiree");
  return result;
}
