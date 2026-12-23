"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { db, schema } from "@/db";
import { getTeam, LichessError } from "@/lib/lichess";
import { CLASS_TEAM_OPTION } from "@/lib/lichess-class";
import { getSession } from "@/lib/session";
import { schoolOfStaff } from "@/lib/staff";

import type { ActionResult } from "../actions";
import { isClassLink, teamIdFrom, TIMEZONES } from "./ecole-logic";

// Création d'une école par un maître, sans intervention de notre part. Le droit vient
// de Lichess : il faut être chef de l'équipe à relier (un club, ou l'équipe d'une classe
// Lichess, dont les enseignants sont chefs), et l'équipe doit être fermée. On ne stocke que le nom de l'école, l'id du club et le fuseau (règle 2).

export async function creerEcole(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session || session.space !== "maitre") {
    return { ok: false, message: "Reconnectez-vous par « Espace maître »." };
  }
  if (await schoolOfStaff(session.id)) redirect("/maitre");

  const name = String(formData.get("nom") ?? "").trim();
  const link = String(formData.get("club") ?? "");
  const teamId = teamIdFrom(link);
  const timezone = String(formData.get("fuseau") ?? "");

  if (name.length < 2 || name.length > 80) return { ok: false, message: "Donnez un nom d'école (2 à 80 caractères)." };
  if (!teamId) return { ok: false, message: "Collez le lien de votre classe ou de votre club Lichess, par exemple lichess.org/team/mon-ecole." };
  if (!TIMEZONES.some((t) => t.id === timezone)) return { ok: false, message: "Choisissez un fuseau horaire." };

  let team;
  try {
    team = await getTeam(teamId);
    // Un club de 8 lettres recopié avec une majuscule ressemble à une classe : on essaie les deux.
    if (!team && teamId !== teamId.toLowerCase()) team = await getTeam(teamId.toLowerCase());
  } catch (error) {
    if (error instanceof LichessError) console.error("Création d'école :", error.message);
    return { ok: false, message: "Lichess ne répond pas. Réessayez dans une minute." };
  }
  if (!team && isClassLink(link)) {
    return {
      ok: false,
      message: `Cette classe n'a pas encore d'équipe. Dans ses réglages sur Lichess, cochez « ${CLASS_TEAM_OPTION} », puis réessayez.`,
    };
  }
  if (!team) return { ok: false, message: "Ce club n'existe pas sur Lichess. Vérifiez le lien." };
  if (!team.leaders.includes(session.id)) {
    return { ok: false, message: "Vous devez être chef de ce club sur Lichess pour le relier." };
  }
  if (team.open) {
    return {
      ok: false,
      message: "Ce club est ouvert à tous. Sur Lichess, passez-le en « adhésion sur demande », puis réessayez.",
    };
  }

  const [taken] = await db
    .select({ id: schema.schools.id })
    .from(schema.schools)
    .where(eq(schema.schools.lichessTeamId, team.id))
    .limit(1);
  if (taken) return { ok: false, message: "Ce club est déjà relié à une école." };

  // Les deux lignes ensemble ou rien (lot exécuté dans une transaction).
  const schoolId = crypto.randomUUID();
  try {
    await db.batch([
      db.insert(schema.schools).values({ id: schoolId, name, lichessTeamId: team.id, timezone }),
      db.insert(schema.staff).values({ lichessId: session.id, schoolId, role: "teacher" }),
    ]);
  } catch (error) {
    console.error("Création d'école :", error instanceof Error ? error.message : "erreur");
    return { ok: false, message: "L'école n'a pas pu être créée. Réessayez." };
  }
  redirect("/maitre");
}
