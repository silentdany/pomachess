import { type NextRequest, NextResponse } from "next/server";

import { exchangeCode, getAccount, LichessError } from "@/lib/lichess";
import { newSessionCookie, OAUTH_COOKIE, readPendingOAuth } from "@/lib/session";

import { CLIENT_ID, redirectUri } from "../oauth";

function backHome(request: NextRequest, erreur?: string) {
  const url = new URL("/", request.nextUrl.origin);
  if (erreur) url.searchParams.set("erreur", erreur);
  const response = NextResponse.redirect(url);
  response.cookies.delete(OAUTH_COOKIE);
  return response;
}

// Retour de lichess.org : vérifie le state, échange le code, vérifie le token
// avec /api/account, puis ouvre la session.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const pending = await readPendingOAuth(request.cookies.get(OAUTH_COOKIE)?.value);

  if (params.get("error")) return backHome(request, "refus");
  const code = params.get("code");
  if (!pending || !code || params.get("state") !== pending.state) {
    return backHome(request, "connexion");
  }

  try {
    const { token, expiresIn } = await exchangeCode({
      code,
      verifier: pending.verifier,
      redirectUri: redirectUri(request),
      clientId: CLIENT_ID,
    });
    const account = await getAccount(token);
    if (account.disabled) return backHome(request, "compte");

    const cookie = await newSessionCookie(
      { token, id: account.id, username: account.username, space: pending.space },
      expiresIn,
    );
    // /maitre renvoie lui-même vers /classe si le compte n'est pas dans la table staff.
    const home = pending.space === "maitre" ? "/maitre" : "/classe";
    const response = NextResponse.redirect(new URL(home, request.nextUrl.origin));
    response.cookies.delete(OAUTH_COOKIE);
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  } catch (error) {
    // Seul le message (sans token) est journalisé.
    console.error("Connexion Lichess échouée :", error instanceof Error ? error.message : "inconnue");
    return backHome(request, error instanceof LichessError && error.rateLimited ? "occupe" : "connexion");
  }
}
