import type { NextRequest } from "next/server";

/**
 * Protection CSRF des routes POST : la requête doit venir de notre propre origine.
 * (Les Server Actions ont déjà cette vérification intégrée.)
 */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === request.nextUrl.origin;
}
