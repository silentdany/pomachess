import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/auth/actions";
import { Avatar } from "@/components/avatar";
import { Icon, type IconName } from "@/components/icon";
import { LogoMark } from "@/components/logo";

import { AideButton, Bienvenue } from "./bienvenue";
import styles from "./eleve-shell.module.css";

type Tab = "classe" | "parties";

const TABS: { id: Tab; href: string; label: string; icon: IconName }[] = [
  { id: "classe", href: "/classe", label: "Ma classe", icon: "users" },
  { id: "parties", href: "/mes-parties", label: "Mes parties", icon: "history" },
];

/**
 * Cadre des écrans élève : en-tête, et sur téléphone une barre d'onglets en bas,
 * facile à atteindre du pouce. Le plateau de partie n'utilise pas ce cadre.
 */
export function EleveShell({
  active,
  me,
  school,
  children,
}: {
  active: Tab;
  me: { id: string; name: string };
  school?: string;
  children: ReactNode;
}) {
  return (
    <div className={`feutre ${styles.shell}`}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/classe" className={styles.brand}>
            <LogoMark size={40} className={styles.logo} />
            <span className={styles.brandText}>
              <span className={styles.brandName}>
                <b>Poma</b>Chess
              </span>
              {school && <span className={styles.brandSchool}>{school}</span>}
            </span>
          </Link>

          <nav aria-label="Menu" className={styles.topNav}>
            {TABS.map((t) => (
              <Link
                key={t.id}
                href={t.href}
                className={t.id === active ? `${styles.topLink} ${styles.current}` : styles.topLink}
                aria-current={t.id === active ? "page" : undefined}
              >
                <Icon name={t.icon} />
                {t.label}
              </Link>
            ))}
          </nav>

          <div className={styles.me}>
            <AideButton />
            <Avatar id={me.id} name={me.name} size={40} />
            <span className={styles.meName}>{me.name}</span>
            <form action={signOut}>
              <button className="btn btn-ghost btn-icon" type="submit" aria-label="Sortir" title="Sortir">
                <Icon name="logout" />
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className={styles.main}>{children}</main>

      <nav aria-label="Menu" className={styles.tabBar}>
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            className={t.id === active ? `${styles.tab} ${styles.current}` : styles.tab}
            aria-current={t.id === active ? "page" : undefined}
          >
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
          </Link>
        ))}
      </nav>

      <Bienvenue />
    </div>
  );
}
