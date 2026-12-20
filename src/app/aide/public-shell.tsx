import Link from "next/link";
import type { ReactNode } from "react";

import { LogoMark } from "@/components/logo";
import { SOURCE_URL } from "@/lib/site";

import styles from "./aide.module.css";

/** Cadre des pages publiques (mode d'emploi, mentions légales, confidentialité). */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand}>
          <LogoMark size={36} />
          <span>
            <b>Poma</b>Chess
          </span>
        </Link>
        <a className="btn btn-primary btn-sm" href="/auth/lichess">
          Entrer avec Lichess
        </a>
      </header>
      <main className={styles.main}>{children}</main>
      <LegalLinks className={styles.footer} />
    </div>
  );
}

/** Liens légaux, en pied de page. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <footer className={className}>
      <Link href="/aide">Mode d&apos;emploi</Link>
      <Link href="/mentions-legales">Mentions légales</Link>
      <Link href="/confidentialite">Confidentialité</Link>
      <a href={SOURCE_URL} target="_blank" rel="noreferrer">
        Code source
      </a>
    </footer>
  );
}
