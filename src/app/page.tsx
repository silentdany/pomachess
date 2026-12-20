import Link from "next/link";

import { LegalLinks } from "./aide/public-shell";
import { redirect } from "next/navigation";

import { Icon } from "@/components/icon";
import { LogoMark } from "@/components/logo";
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

// Position décorative : quelques pièces sur un coin d'échiquier.
const PIECES: Record<number, string> = { 2: "♚", 7: "♞", 9: "♟", 12: "♙", 17: "♘", 22: "♔", 13: "♝" };

export default async function Accueil({ searchParams }: PageProps<"/">) {
  const session = await getSession();
  // /maitre renvoie lui-même vers /classe si le compte n'est pas maître.
  if (session) redirect(session.space === "maitre" ? "/maitre" : "/classe");

  const { erreur } = await searchParams;
  const message = typeof erreur === "string" ? ERREURS[erreur] : undefined;

  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.board} aria-hidden>
          {Array.from({ length: 25 }, (_, i) => (
            <span key={i} className={(Math.floor(i / 5) + (i % 5)) % 2 === 0 ? styles.light : styles.dark}>
              {PIECES[i]}
            </span>
          ))}
        </div>

        <div className={styles.text}>
          <LogoMark size={64} className={styles.mark} />
          <h1 className={styles.title}>
            <b>Poma</b>Chess
          </h1>
          <p className={styles.tagline}>Joue aux échecs avec les copains de ton école.</p>

          {message && (
            <p className="notice notice-accent" role="alert">
              <Icon name="info" />
              <span>{message}</span>
            </p>
          )}

          {/* Lien simple (pas de préchargement) : la route démarre l'OAuth. */}
          <a className={`btn btn-primary btn-lg btn-block ${styles.enter}`} href="/auth/lichess">
            Entrer avec Lichess
            <Icon name="chevron-right" />
          </a>
          <p className="small">Avec le compte Lichess donné par ton maître.</p>
        </div>
      </section>

      <nav className={styles.links} aria-label="Autres entrées">
        <a className={`btn btn-ghost ${styles.staff}`} href="/auth/lichess?espace=maitre">
          <Icon name="school" />
          Espace maître
        </a>
        <Link className={`btn btn-ghost ${styles.staff}`} href="/aide">
          <Icon name="help" />
          Mode d&apos;emploi
        </Link>
      </nav>
      <LegalLinks className={styles.legal} />
    </main>
  );
}
