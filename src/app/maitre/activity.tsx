import Link from "next/link";
import type { ReactNode } from "react";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { schoolActivity } from "@/lib/activity";
import { classGames, driftingAway, sinceText, studentActivity, weekStart } from "@/lib/activity-logic";

import styles from "./maitre.module.css";

// Activité lue sur Lichess (en cache quelques minutes). Composants asynchrones à
// placer dans un <Suspense> : la page s'affiche sans attendre Lichess.

/** Tableau de bord : objectif de la semaine et élèves qui décrochent. */
export async function ActivityCard({
  schoolId,
  timeZone,
  goal,
  names,
}: {
  schoolId: string;
  timeZone: string;
  goal: number;
  names: Record<string, string>;
}) {
  const { now, students, games, ok } = await schoolActivity(schoolId);
  const done = classGames(games, new Set(students), weekStart(new Date(now), timeZone).getTime());
  const drifting = driftingAway(studentActivity(games, students, now), now);
  return (
    <ActivityFrame>
      {!ok && (
        <p className={styles.error} role="alert">
          <Icon name="alert" size={18} />
          Lichess n&apos;a pas tout donné : chiffres incomplets.
        </p>
      )}
      <p className={styles.goalLine}>
        <strong className={styles.goalNumber}>
          {done} / {goal}
        </strong>
        <span>
          {done > 1 ? "parties" : "partie"} entre élèves cette semaine, pour un objectif de {goal}.
        </span>
      </p>
      <div
        className={styles.bar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={done}
        aria-label="Objectif de la semaine"
      >
        <span style={{ width: `${Math.min(100, (done / goal) * 100)}%` }} />
      </div>
      <Link href="/maitre/reglages" className={styles.moreLink}>
        Changer l&apos;objectif <Icon name="chevron-right" size={16} />
      </Link>
      <h3 className={styles.legend}>À surveiller</h3>
      {drifting.length === 0 ? (
        <p className={styles.muted}>
          <Icon name="check" size={16} /> Tout le monde a joué ces deux dernières semaines.
        </p>
      ) : (
        <>
          <p className={styles.small}>Pas de partie depuis 14 jours :</p>
          <ul className={styles.chips}>
            {drifting.map((id) => (
              <li key={id} className={`${styles.chip} ${styles.chipWarn}`}>
                <Avatar id={id} name={names[id] ?? id} size={24} />
                {names[id] ?? id}
              </li>
            ))}
          </ul>
        </>
      )}
    </ActivityFrame>
  );
}

export function ActivityFrame({ children }: { children?: ReactNode }) {
  return (
    <section aria-labelledby="activite" className={styles.card}>
      <div className={styles.cardHead}>
        <h2 id="activite" className={styles.cardTitle}>
          Activité
        </h2>
        <p className={styles.cardNote}>Parties lues sur Lichess, jamais gardées.</p>
      </div>
      {children ?? (
        <p className={styles.muted}>
          <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Lecture des parties sur
          Lichess…
        </p>
      )}
    </section>
  );
}

/** Une cellule du tableau d'un groupe : parties sur 7 jours, ou date de la dernière partie. */
export async function ActivityCell({ schoolId, id, what }: { schoolId: string; id: string; what: "7j" | "derniere" }) {
  const { now, students, games } = await schoolActivity(schoolId);
  const a = studentActivity(games, students, now).get(id);
  if (!a) return <>–</>;
  return <>{what === "7j" ? a.games7d : sinceText(a.lastAt, now)}</>;
}
