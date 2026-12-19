import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";

import { db, schema } from "@/db";
import { ROUND_INTERVALS, schoolDateParts } from "@/lib/event-logic";
import { listEvents } from "@/lib/events";
import { CLOCKS } from "@/lib/rules";
import { readClub, requireStaff } from "@/lib/staff";

import { EntrerMaitre } from "../entrer-maitre";
import styles from "../maitre.module.css";
import { StatusForm } from "../ui";
import { creerRonde, creerSuisse } from "./actions";
import { STATUS_LABEL } from "./labels";

export const metadata: Metadata = { title: "Événements" };

// Dépend de la session, de la base et de Lichess : rendu à la requête.
export const instant = false;

export default async function Evenements() {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;

  const [events, rows, club] = await Promise.all([
    listEvents(ctx.school.id),
    db
      .select({
        groupId: schema.groups.id,
        groupName: schema.groups.name,
        id: schema.members.lichessId,
        paused: schema.members.paused,
      })
      .from(schema.groups)
      .leftJoin(schema.members, eq(schema.members.groupId, schema.groups.id))
      .where(eq(schema.groups.schoolId, ctx.school.id))
      .orderBy(asc(schema.groups.name), asc(schema.members.lichessId)),
    readClub(ctx, false),
  ]);
  const names = new Map(club.kind === "ok" ? club.members.map((m) => [m.id, m.name]) : []);

  // Groupes, et chaque élève (hors pause) une seule fois, dans son premier groupe.
  const groups = new Map<string, { name: string; students: string[] }>();
  const seen = new Set<string>();
  for (const r of rows) {
    const g = groups.get(r.groupId) ?? { name: r.groupName, students: [] };
    groups.set(r.groupId, g);
    if (r.id && !r.paused && !seen.has(r.id)) {
      seen.add(r.id);
      g.students.push(r.id);
    }
  }
  const roundRunning = events.some((e) => e.kind === "round" && e.status === "running");
  const soon = defaultStart(ctx.school.timezone);
  const dateFormat = new Intl.DateTimeFormat("fr-FR", {
    timeZone: ctx.school.timezone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Événements</h1>
          <p className={styles.meta}>Rondes entre élèves et tournois suisses sur Lichess.</p>
        </div>
      </header>

      <div className={styles.columns}>
        <section aria-labelledby="liste" className={`${styles.card} ${styles.wide}`}>
          <h2 id="liste" className={styles.cardTitle}>
            Tous les événements
          </h2>
          {events.length === 0 ? (
            <p className={styles.muted}>Aucun événement pour l&apos;instant.</p>
          ) : (
            <ul className={styles.groupList}>
              {events.map((e) => (
                <li key={e.id}>
                  <Link href={`/maitre/evenements/${e.id}`} className={styles.groupLink}>
                    <span>
                      <span className={styles.groupName}>{e.name}</span>
                      <br />
                      <span className={styles.small}>
                        {e.kind === "round" ? "Ronde" : "Tournoi suisse"} · {e.clockMinutes} min ·{" "}
                        {dateFormat.format(e.startsAt ?? e.createdAt)}
                      </span>
                    </span>
                    <span className={e.status === "running" ? `${styles.pill} ${styles.pillActive}` : styles.pill}>
                      {STATUS_LABEL[e.status]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className={styles.narrow}>
          <section aria-labelledby="ronde" className={styles.card}>
            <h2 id="ronde" className={styles.cardTitle}>
              Nouvelle ronde
            </h2>
            <p className={styles.small}>
              L&apos;appli tire les paires au hasard. Chaque élève voit son adversaire sur « Ma classe » ; les Blancs
              lancent le défi. Les élèves doivent avoir l&apos;appli ouverte. Décochez les absents.
            </p>
            {roundRunning ? (
              <p className={styles.muted}>Une ronde est en cours. Terminez-la avant d&apos;en lancer une autre.</p>
            ) : (
              <StatusForm action={creerRonde}>
                <label className={styles.field}>
                  Nom (facultatif)
                  <input className={styles.input} name="nom" maxLength={60} placeholder="Ronde du club" />
                </label>
                <ClockField />
                {[...groups].map(([id, g]) =>
                  g.students.length === 0 ? null : (
                    <fieldset key={id} className={styles.fieldset}>
                      <legend className={styles.legend}>{g.name}</legend>
                      <div className={styles.checkGrid}>
                        {g.students.map((s) => (
                          <label key={s} className={styles.check}>
                            <input type="checkbox" name="joueurs" value={s} defaultChecked />
                            {names.get(s) ?? s}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ),
                )}
                <button type="submit" className={styles.primary}>
                  Apparier et lancer
                </button>
              </StatusForm>
            )}
          </section>

          <section aria-labelledby="suisse" className={styles.card}>
            <h2 id="suisse" className={styles.cardTitle}>
              Nouveau tournoi suisse
            </h2>
            <p className={styles.small}>
              Créé sur Lichess dans le club, sans chat et non classé. Seuls les élèves des groupes choisis peuvent
              s&apos;inscrire, depuis « Ma classe ».
            </p>
            <StatusForm action={creerSuisse}>
              <label className={styles.field}>
                Nom
                <input className={styles.input} name="nom" required minLength={2} maxLength={30} placeholder="Tournoi de Noël" />
              </label>
              <fieldset className={styles.fieldset}>
                <legend className={styles.legend}>Groupes</legend>
                <div className={styles.checkGrid}>
                  {[...groups].map(([id, g]) => (
                    <label key={id} className={styles.check}>
                      <input type="checkbox" name="groupes" value={id} />
                      {g.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <ClockField />
              <div className={styles.row}>
                <label className={styles.field}>
                  Rondes
                  <input className={styles.input} name="rondes" type="number" min={3} max={15} defaultValue={4} required />
                </label>
                <label className={styles.field}>
                  Pause entre les rondes
                  <select className={styles.input} name="pause" defaultValue={120}>
                    {ROUND_INTERVALS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={styles.row}>
                <label className={styles.field}>
                  Jour
                  <input className={styles.input} name="date" type="date" defaultValue={soon.date} required />
                </label>
                <label className={styles.field}>
                  Heure de début
                  <input className={styles.input} name="heure" type="time" defaultValue={soon.time} required />
                </label>
              </div>
              <button type="submit" className={styles.primary}>
                Créer le tournoi
              </button>
            </StatusForm>
          </section>
        </div>
      </div>
    </>
  );
}

/** Début proposé pour un tournoi : dans un quart d'heure, à l'heure de l'école. Page rendue à la requête. */
function defaultStart(timeZone: string) {
  return schoolDateParts(new Date(Date.now() + 15 * 60_000), timeZone);
}

function ClockField() {
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>Cadence</legend>
      <div className={styles.checkGrid}>
        {CLOCKS.map((c) => (
          <label key={c} className={styles.check}>
            <input type="radio" name="cadence" value={c} defaultChecked={c === 10} required />
            {c} min
          </label>
        ))}
      </div>
    </fieldset>
  );
}
