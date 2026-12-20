"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { db, schema } from "@/db";
import { CLOCKS as ALLOWED_CLOCKS } from "@/lib/rules";
import { answerTeamRequest, getTeam, getTeamMembers, LichessError } from "@/lib/lichess";
import { groupOfSchool, type StaffContext, staffForAction } from "@/lib/staff";

// Actions de l'espace maître. Chacune revérifie le droit (table staff) et que le
// groupe visé appartient à l'école du maître. Règle 2 : on ne stocke que des ids
// Lichess, des noms de groupes et des réglages.

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

const LICHESS_ID = /^[a-z0-9][a-z0-9_-]{1,29}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NAME = 60;

const DENIED: ActionResult = { ok: false, message: "Action réservée aux maîtres. Reconnectez-vous par « Espace maître »." };

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function lichessMessage(error: unknown): string {
  if (error instanceof LichessError) {
    console.error("Espace maître :", error.message);
    if (error.rateLimited) return "Lichess est occupé. Réessayez dans une minute.";
    if (error.status === 401 || error.status === 403) return "Lichess refuse. Reconnectez-vous par « Espace maître ».";
  }
  return "Lichess ne répond pas. Réessayez.";
}

async function withGroup(
  groupId: string,
  run: (ctx: StaffContext, group: typeof schema.groups.$inferSelect) => Promise<ActionResult>,
): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const group = await groupOfSchool(ctx.school.id, groupId);
  if (!group) return { ok: false, message: "Groupe introuvable." };
  return run(ctx, group);
}

// ---------- Groupes ----------

function readGroupFields(formData: FormData): { name: string; slot: string | null } | string {
  const name = text(formData, "nom");
  const slot = text(formData, "creneau");
  if (!name) return "Donnez un nom au groupe.";
  if (name.length > MAX_NAME || slot.length > MAX_NAME) return `${MAX_NAME} caractères au plus.`;
  return { name, slot: slot || null };
}

async function nameTaken(schoolId: string, name: string, exceptId?: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.groups.id })
    .from(schema.groups)
    .where(and(eq(schema.groups.schoolId, schoolId), sql`lower(${schema.groups.name}) = lower(${name})`));
  return rows.some((r) => r.id !== exceptId);
}

export async function creerGroupe(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const fields = readGroupFields(formData);
  if (typeof fields === "string") return { ok: false, message: fields };
  if (await nameTaken(ctx.school.id, fields.name)) return { ok: false, message: "Un groupe porte déjà ce nom." };
  const [group] = await db
    .insert(schema.groups)
    .values({ schoolId: ctx.school.id, name: fields.name, slotLabel: fields.slot })
    .returning({ id: schema.groups.id });
  redirect(`/maitre/groupes/${group.id}`);
}

export async function renommerGroupe(
  groupId: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return withGroup(groupId, async (ctx, group) => {
    const fields = readGroupFields(formData);
    if (typeof fields === "string") return { ok: false, message: fields };
    if (await nameTaken(ctx.school.id, fields.name, group.id)) {
      return { ok: false, message: "Un groupe porte déjà ce nom." };
    }
    await db
      .update(schema.groups)
      .set({ name: fields.name, slotLabel: fields.slot })
      .where(eq(schema.groups.id, group.id));
    refresh();
    return { ok: true, message: "Enregistré." };
  });
}

export async function supprimerGroupe(groupId: string): Promise<ActionResult> {
  const result = await withGroup(groupId, async (_ctx, group) => {
    // Les membres et la règle du groupe partent avec lui (on delete cascade).
    await db.delete(schema.groups).where(eq(schema.groups.id, group.id));
    return { ok: true };
  });
  if (!result.ok) return result;
  redirect("/maitre");
}

// ---------- Membres ----------

export async function ajouterEleves(
  groupId: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return withGroup(groupId, async (ctx, group) => {
    const ids = [
      ...new Set(
        formData
          .getAll("eleve")
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.toLowerCase()),
      ),
    ];
    if (ids.length === 0) return { ok: false, message: "Cochez au moins un élève." };
    if (ids.length > 200 || !ids.every((id) => LICHESS_ID.test(id))) {
      return { ok: false, message: "Liste d'élèves invalide." };
    }
    // Seulement des membres du club Lichess de l'école.
    let club: Set<string>;
    try {
      club = new Set((await getTeamMembers(ctx.school.lichessTeamId, ctx.session.token)).map((m) => m.id));
    } catch (error) {
      return { ok: false, message: lichessMessage(error) };
    }
    const outside = ids.filter((id) => !club.has(id));
    if (outside.length > 0) return { ok: false, message: "Ces comptes ne sont pas dans le club : " + outside.join(", ") };

    const added = await db
      .insert(schema.members)
      .values(ids.map((lichessId) => ({ groupId: group.id, lichessId })))
      .onConflictDoNothing()
      .returning({ id: schema.members.lichessId });
    refresh();
    return { ok: true, message: added.length === 1 ? "1 élève ajouté." : `${added.length} élèves ajoutés.` };
  });
}

export async function retirerEleve(groupId: string, lichessId: string): Promise<ActionResult> {
  return withGroup(groupId, async (_ctx, group) => {
    if (!LICHESS_ID.test(lichessId)) return { ok: false, message: "Élève introuvable." };
    await db
      .delete(schema.members)
      .where(and(eq(schema.members.groupId, group.id), eq(schema.members.lichessId, lichessId)));
    refresh();
    return { ok: true };
  });
}

/** Pause : l'élève ne peut plus défier ni être défié dans l'appli. */
export async function mettreEnPause(groupId: string, lichessId: string, paused: boolean): Promise<ActionResult> {
  return withGroup(groupId, async (_ctx, group) => {
    if (!LICHESS_ID.test(lichessId)) return { ok: false, message: "Élève introuvable." };
    await db
      .update(schema.members)
      .set({ paused })
      .where(and(eq(schema.members.groupId, group.id), eq(schema.members.lichessId, lichessId)));
    refresh();
    return { ok: true };
  });
}

// ---------- Règles ----------

type RuleValues = {
  clocks: number[];
  playFrom: string | null;
  playUntil: string | null;
  weekend: boolean;
  openToSchool: boolean;
};

function readRule(formData: FormData): RuleValues | string {
  const allowed: readonly number[] = ALLOWED_CLOCKS;
  const clocks = [...new Set(formData.getAll("cadence").map(Number))].filter((c) => allowed.includes(c));
  if (clocks.length === 0) return "Gardez au moins une cadence.";
  const limited = formData.get("horaires") === "on";
  const playFrom = text(formData, "de");
  const playUntil = text(formData, "a");
  if (limited) {
    if (!TIME.test(playFrom) || !TIME.test(playUntil)) return "Indiquez les deux heures.";
    if (playFrom >= playUntil) return "L'heure de fin doit être après l'heure de début.";
  }
  return {
    clocks: clocks.sort((a, b) => a - b),
    playFrom: limited ? playFrom : null,
    playUntil: limited ? playUntil : null,
    weekend: formData.get("weekend") === "on",
    openToSchool: formData.get("ouvert") === "ecole",
  };
}

export async function enregistrerReglesGroupe(
  groupId: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return withGroup(groupId, async (ctx, group) => {
    const rule = readRule(formData);
    if (typeof rule === "string") return { ok: false, message: rule };
    await db
      .insert(schema.groupRules)
      .values({ schoolId: ctx.school.id, groupId: group.id, scope: "group", ...rule })
      .onConflictDoUpdate({ target: schema.groupRules.groupId, set: rule });
    refresh();
    return { ok: true, message: "Règles enregistrées." };
  });
}

/** Le groupe suit de nouveau les règles de l'école. */
export async function suivreReglesEcole(groupId: string): Promise<ActionResult> {
  return withGroup(groupId, async (_ctx, group) => {
    await db.delete(schema.groupRules).where(eq(schema.groupRules.groupId, group.id));
    refresh();
    return { ok: true };
  });
}

export async function enregistrerReglesEcole(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const rule = readRule(formData);
  if (typeof rule === "string") return { ok: false, message: rule };
  await db
    .insert(schema.groupRules)
    .values({ schoolId: ctx.school.id, groupId: null, scope: "school", ...rule })
    .onConflictDoUpdate({
      target: schema.groupRules.schoolId,
      targetWhere: sql`${schema.groupRules.scope} = 'school'`,
      set: rule,
    });
  refresh();
  return { ok: true, message: "Règles enregistrées." };
}

// ---------- Demandes d'adhésion au club ----------

export async function repondreDemande(userId: string, answer: "accept" | "decline"): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  if (!LICHESS_ID.test(userId) || (answer !== "accept" && answer !== "decline")) {
    return { ok: false, message: "Demande introuvable." };
  }
  try {
    await answerTeamRequest(ctx.school.lichessTeamId, userId, answer, ctx.session.token);
  } catch (error) {
    return { ok: false, message: lichessMessage(error) };
  }
  refresh();
  return { ok: true };
}

// ---------- Objectif de la classe ----------

export async function enregistrerObjectif(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  const goal = Number(text(formData, "objectif"));
  if (!Number.isInteger(goal) || goal < 1 || goal > 500) return { ok: false, message: "Un nombre de 1 à 500." };
  await db.update(schema.schools).set({ weeklyGoal: goal }).where(eq(schema.schools.id, ctx.school.id));
  refresh();
  return { ok: true, message: "Objectif enregistré." };
}

// ---------- Équipe enseignante ----------
// Le maître qui a créé l'école (rôle teacher) donne l'accès à des collègues (co_teacher).
// Un collègue doit être chef du club sur Lichess : sans ça, son token ne lit ni le
// roster ni les demandes. Un compte n'est maître que d'une seule école.

const ONLY_TEACHER: ActionResult = { ok: false, message: "Seul le maître qui a créé l'école gère l'équipe." };

/** Pseudo saisi tel quel, ou lien de profil (lichess.org/@/Pseudo). */
function pseudoFrom(raw: string): string | null {
  const m = raw.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:lichess\.org\/@\/)?([A-Za-z0-9][A-Za-z0-9_-]{1,29})\/?$/);
  return m ? m[1].toLowerCase() : null;
}

export async function ajouterCollegue(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  if (ctx.role !== "teacher") return ONLY_TEACHER;
  const id = pseudoFrom(text(formData, "pseudo"));
  if (!id) return { ok: false, message: "Entrez un pseudo Lichess." };
  const [existing] = await db
    .select({ schoolId: schema.staff.schoolId })
    .from(schema.staff)
    .where(eq(schema.staff.lichessId, id))
    .limit(1);
  if (existing) {
    return {
      ok: false,
      message: existing.schoolId === ctx.school.id ? "Ce compte fait déjà partie de l'équipe." : "Ce compte est déjà maître d'une autre école.",
    };
  }
  let team;
  try {
    team = await getTeam(ctx.school.lichessTeamId);
  } catch (error) {
    return { ok: false, message: lichessMessage(error) };
  }
  if (!team?.leaders.includes(id)) {
    return { ok: false, message: "Ce compte doit d'abord être chef du club sur Lichess." };
  }
  await db.insert(schema.staff).values({ lichessId: id, schoolId: ctx.school.id, role: "co_teacher" }).onConflictDoNothing();
  refresh();
  return { ok: true, message: "Accès donné. Votre collègue entre par « Espace maître »." };
}

export async function retirerCollegue(lichessId: string): Promise<ActionResult> {
  const ctx = await staffForAction();
  if (!ctx) return DENIED;
  if (ctx.role !== "teacher") return ONLY_TEACHER;
  if (!LICHESS_ID.test(lichessId)) return { ok: false, message: "Compte introuvable." };
  await db
    .delete(schema.staff)
    .where(
      and(
        eq(schema.staff.schoolId, ctx.school.id),
        eq(schema.staff.lichessId, lichessId),
        eq(schema.staff.role, "co_teacher"),
      ),
    );
  refresh();
  return { ok: true };
}
