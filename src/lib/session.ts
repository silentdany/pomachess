import "server-only";

import { cookies } from "next/headers";

import { seal, unseal } from "./crypto";
import type { Space } from "./lichess";

// Le token Lichess vit uniquement ici : dans un cookie httpOnly chiffré (règle 3).

export const SESSION_COOKIE = "session";
export const OAUTH_COOKIE = "oauth";

const SESSION_MAX_AGE = 30 * 24 * 3600; // 30 jours, même si le token Lichess dure un an.
const OAUTH_MAX_AGE = 10 * 60;

export type Session = {
  token: string;
  /** Id Lichess (pseudo en minuscules). */
  id: string;
  username: string;
  /** Espace choisi à la connexion, qui fixe les scopes demandés. Ce n'est pas un droit. */
  space: Space;
  /** Date d'expiration, en millisecondes. */
  exp: number;
};

export type PendingOAuth = { state: string; verifier: string; space: Space; exp: number };

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // lax : le cookie suit la redirection de retour depuis lichess.org.
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

function isSession(v: unknown): v is Session {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.token === "string" &&
    typeof s.id === "string" &&
    typeof s.username === "string" &&
    (s.space === "eleve" || s.space === "maitre") &&
    typeof s.exp === "number"
  );
}

function isPending(v: unknown): v is PendingOAuth {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.state === "string" &&
    typeof p.verifier === "string" &&
    (p.space === "eleve" || p.space === "maitre") &&
    typeof p.exp === "number"
  );
}

export async function newSessionCookie(session: Omit<Session, "exp">, tokenExpiresIn: number) {
  const maxAge = tokenExpiresIn > 0 ? Math.min(tokenExpiresIn, SESSION_MAX_AGE) : SESSION_MAX_AGE;
  const value = await seal({ ...session, exp: Date.now() + maxAge * 1000 }, SESSION_COOKIE);
  return { name: SESSION_COOKIE, value, options: cookieOptions(maxAge) };
}

export async function newOAuthCookie(pending: Omit<PendingOAuth, "exp">) {
  const value = await seal({ ...pending, exp: Date.now() + OAUTH_MAX_AGE * 1000 }, OAUTH_COOKIE);
  return { name: OAUTH_COOKIE, value, options: cookieOptions(OAUTH_MAX_AGE) };
}

export async function readPendingOAuth(value: string | undefined): Promise<PendingOAuth | null> {
  const pending = await unseal(value, OAUTH_COOKIE);
  return isPending(pending) && pending.exp > Date.now() ? pending : null;
}

/** Session courante, ou null. Lecture seule : utilisable dans un Server Component. */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const session = await unseal(store.get(SESSION_COOKIE)?.value, SESSION_COOKIE);
  return isSession(session) && session.exp > Date.now() ? session : null;
}
