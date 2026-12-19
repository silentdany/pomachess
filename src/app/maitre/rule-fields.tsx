import { ALLOWED_CLOCKS } from "@/db/schema";
import type { Rule } from "@/lib/groups";

import styles from "./maitre.module.css";

/** Champs d'une règle (cadences, horaires, week-end), à placer dans un StatusForm. */
export function RuleFields({ rule }: { rule: Rule }) {
  const limited = rule.playFrom !== null && rule.playUntil !== null;
  return (
    <>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Cadences autorisées</legend>
        {ALLOWED_CLOCKS.map((c) => (
          <label key={c} className={styles.check}>
            <input type="checkbox" name="cadence" value={c} defaultChecked={rule.clocks.includes(c)} />
            {c} minutes
          </label>
        ))}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Horaires de jeu</legend>
        <label className={styles.check}>
          <input type="checkbox" name="horaires" defaultChecked={limited} />
          Limiter les horaires
        </label>
        <div className={styles.row}>
          <label className={styles.field}>
            De
            <input className={styles.input} type="time" name="de" defaultValue={rule.playFrom ?? "08:00"} />
          </label>
          <label className={styles.field}>
            À
            <input className={styles.input} type="time" name="a" defaultValue={rule.playUntil ?? "20:00"} />
          </label>
        </div>
        <p className={styles.small}>Heure de l&apos;école. Hors de ces heures, les défis sont refusés.</p>
        <label className={styles.check}>
          <input type="checkbox" name="weekend" defaultChecked={rule.weekend} />
          Jeu autorisé le week-end
        </label>
      </fieldset>
    </>
  );
}

/** Clé de remontage : les champs non contrôlés reprennent leurs valeurs quand la règle change. */
export const ruleKey = (rule: Rule) => JSON.stringify(rule);
