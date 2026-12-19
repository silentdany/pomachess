import type { Metadata } from "next";
import Link from "next/link";

import { LICHESS_URL } from "@/lib/lichess";

export const metadata: Metadata = { title: "Partie" };

// Dépend de la partie demandée (et bientôt de la session) : rendu à la requête.
export const instant = false;

// Provisoire : le plateau (chessground + Board API) arrive à l'étape 4.
// En attendant, un lien vers la partie sur lichess.org permet de tester les défis.
export default async function Partie({ params }: PageProps<"/partie/[id]">) {
  const { id } = await params;
  const safeId = /^[A-Za-z0-9]{8}$/.test(id) ? id : null;
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div style={{ display: "grid", gap: 16 }}>
        <h1 style={{ color: "var(--green)" }}>La partie commence !</h1>
        <p style={{ color: "var(--text-2)" }}>Le plateau arrive bientôt.</p>
        {safeId && (
          <p>
            <a href={`${LICHESS_URL}/${safeId}`} target="_blank" rel="noreferrer">
              Test : ouvrir la partie sur Lichess
            </a>
          </p>
        )}
        <p>
          <Link href="/classe">Retour à ma classe</Link>
        </p>
      </div>
    </main>
  );
}
