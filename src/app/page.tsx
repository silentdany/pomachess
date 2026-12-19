import { redirect } from "next/navigation";

import { getSession } from "@/lib/session";

import styles from "./page.module.css";

// Dépend de la session (redirection si connecté) : rendu à la requête, jamais mis en cache.
export const instant = false;

const ERREURS: Record<string, string> = {
  refus: "Tu n'as pas dit oui sur Lichess. Réessaie quand tu veux.",
  connexion: "La connexion n'a pas marché. Réessaie.",
  compte: "Ce compte Lichess est fermé.",
  occupe: "Lichess est occupé. Réessaie dans une minute.",
  expiree: "Reconnecte-toi.",
};

export default async function Accueil({ searchParams }: PageProps<"/">) {
  const session = await getSession();
  // /maitre renvoie lui-même vers /classe si le compte n'est pas maître.
  if (session) redirect(session.space === "maitre" ? "/maitre" : "/classe");

  const { erreur } = await searchParams;
  const message = typeof erreur === "string" ? ERREURS[erreur] : undefined;

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo} aria-hidden>
          ♞
        </div>
        <h1 className={styles.title}>Échecs en classe</h1>
        {message && (
          <p className={styles.error} role="alert">
            {message}
          </p>
        )}
        {/* Lien simple (pas de préchargement) : la route démarre l'OAuth. */}
        <a className={styles.primary} href="/auth/lichess">
          Entrer avec Lichess
        </a>
      </div>
      <a className={styles.staff} href="/auth/lichess?espace=maitre">
        Espace maître
      </a>
    </main>
  );
}
