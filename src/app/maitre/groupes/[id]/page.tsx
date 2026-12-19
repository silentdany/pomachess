import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { describeRule, getGroupRule, getMembers, getSchoolRule, groupedIds, NO_RULE } from "@/lib/groups";
import { groupOfSchool, readClub, requireStaff } from "@/lib/staff";

import {
  ajouterEleves,
  enregistrerReglesGroupe,
  mettreEnPause,
  renommerGroupe,
  retirerEleve,
  suivreReglesEcole,
  supprimerGroupe,
} from "../../actions";
import { ActivityCell } from "../../activity";
import { EntrerMaitre } from "../../entrer-maitre";
import styles from "../../maitre.module.css";
import { RuleFields, ruleKey } from "../../rule-fields";
import { ActionButton, StatusForm } from "../../ui";

export const metadata: Metadata = { title: "Groupe" };

// Dépend de la session, de la base et de Lichess : rendu à la requête.
export const instant = false;

export default async function Groupe({ params }: PageProps<"/maitre/groupes/[id]">) {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;
  const { id } = await params;
  const group = await groupOfSchool(ctx.school.id, id);
  if (!group) notFound();

  const [members, ownRule, schoolRule, placed, club] = await Promise.all([
    getMembers(group.id),
    getGroupRule(group.id),
    getSchoolRule(ctx.school.id),
    groupedIds(ctx.school.id),
    readClub(ctx, false),
  ]);

  const names = new Map(club.kind === "ok" ? club.members.map((m) => [m.id, m.name]) : []);
  const nameOf = (lichessId: string) => names.get(lichessId) ?? lichessId;
  const inGroup = new Set(members.map((m) => m.id));
  const candidates =
    club.kind === "ok"
      ? club.members
          .filter((m) => !inGroup.has(m.id))
          // Les membres sans groupe d'abord, puis par nom.
          .sort((a, b) => Number(placed.has(a.id)) - Number(placed.has(b.id)) || a.name.localeCompare(b.name, "fr"))
      : [];
  const paused = members.filter((m) => m.paused).length;
  const inherited = schoolRule ?? NO_RULE;
  const rule = ownRule ?? inherited;

  return (
    <>
      <header className={styles.header}>
        <div>
          <Link href="/maitre" className={styles.crumb}>
            <Icon name="arrow-left" size={16} /> Tableau de bord
          </Link>
          <h1 className={styles.title}>{group.name}</h1>
          <p className={styles.meta}>
            {members.length} {members.length > 1 ? "élèves" : "élève"}
            {paused > 0 && ` · ${paused} en pause`}
            {group.slotLabel && ` · ${group.slotLabel}`}
          </p>
        </div>
      </header>

      <div className={styles.columns}>
        <div className={styles.wideStack}>
          <section aria-labelledby="eleves" className={styles.card}>
            <h2 id="eleves" className={styles.cardTitle}>
              Élèves
            </h2>
            {members.length === 0 ? (
              <p className={styles.muted}>Aucun élève dans ce groupe. Ajoutez-en ci-dessous.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Élève</th>
                      <th scope="col">Parties (7 j)</th>
                      <th scope="col">Dernière partie</th>
                      <th scope="col">Statut</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.id}>
                        <th scope="row">
                          <span className={styles.who}>
                            <Avatar id={m.id} name={nameOf(m.id)} size={32} />
                            <span>
                              {nameOf(m.id)}
                              {club.kind === "ok" && !names.has(m.id) && (
                                <span className={styles.small}> · plus dans le club</span>
                              )}
                            </span>
                          </span>
                        </th>
                        <td>
                          <Suspense fallback="…">
                            <ActivityCell schoolId={ctx.school.id} id={m.id} what="7j" />
                          </Suspense>
                        </td>
                        <td>
                          <Suspense fallback="…">
                            <ActivityCell schoolId={ctx.school.id} id={m.id} what="derniere" />
                          </Suspense>
                        </td>
                        <td>
                          <span className={m.paused ? "pill pill-accent" : "pill pill-green"}>
                            {m.paused ? <Icon name="pause" size={12} /> : <span aria-hidden>●</span>}
                            {m.paused ? "En pause" : "Actif"}
                          </span>
                        </td>
                        <td>
                          <div className={styles.actions}>
                            {m.paused ? (
                              <ActionButton
                                action={mettreEnPause.bind(null, group.id, m.id, false)}
                                label="Réactiver"
                                variant="primary"
                                icon="play"
                              />
                            ) : (
                              <ActionButton
                                action={mettreEnPause.bind(null, group.id, m.id, true)}
                                label="Pause"
                                icon="pause"
                              />
                            )}
                            <ActionButton
                              action={retirerEleve.bind(null, group.id, m.id)}
                              label="Retirer"
                              confirm={{ question: `Retirer ${nameOf(m.id)} du groupe ?`, yes: "Retirer" }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className={styles.small}>
              En pause, un élève ne peut plus défier ni être défié dans l&apos;appli, dans aucun de ses groupes.
            </p>
          </section>

          <section aria-labelledby="ajouter" className={styles.card}>
            <h2 id="ajouter" className={styles.cardTitle}>
              Ajouter des élèves
            </h2>
            {club.kind === "erreur" && (
              <p className={styles.error} role="alert">
                {club.message}
              </p>
            )}
            {club.kind === "ok" && candidates.length === 0 && (
              <p className={styles.muted}>Tous les membres du club sont déjà dans ce groupe.</p>
            )}
            {candidates.length > 0 && (
              <StatusForm action={ajouterEleves.bind(null, group.id)}>
                <p className={styles.small}>Membres du club Lichess. Ceux qui n&apos;ont encore aucun groupe sont en premier.</p>
                <div className={styles.choices}>
                  {candidates.map((m) => (
                    <label key={m.id} className="choice">
                      <input type="checkbox" name="eleve" value={m.id} />
                      <span>
                        {m.name}
                        {!placed.has(m.id) && <em className={styles.tag}>sans groupe</em>}
                      </span>
                    </label>
                  ))}
                </div>
                <div>
                  <button type="submit" className="btn btn-primary">
                    <Icon name="user-plus" /> Ajouter au groupe
                  </button>
                </div>
              </StatusForm>
            )}
          </section>
        </div>

        <div className={styles.narrow}>
          <section aria-labelledby="regles" className={styles.card}>
            <h2 id="regles" className={styles.cardTitle}>
              Règles du groupe
            </h2>
            {ownRule ? (
              <div className={styles.row}>
                <p className={styles.small}>Ce groupe a ses propres règles.</p>
                <ActionButton
                  action={suivreReglesEcole.bind(null, group.id)}
                  label="Suivre les règles de l'école"
                  confirm={{ question: "Supprimer les règles du groupe ?", yes: "Oui" }}
                />
              </div>
            ) : (
              <p className="notice">
                <Icon name="info" />
                <span>
                  Ce groupe suit les règles de l&apos;école : {describeRule(inherited)}. Enregistrez ci-dessous pour lui
                  donner les siennes.
                </span>
              </p>
            )}
            <StatusForm key={ruleKey(rule) + String(ownRule !== null)} action={enregistrerReglesGroupe.bind(null, group.id)}>
              <RuleFields rule={rule} />
              <div>
                <button type="submit" className="btn btn-primary">
                  Enregistrer
                </button>
              </div>
            </StatusForm>
            <p className={styles.small}>
              Un élève dans plusieurs groupes suit les règles les plus larges de ses groupes. Elles s&apos;appliquent dans
              l&apos;appli, pas sur lichess.org.
            </p>
          </section>

          <section aria-labelledby="reglages-groupe" className={styles.card}>
            <h2 id="reglages-groupe" className={styles.cardTitle}>
              Nom et créneau
            </h2>
            <StatusForm key={group.name + (group.slotLabel ?? "")} action={renommerGroupe.bind(null, group.id)}>
              <div className={styles.row}>
                <label className="field">
                  Nom
                  <input className="input" name="nom" required maxLength={60} defaultValue={group.name} />
                </label>
                <label className="field">
                  Créneau
                  <input className="input" name="creneau" maxLength={60} defaultValue={group.slotLabel ?? ""} />
                </label>
              </div>
              <div>
                <button type="submit" className="btn btn-outline">
                  Enregistrer
                </button>
              </div>
            </StatusForm>
            <div>
              <ActionButton
                action={supprimerGroupe.bind(null, group.id)}
                label="Supprimer le groupe"
                variant="danger"
                icon="trash"
                confirm={{ question: "Supprimer le groupe et ses règles ?", yes: "Supprimer" }}
              />
            </div>
            <p className={styles.small}>Supprimer le groupe ne touche pas aux comptes Lichess ni au club.</p>
          </section>
        </div>
      </div>
    </>
  );
}
