import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { outcomeFor } from "@/lib/activity-logic";
import { getUserGames, type PastGame } from "@/lib/lichess";
import { findSchool } from "@/lib/school";
import { getSession } from "@/lib/session";

import styles from "./mes-parties.module.css";

export const metadata: Metadata = { title: "Mes parties" };

// L'historique se lit en direct sur Lichess, il n'est jamais stocké (règle 2).
export const instant = false;

const OUTCOME = {
  gagnee: { icon: "🏆", label: "Gagnée" },
  perdue: { icon: "🌱", label: "Perdue" },
  nulle: { icon: "🤝", label: "Nulle" },
  annulee: { icon: "↩", label: "Annulée" },
} as const;

export default async function MesParties() {
  const session = await getSession();
  if (!session) redirect("/");

  const [games, access] = await Promise.all([
    getUserGames(session.id, { max: 20 }).catch((): PastGame[] | null => null),
    findSchool(session),
  ]);
  const date = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone: access?.school.timezone ?? "Europe/Paris",
  });

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Mes parties</h1>
        <Link className={styles.back} href="/classe">
          ← Ma classe
        </Link>
      </header>

      {games === null && <p className={styles.note}>Lichess ne répond pas. Réessaie dans un moment.</p>}
      {games?.length === 0 && <p className={styles.note}>Pas encore de partie. Va défier un copain !</p>}

      {games && games.length > 0 && (
        <ul className={styles.list}>
          {games.map((g) => {
            const outcome = outcomeFor(g, session.id);
            const opponent = g.white.id === session.id ? g.black : g.white;
            const body = (
              <>
                <span className={styles.icon} aria-hidden>
                  {OUTCOME[outcome].icon}
                </span>
                <span className={styles.what}>
                  <strong>{OUTCOME[outcome].label}</strong> contre {opponent.name}
                  <span className={styles.when}>
                    {date.format(g.createdAt)}
                    {g.minutes !== null && ` · ${g.minutes} min`}
                  </span>
                </span>
              </>
            );
            return (
              <li key={g.id}>
                {outcome === "annulee" ? (
                  <div className={styles.item}>{body}</div>
                ) : (
                  <Link className={`${styles.item} ${styles.link}`} href={`/mes-parties/${g.id}`}>
                    {body}
                    <span className={styles.see}>Revoir ›</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
