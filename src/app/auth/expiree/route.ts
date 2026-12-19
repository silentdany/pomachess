import { type NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/session";

// Token refusé par Lichess (révoqué ou expiré) : on efface la session.
// Une page ne peut pas supprimer de cookie, elle redirige ici.
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/?erreur=expiree", request.nextUrl.origin));
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
