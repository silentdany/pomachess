import { CLOCKS as ALLOWED_CLOCKS, type Rule } from "@/lib/rules";

import styles from "./maitre.module.css";
import { RuleSentence } from "./rule-sentence";

/** Champs d'une règle (cadences, horaires, week-end), à placer dans un StatusForm. */
export function RuleFields({ rule }: { rule: Rule }) {
  const limited = rule.playFrom !== null && rule.playUntil !== null;
  return (
    <>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Qui peut-on défier ?</legend>
        <div className={styles.choices}>
          <label className="choice">
            <input type="radio" name="ouvert" value="groupe" defaultChecked={!rule.openToSchool} />
            <span>Seulement son groupe</span>
          </label>
          <label className="choice">
            <input type="radio" name="ouvert" value="ecole" defaultChecked={rule.openToSchool} />
            <span>Toute l&apos;école</span>
          </label>
        </div>
        <p className="small">« Toute l&apos;école » : les élèves des autres groupes ouverts à l&apos;école.</p>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Cadences autorisées</legend>
        <div className={styles.choices}>
          {ALLOWED_CLOCKS.map((c) => (
            <label key={c} className="choice">
              <input type="checkbox" name="cadence" value={c} defaultChecked={rule.clocks.includes(c)} />
              <span>{c} min</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>Horaires de jeu</legend>
        <label className="switch">
          <span>Limiter les horaires</span>
          <input type="checkbox" name="horaires" defaultChecked={limited} />
        </label>
        <div className={styles.row}>
          <label className="field">
            <span>De</span>
            <input className="input" type="time" name="de" defaultValue={rule.playFrom ?? "08:00"} />
          </label>
          <label className="field">
            <span>À</span>
            <input className="input" type="time" name="a" defaultValue={rule.playUntil ?? "20:00"} />
          </label>
        </div>
        <p className="small">Heure de l&apos;école. Hors de ces heures, les défis sont refusés.</p>
        <label className="switch">
          <span>Jeu autorisé le week-end</span>
          <input type="checkbox" name="weekend" defaultChecked={rule.weekend} />
        </label>
      </fieldset>

      <RuleSentence initial={rule} />
    </>
  );
}

/** Clé de remontage : les champs non contrôlés reprennent leurs valeurs quand la règle change. */
export const ruleKey = (rule: Rule) => JSON.stringify(rule);
