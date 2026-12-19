import type { Metadata } from "next";
import Link from "next/link";

import { listEvents } from "@/lib/events";
import { groupedIds, listGroups } from "@/lib/groups";
import { readClub, requireStaff } from "@/lib/staff";

import { Suspense } from "react";

import { creerGroupe, repondreDemande } from "./actions";
import { ActivityCard, ActivityFrame } from "./activity";
import { EntrerMaitre } from "./entrer-maitre";
import styles from "./maitre.module.css";
import { ActionButton, StatusForm } from "./ui";

export const metadata: Metadata = { title: "Tableau de bord" };

// Dépend de la session et de Lichess : rendu à la requête.
export const instant = false;

export default async function TableauDeBord() {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;

  const [groups, placed, club, events] = await Promise.all([
    listGroups(ctx.school.id),
    groupedIds(ctx.school.id),
    readClub(ctx, true),
    listEvents(ctx.school.id),
  ]);
  const upcoming = events.filter((e) => e.status === "planned" || e.status === "running");
  const withoutGroup = club.kind === "ok" ? club.members.filter((m) => !placed.has(m.id) && m.id !== ctx.session.id) : [];
  const requests = club.kind === "ok" ? club.requests : [];

  return (
    <>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Bonjour {ctx.session.username}</h1>
          <p className={styles.meta}>
            {ctx.school.name} · club Lichess{" "}
            <a href={`https://lichess.org/team/${ctx.school.lichessTeamId}`} target="_blank" rel="noreferrer">
              {ctx.school.lichessTeamId}
            </a>
          </p>
        </div>
      </header>

      <section aria-label="Chiffres" className={styles.stats}>
        <div className={styles.stat}>
          <span className={styles.statValue}>{placed.size}</span>
          <span className={styles.statLabel}>élèves dans un groupe</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{groups.length}</span>
          <span className={styles.statLabel}>{groups.length > 1 ? "groupes" : "groupe"}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{club.kind === "ok" ? withoutGroup.length : "–"}</span>
          <span className={styles.statLabel}>membres du club sans groupe</span>
        </div>
        <div className={requests.length > 0 ? `${styles.stat} ${styles.statHot}` : styles.stat}>
          <span className={styles.statValue}>{club.kind === "ok" ? requests.length : "–"}</span>
          <span className={styles.statLabel}>demandes en attente</span>
        </div>
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="groupes" className={`${styles.card} ${styles.wide}`}>
          <h2 id="groupes" className={styles.cardTitle}>
            Groupes
          </h2>
          {groups.length === 0 ? (
            <p className={styles.muted}>Aucun groupe pour l&apos;instant. Créez le premier ci-dessous.</p>
          ) : (
            <ul className={styles.groupList}>
              {groups.map((g) => (
                <li key={g.id}>
                  <Link href={`/maitre/groupes/${g.id}`} className={styles.groupLink}>
                    <span>
                      <span className={styles.groupName}>{g.name}</span>
                      <br />
                      <span className={styles.small}>
                        {g.members} {g.members > 1 ? "élèves" : "élève"}
                        {g.paused > 0 && ` · ${g.paused} en pause`}
                        {g.slotLabel && ` · ${g.slotLabel}`}
                      </span>
                    </span>
                    <span className={styles.small}>{g.ownRule ? "Règles du groupe" : "Règles de l'école"} ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <StatusForm action={creerGroupe}>
            <h3 className={styles.legend}>Nouveau groupe</h3>
            <div className={styles.row}>
              <label className={styles.field}>
                Nom
                <input className={styles.input} name="nom" required maxLength={60} placeholder="CM2 confirmés" />
              </label>
              <label className={styles.field}>
                Créneau (facultatif)
                <input className={styles.input} name="creneau" maxLength={60} placeholder="jeudi midi" />
              </label>
              <button type="submit" className={styles.primary}>
                Créer
              </button>
            </div>
          </StatusForm>
        </section>

        <div className={styles.narrow}>
          <Suspense fallback={<ActivityFrame />}>
            <ActivityCard
              schoolId={ctx.school.id}
              timeZone={ctx.school.timezone}
              goal={ctx.school.weeklyGoal}
              names={Object.fromEntries(club.kind === "ok" ? club.members.map((m) => [m.id, m.name]) : [])}
            />
          </Suspense>

          <section aria-labelledby="evenements" className={styles.card}>
            <h2 id="evenements" className={styles.cardTitle}>
              Événements
            </h2>
            {upcoming.length === 0 ? (
              <p className={styles.muted}>Aucun événement prévu.</p>
            ) : (
              <ul className={styles.groupList}>
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link href={`/maitre/evenements/${e.id}`} className={styles.groupLink}>
                      <span className={styles.groupName}>{e.name}</span>
                      <span className={styles.small}>{e.status === "running" ? "En cours" : "Prévu"} ›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className={styles.small}>
              <Link href="/maitre/evenements">Lancer une ronde ou un tournoi</Link>
            </p>
          </section>

          <section aria-labelledby="demandes" className={styles.card}>
            <h2 id="demandes" className={styles.cardTitle}>
              Demandes d&apos;adhésion
            </h2>
            {club.kind === "erreur" && (
              <p className={styles.error} role="alert">
                {club.message}
              </p>
            )}
            {club.kind === "ok" && requests.length === 0 && <p className={styles.muted}>Aucune demande.</p>}
            {requests.map((r) => (
              <div key={r.id} className={styles.request}>
                <span className={styles.requestName}>{r.name}</span>
                <ActionButton action={repondreDemande.bind(null, r.id, "accept")} label="Accepter" variant="primary" />
                <ActionButton
                  action={repondreDemande.bind(null, r.id, "decline")}
                  label="Refuser"
                  confirm={{ question: `Refuser ${r.name} ?`, yes: "Refuser" }}
                />
              </div>
            ))}
            {requests.length > 0 && (
              <p className={styles.small}>
                Vérifiez le pseudo avec votre liste. Le message joint à une demande n&apos;est jamais affiché.
              </p>
            )}
          </section>

          {withoutGroup.length > 0 && (
            <section aria-labelledby="sans-groupe" className={styles.card}>
              <h2 id="sans-groupe" className={styles.cardTitle}>
                Sans groupe
              </h2>
              <p className={styles.small}>Ces membres du club ne peuvent défier personne. Ajoutez-les depuis un groupe.</p>
              <ul className={styles.chips}>
                {withoutGroup.map((m) => (
                  <li key={m.id} className={styles.chip}>
                    {m.name}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
