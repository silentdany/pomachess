import { type NextRequest, NextResponse } from "next/server";

// Contrôle rapide avant tout rendu : sans cookie de session, les pages privées
// renvoient un vrai 307 vers l'accueil. La page revérifie ensuite la session
// (déchiffrement et expiration) : ce contrôle-ci n'est qu'optimiste.
// Le nom du cookie est recopié de src/lib/session.ts (le proxy ne partage pas de modules).
const SESSION_COOKIE = "session";

export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/classe/:path*", "/partie/:path*", "/mes-parties/:path*", "/maitre/:path*"],
};
