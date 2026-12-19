"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { revokeToken } from "@/lib/lichess";
import { getSession, SESSION_COOKIE } from "@/lib/session";

/** Déconnexion : révoque le token chez Lichess puis efface le cookie. */
export async function signOut() {
  const session = await getSession();
  if (session) {
    try {
      await revokeToken(session.token);
    } catch (error) {
      console.error("Révocation du token échouée :", error instanceof Error ? error.message : "inconnue");
    }
  }
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}
