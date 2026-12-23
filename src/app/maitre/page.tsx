import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Avatar } from "@/components/avatar";
import { Icon, type IconName } from "@/components/icon";
import { listEvents } from "@/lib/events";
import { groupedIds, groupStudents, listGroups } from "@/lib/groups";
import { isClassTeam } from "@/lib/lichess-class";
import { readClub, requireStaff } from "@/lib/staff";

import { creerGroupe, repondreDemande } from "./actions";
import { ActivityCard, ActivityFrame, GroupPawns, Pawns } from "./activity";
import { EntrerMaitre } from "./entrer-maitre";
import styles from "./maitre.module.css";
import { MiseEnRoute } from "./mise-en-route";
import { ActionButton, StatusForm } from "./ui";

export const metadata: Metadata = { title: "Tableau de bord" };

// Dépend de la session et de Lichess : rendu à la requête.
export const instant = false;

function Stat({ icon, value, label }: { icon: IconName; value: number | string; label: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statIcon}>
        <Icon name={icon} size={18} />
      </span>
      <span className={styles.statValue}>{value}</span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  );
}

export default async function TableauDeBord() {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;

  const [groups, placed, club, events, byGroup] = await Promise.all([
    listGroups(ctx.school.id),
    groupedIds(ctx.school.id),
    readClub(ctx, true),
    listEvents(ctx.school.id),
    groupStudents(ctx.school.id),
  ]);
  const upcoming = events.filter((e) => e.status === "planned" || e.status === "running");
  const withoutGroup = club.kind === "ok" ? club.members.filter((m) => !placed.has(m.id) && m.id !== ctx.session.id) : [];
  const requests = club.kind === "ok" ? club.requests : [];
  const isClass = isClassTeam(ctx.school.lichessTeamId);

  return (
    <>
      <header className={styles.header}>
        <div>
          <p className="eyebrow">{ctx.school.name}</p>
          <h1 className={styles.title}>Bonjour {ctx.session.username}</h1>
          <p className={styles.meta}>
            {isClass ? "Classe Lichess" : "Club Lichess"}{" "}
            <a href={`https://lichess.org/team/${ctx.school.lichessTeamId}`} target="_blank" rel="noreferrer">
              {ctx.school.lichessTeamId}
              <Icon name="external" size={14} />
            </a>
          </p>
        </div>
        <Link href="/maitre/evenements" className="btn btn-accent">
          <Icon name="trophy" /> Lancer une ronde
        </Link>
      </header>

      <MiseEnRoute
        teamId={ctx.school.lichessTeamId}
        // Club illisible (Lichess en panne) : on ne prétend pas que rien n'est fait.
        hasMembers={club.kind !== "ok" || club.members.some((m) => m.id !== ctx.session.id)}
        hasGroups={groups.length > 0}
        hasPlaced={placed.size > 0}
      />

      {/* Ce qui attend une action d'abord. */}
      {(club.kind === "erreur" || requests.length > 0) && (
        <section aria-labelledby="demandes" className={styles.card}>
          <div className={styles.cardHead}>
            <h2 id="demandes" className={styles.cardTitle}>
              {club.kind === "erreur" ? "Équipe Lichess" : "Demandes d'adhésion"}
            </h2>
            {requests.length > 0 && (
              <p className={styles.cardNote}>Ils veulent rejoindre le club. Vérifiez le pseudo avec votre liste.</p>
            )}
          </div>
          {club.kind === "erreur" && (
            <p className={styles.error} role="alert">
              <Icon name="alert" size={18} />
              {club.message}
            </p>
          )}
          {requests.length > 0 && (
            <div className="rows">
              {requests.map((r) => (
                <div key={r.id} className={styles.request}>
                  <Avatar id={r.id} name={r.name} size={36} />
                  <span className={styles.requestName}>{r.name}</span>
                  <ActionButton
                    action={repondreDemande.bind(null, r.id, "accept")}
                    label="Accepter"
                    variant="primary"
                    icon="check"
                  />
                  <ActionButton
                    action={repondreDemande.bind(null, r.id, "decline")}
                    label="Refuser"
                    confirm={{ question: `Refuser ${r.name} ?`, yes: "Refuser" }}
                  />
                </div>
              ))}
            </div>
          )}
          {requests.length > 0 && (
            <p className={styles.small}>Le message joint à une demande n&apos;est jamais affiché.</p>
          )}
        </section>
      )}

      {withoutGroup.length > 0 && (
        <section aria-labelledby="sans-groupe" className={styles.card}>
          <div className={styles.cardHead}>
            <h2 id="sans-groupe" className={styles.cardTitle}>
              Sans groupe
            </h2>
            <p className={styles.cardNote}>Ils ne peuvent défier personne. Ajoutez-les depuis un groupe.</p>
          </div>
          <ul className={styles.chips}>
            {withoutGroup.map((m) => (
              <li key={m.id} className={styles.chip}>
                <Avatar id={m.id} name={m.name} size={24} />
                {m.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.columns}>
        <div className={styles.wideStack}>
          <section aria-labelledby="groupes" className={styles.card}>
            <div className={styles.cardHead}>
              <h2 id="groupes" className={styles.cardTitle}>
                Groupes
              </h2>
              <p className={styles.cardNote}>Une classe, un créneau ou un niveau. Chaque groupe a ses règles.</p>
            </div>
            {groups.length === 0 ? (
              <div className={styles.emptyState}>
                <Icon name="users" size={32} />
                <p>Aucun groupe pour l&apos;instant. Créez le premier ci-dessous.</p>
              </div>
            ) : (
              <div className={styles.groupRows}>
                <div className={styles.groupRowsHead} aria-hidden>
                  <span>Groupe</span>
                  <span>Créneau</span>
                  <span>Cette semaine</span>
                  <span>Règles</span>
                  <span />
                </div>
                <ul>
                  {groups.map((g) => (
                    <li key={g.id}>
                      <Link href={`/maitre/groupes/${g.id}`} className={styles.groupRow}>
                        <span className={styles.groupName}>{g.name}</span>
                        <span className={styles.small}>{g.slotLabel ?? "–"}</span>
                        <Suspense fallback={<Pawns total={g.members} played={null} />}>
                          <GroupPawns schoolId={ctx.school.id} ids={byGroup.get(g.id) ?? []} />
                        </Suspense>
                        <span className={styles.groupFacts}>
                          <span className={g.ownRule ? "pill pill-green" : "pill"}>
                            {g.ownRule ? "Règles du groupe" : "Règles de l'école"}
                          </span>
                          {g.paused > 0 && <span className="pill pill-accent">{g.paused} en pause</span>}
                        </span>
                        <Icon name="chevron-right" size={18} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <StatusForm action={creerGroupe} className={styles.inlineForm}>
              <h3 className={styles.legend}>Nouveau groupe</h3>
              <div className={styles.row}>
                <label className="field">
                  <span>Nom</span>
                  <input className="input" name="nom" required maxLength={60} placeholder="CM2 confirmés" />
                </label>
                <label className="field">
                  <span>Créneau (facultatif)</span>
                  <input className="input" name="creneau" maxLength={60} placeholder="jeudi midi" />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Icon name="plus" /> Créer
                </button>
              </div>
            </StatusForm>
          </section>
        </div>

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
            <div className={styles.cardHead}>
              <h2 id="evenements" className={styles.cardTitle}>
                Événements
              </h2>
              <p className={styles.cardNote}>Rondes et tournois prévus ou en cours.</p>
            </div>
            {upcoming.length === 0 ? (
              <p className={styles.muted}>Aucun événement prévu.</p>
            ) : (
              <ul className={styles.linkList}>
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link href={`/maitre/evenements/${e.id}`} className={styles.linkRow}>
                      <span className={styles.groupName}>{e.name}</span>
                      <span className={e.status === "running" ? "pill pill-accent" : "pill"}>
                        {e.status === "running" ? "En cours" : "Prévu"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/maitre/evenements" className={styles.moreLink}>
              Lancer une ronde ou un tournoi <Icon name="chevron-right" size={16} />
            </Link>
          </section>
        </div>
      </div>

      <section aria-labelledby="en-bref" className={styles.card}>
        <div className={styles.cardHead}>
          <h2 id="en-bref" className={styles.cardTitle}>
            En bref
          </h2>
          <p className={styles.cardNote}>L&apos;école en chiffres.</p>
        </div>
        <div className={styles.stats}>
          <Stat icon="users" value={placed.size} label="élèves dans un groupe" />
          <Stat icon="school" value={groups.length} label={groups.length > 1 ? "groupes" : "groupe"} />
          <Stat icon="user-plus" value={club.kind === "ok" ? withoutGroup.length : "–"} label="membres du club sans groupe" />
          {!isClass && (
            <Stat icon="alert" value={club.kind === "ok" ? requests.length : "–"} label="demandes en attente" />
          )}
        </div>
      </section>
    </>
  );
}
