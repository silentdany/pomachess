import Link from "next/link";

import { LegalLinks } from "./aide/public-shell";
import { redirect } from "next/navigation";

import { Icon } from "@/components/icon";
import { LogoMark } from "@/components/logo";
import { Face } from "@/components/piece";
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

// Décor : une rangée d'échiquier avec les copains. Des noms choisis pour la variété des pièces.
const COPAINS = ["tour", "cavalier", "fou", "dame", "roimalo", "foufou", "cavaliere", "tourelle"];

export default async function Accueil({ searchParams }: PageProps<"/">) {
  const session = await getSession();
  // /maitre renvoie lui-même vers /classe si le compte n'est pas maître.
  if (session) redirect(session.space === "maitre" ? "/maitre" : "/classe");

  const { erreur } = await searchParams;
  const message = typeof erreur === "string" ? ERREURS[erreur] : undefined;

  return (
    <main className={`feutre ${styles.page}`}>
      <div className={styles.inner}>
        <section className={styles.hero}>
          <LogoMark size={64} className={styles.mark} />
          <h1 className={styles.title}>PomaChess</h1>
          <p className={styles.tagline}>Joue aux échecs avec les copains de ton école.</p>

          {message && (
            <p className="notice notice-accent" role="alert">
              <Icon name="info" />
              <span>{message}</span>
            </p>
          )}

          {/* Lien simple (pas de préchargement) : la route démarre l'OAuth. */}
          <a className={`btn btn-accent ${styles.enter}`} href="/auth/lichess">
            Entrer avec Lichess
          </a>
          <p className={styles.hint}>Avec le compte Lichess donné par ton maître.</p>
        </section>

        <nav className={styles.links} aria-label="Autres entrées">
          <a className="btn btn-outline" href="/auth/lichess?espace=maitre">
            <Icon name="school" />
            Espace maître
          </a>
          <Link className="btn btn-ghost" href="/aide">
            <Icon name="help" />
            Mode d&apos;emploi
          </Link>
        </nav>
      </div>

      <div className={styles.rank} aria-hidden>
        {COPAINS.map((id, i) => (
          <span key={id}>
            <Face id={id} mood={i % 3 === 1 ? "happy" : "open"} />
          </span>
        ))}
      </div>
      <LegalLinks className={styles.legal} />
    </main>
  );
}
