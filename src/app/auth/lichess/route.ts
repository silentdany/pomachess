import { type NextRequest, NextResponse } from "next/server";

import { randomToken, sha256Base64Url } from "@/lib/crypto";
import { authorizeUrl, SCOPES, type Space } from "@/lib/lichess";
import { newOAuthCookie } from "@/lib/session";

import { CLIENT_ID, redirectUri } from "../oauth";

// Début de la connexion : PKCE (S256) + state, gardés dans un cookie chiffré de 10 minutes.
export async function GET(request: NextRequest) {
  const space: Space = request.nextUrl.searchParams.get("espace") === "maitre" ? "maitre" : "eleve";
  const verifier = randomToken(48);
  const state = randomToken(24);

  const cookie = await newOAuthCookie({ state, verifier, space });
  const response = NextResponse.redirect(
    authorizeUrl({
      clientId: CLIENT_ID,
      redirectUri: redirectUri(request),
      challenge: await sha256Base64Url(verifier),
      state,
      scopes: SCOPES[space],
    }),
  );
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
