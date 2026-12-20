import type { Metadata } from "next";
import Link from "next/link";

import { getSchoolRule, NO_RULE } from "@/lib/groups";
import { requireStaff } from "@/lib/staff";

import { enregistrerObjectif, enregistrerReglesEcole } from "../actions";
import { EntrerMaitre } from "../entrer-maitre";
import { Icon } from "@/components/icon";

import styles from "../maitre.module.css";
import { RuleFields, ruleKey } from "../rule-fields";
import { StatusForm } from "../ui";

export const metadata: Metadata = { title: "Réglages de l'école" };

// Dépend de la session et de la base : rendu à la requête.
export const instant = false;

export default async function Reglages() {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;
  const schoolRule = await getSchoolRule(ctx.school.id);
  const rule = schoolRule ?? NO_RULE;

  return (
    <>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Réglages de l&apos;école</h1>
          <p className={styles.meta}>
            {ctx.school.name} · fuseau {ctx.school.timezone}
          </p>
        </div>
        <Link href="/maitre/familles" className="btn btn-ghost">
          <Icon name="printer" /> Mot aux familles
        </Link>
      </header>

      <div className={styles.columns}>
        <section aria-labelledby="regles-ecole" className={`${styles.card} ${styles.wide}`}>
          <h2 id="regles-ecole" className={styles.cardTitle}>
            <Icon name="sliders" /> Règles de l&apos;école
          </h2>
          <p className="notice">
            <Icon name="info" />
            <span>
              Elles valent pour tous les groupes qui n&apos;ont pas leurs propres règles.
              {!schoolRule &&
                " Pas encore de règle : chaque élève défie son groupe seulement, toutes les cadences, à toute heure, week-end compris."}
            </span>
          </p>
          <StatusForm key={ruleKey(rule) + String(schoolRule !== null)} action={enregistrerReglesEcole}>
            <RuleFields rule={rule} />
            <div>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </StatusForm>
        </section>

        <section aria-labelledby="objectif" className={`${styles.card} ${styles.narrow}`}>
          <h2 id="objectif" className={styles.cardTitle}>
            <Icon name="target" /> Objectif de la classe
          </h2>
          <p className={styles.small}>
            Les élèves voient une barre commune : les parties jouées entre élèves de l&apos;école depuis lundi. Pas de
            classement.
          </p>
          <StatusForm key={ctx.school.weeklyGoal} action={enregistrerObjectif}>
            <label className="field">
              Parties par semaine
              <input
                className="input"
                name="objectif"
                type="number"
                min={1}
                max={500}
                defaultValue={ctx.school.weeklyGoal}
                required
              />
            </label>
            <div>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </StatusForm>
        </section>
      </div>
    </>
  );
}
