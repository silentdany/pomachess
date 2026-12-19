import type { NextRequest } from "next/server";

/** Lichess accepte un client non enregistré : n'importe quel identifiant stable. */
export const CLIENT_ID = "pomachess";

/** Doit être identique à l'autorisation et à l'échange du code. */
export function redirectUri(request: NextRequest): string {
  return new URL("/auth/callback", request.nextUrl.origin).toString();
}
