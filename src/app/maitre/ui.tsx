"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, startTransition, useActionState, useState, useTransition } from "react";

import { Icon, type IconName } from "@/components/icon";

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
          <Icon name={state.ok ? "check" : "alert"} size={18} />
          {state.message}
        </p>
      )}
    </form>
  );
}

const VARIANTS = {
  primary: "btn btn-primary btn-sm",
  secondary: "btn btn-outline btn-sm",
  danger: "btn btn-danger-soft btn-sm",
} as const;

/** Bouton qui appelle une server action, avec confirmation facultative. */
export function ActionButton({
  action,
  label,
  variant = "secondary",
  icon,
  confirm,
  blocked,
}: {
  action: () => Promise<ActionResult>;
  label: string;
  variant?: keyof typeof VARIANTS;
  icon?: IconName;
  confirm?: { question: string; yes: string };
  /** Pourquoi ce n'est pas possible maintenant : bouton éteint, raison écrite à côté. */
  blocked?: string;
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
        <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={run}>
          {confirm.yes}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setAsking(false)}>
          Annuler
        </button>
      </span>
    );
  }
  return (
    <span className={styles.actionCell}>
      <button
        type="button"
        className={VARIANTS[variant]}
        disabled={pending || blocked !== undefined}
        onClick={() => (confirm ? setAsking(true) : run())}
      >
        {pending ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> : icon && <Icon name={icon} size={18} />}
        {label}
      </button>
      {blocked && <span className={styles.small}>{blocked}</span>}
      {error && (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

const LINKS: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { href: "/maitre", label: "Tableau de bord", icon: "dashboard", match: (p) => p === "/maitre" || p.startsWith("/maitre/groupes") },
  { href: "/maitre/evenements", label: "Événements", icon: "calendar", match: (p) => p.startsWith("/maitre/evenements") },
  { href: "/maitre/reglages", label: "Réglages de l'école", icon: "sliders", match: (p) => p.startsWith("/maitre/reglages") },
  { href: "/classe", label: "Côté élève", icon: "users", match: () => false },
  { href: "/aide", label: "Mode d'emploi", icon: "help", match: () => false },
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
              <Icon name={l.icon} />
              <span>{l.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
