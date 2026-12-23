import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EleveShell } from "@/app/eleve-shell";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { outcomeFor } from "@/lib/activity-logic";
import { getUserGames, type PastGame } from "@/lib/lichess";
import { findSchool } from "@/lib/school";
import { getSession } from "@/lib/session";

import styles from "./mes-parties.module.css";

export const metadata: Metadata = { title: "Mes parties" };

// L'historique se lit en direct sur Lichess, il n'est jamais stocké (règle 2).
export const instant = false;

const OUTCOME: Record<ReturnType<typeof outcomeFor>, string> = {
  gagnee: "Gagnée",
  perdue: "Perdue",
  nulle: "Nulle",
  annulee: "Annulée",
};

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
  // Sa propre progression seulement : aucune comparaison avec les autres (règle 5).
  const played = games?.filter((g) => outcomeFor(g, session.id) !== "annulee") ?? [];
  const wins = played.filter((g) => outcomeFor(g, session.id) === "gagnee").length;

  return (
    <EleveShell active="parties" me={{ id: session.id, name: session.username }} school={access?.school.name}>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.title}>Mes parties</h1>
          {played.length > 0 && (
            <div className={styles.summary}>
              <span className="pill pill-green">
                {played.length} {played.length > 1 ? "parties jouées" : "partie jouée"}
              </span>
              {wins > 0 && (
                <span className="pill pill-accent">
                  <Icon name="trophy" size={14} /> {wins} {wins > 1 ? "victoires" : "victoire"}
                </span>
              )}
            </div>
          )}
        </header>

        {games === null && (
          <p className="notice notice-accent">
            <Icon name="info" />
            <span>Lichess ne répond pas. Réessaie dans un moment.</span>
          </p>
        )}
        {games?.length === 0 && (
          <div className={styles.empty}>
            <Avatar id={session.id} name={session.username} size={110} />
            <p>Pas encore de partie. Va défier un copain !</p>
            <Link className="btn btn-accent btn-lg" href="/classe">
              <Icon name="users" /> Mes copains
            </Link>
          </div>
        )}

        {games && games.length > 0 && (
          <ul className={styles.list}>
            {games.map((g) => {
              const outcome = outcomeFor(g, session.id);
              const opponent = g.white.id === session.id ? g.black : g.white;
              const body = (
                <>
                  <Avatar id={opponent.id ?? opponent.name} name={opponent.name} size={52} />
                  <span className={styles.what}>
                    <strong className={styles.against}>contre {opponent.name}</strong>
                    <span className={`${styles.outcome} ${styles[outcome]}`}>
                      {outcome === "gagnee" && <Icon name="trophy" size={16} />}
                      {OUTCOME[outcome]}
                    </span>
                  </span>
                  <span className={styles.when}>
                    {date.format(g.createdAt)}
                    {g.minutes !== null && <span> · {g.minutes} min</span>}
                  </span>
                </>
              );
              return (
                <li key={g.id}>
                  {outcome === "annulee" ? (
                    <div className={`${styles.item} ${styles.itemMuted}`}>
                      {body}
                      <span className={styles.see} />
                    </div>
                  ) : (
                    <Link className={styles.item} href={`/mes-parties/${g.id}`}>
                      {body}
                      <span className={styles.see}>
                        <span className={styles.seeText}>Revoir</span>
                        <Icon name="chevron-right" />
                      </span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="small">Tes 20 dernières parties, lues sur Lichess.</p>
      </div>
    </EleveShell>
  );
}
