"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, startTransition, useActionState, useState, useTransition } from "react";

import type { ActionResult } from "./actions";
import styles from "./maitre.module.css";

/**
 * Formulaire branché sur une server action, avec message de retour. Les champs
 * gardent leur valeur en cas d'erreur (pas de remise à zéro automatique).
 */
export function StatusForm({
  action,
  children,
  className,
}: {
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <fieldset className={styles.bare} disabled={pending}>
        {children}
      </fieldset>
      {state && state.message && (
        <p className={state.ok ? styles.ok : styles.error} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}
    </form>
  );
}

/** Bouton qui appelle une server action, avec confirmation facultative. */
export function ActionButton({
  action,
  label,
  variant = "secondary",
  confirm,
}: {
  action: () => Promise<ActionResult>;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  confirm?: { question: string; yes: string };
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () =>
    start(async () => {
      setError(null);
      const r = await action();
      setAsking(false);
      if (!r.ok) setError(r.message);
    });

  if (asking && confirm) {
    return (
      <span className={styles.confirm} role="group" aria-label={confirm.question}>
        <span>{confirm.question}</span>
        <button type="button" className={styles.danger} disabled={pending} onClick={run}>
          {confirm.yes}
        </button>
        <button type="button" className={styles.secondary} disabled={pending} onClick={() => setAsking(false)}>
          Annuler
        </button>
      </span>
    );
  }
  return (
    <span className={styles.actionCell}>
      <button
        type="button"
        className={styles[variant]}
        disabled={pending}
        onClick={() => (confirm ? setAsking(true) : run())}
      >
        {label}
      </button>
      {error && (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

const LINKS = [
  { href: "/maitre", label: "Tableau de bord", match: (p: string) => p === "/maitre" || p.startsWith("/maitre/groupes") },
  { href: "/maitre/evenements", label: "Événements", match: (p: string) => p.startsWith("/maitre/evenements") },
  { href: "/maitre/reglages", label: "Réglages de l'école", match: (p: string) => p.startsWith("/maitre/reglages") },
  { href: "/classe", label: "Côté élève", match: () => false },
];

export function MaitreNav() {
  const pathname = usePathname();
  return (
    <ul className={styles.navList}>
      {LINKS.map((l) => {
        const current = l.match(pathname);
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              className={current ? `${styles.navLink} ${styles.navCurrent}` : styles.navLink}
              aria-current={current ? "page" : undefined}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
