import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Icon } from "@/components/icon";
import { CLASS_MSG_OPTION, CLASS_TEAM_OPTION } from "@/lib/lichess-class";
import { getSession } from "@/lib/session";
import { schoolOfStaff } from "@/lib/staff";

import { EntrerMaitre } from "../entrer-maitre";
import { StatusForm } from "../ui";
import { creerEcole } from "./actions";
import styles from "./ecole.module.css";
import { TIMEZONES } from "./ecole-logic";

export const metadata: Metadata = { title: "Créer votre école" };

// Dépend de la session : rendu à la requête.
export const instant = false;

const STEPS = [
  {
    title: "Une classe sur Lichess",
    text: "Dans Lichess Classes, créez une seule classe pour toute l'école (100 élèves au plus) et un compte par élève. Le mode enfant y est activé : pas de chat sur Lichess.",
    link: { href: "https://lichess.org/class", label: "Ouvrir Lichess Classes" },
  },
  {
    title: "Deux cases à régler",
    text: `Dans les réglages de la classe, cochez « ${CLASS_TEAM_OPTION} ». Laissez « ${CLASS_MSG_OPTION} » décoché : sinon les élèves peuvent s'écrire sur Lichess, même en mode enfant.`,
  },
  {
    title: "La classe reliée ici",
    text: "Collez le lien de la classe dans le formulaire. Les élèves y sont déjà. Ensuite : groupes, règles, et c'est parti.",
  },
];

export default async function CreerEcole() {
  const session = await getSession();
  if (!session) redirect("/");
  if (await schoolOfStaff(session.id)) redirect("/maitre");
  if (session.space !== "maitre") return <EntrerMaitre />;

  return (
    <div className={styles.page}>
      <header>
        <p className="eyebrow">Bienvenue {session.username}</p>
        <h1 className={styles.title}>Créer votre école</h1>
        <p className={styles.lead}>Trois choses à préparer. Comptez dix minutes, une seule fois.</p>
      </header>

      <div className={styles.columns}>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s.title} className={styles.step}>
              <span className={styles.num} aria-hidden>
                {i + 1}
              </span>
              <div className={styles.stepBody}>
                <h2 className={styles.stepTitle}>{s.title}</h2>
                <p className={styles.stepText}>{s.text}</p>
                {s.link && (
                  <a href={s.link.href} target="_blank" rel="noreferrer" className={styles.stepLink}>
                    {s.link.label} <Icon name="external" size={14} />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>

        <section className={`card ${styles.formCard}`} aria-labelledby="form-ecole">
          <h2 id="form-ecole" className={styles.formTitle}>
            Votre école
          </h2>
          <StatusForm action={creerEcole} className={styles.form}>
            <label className="field">
              <span>Nom de l&apos;école</span>
              <input className="input" name="nom" required minLength={2} maxLength={80} placeholder="École Jules-Ferry" />
            </label>
            <label className="field">
              <span>Lien de la classe Lichess</span>
              <input
                className="input"
                name="club"
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="lichess.org/class/AbCd1234"
              />
            </label>
            <label className="field">
              <span>Fuseau horaire</span>
              <select className="input" name="fuseau" defaultValue="Europe/Paris">
                {TIMEZONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary btn-lg btn-block">
              Créer l&apos;école <Icon name="chevron-right" />
            </button>
            <p className={styles.note}>
              Vous avez déjà un club Lichess fermé ? Collez son lien (lichess.org/team/…), ça marche aussi : les élèves
              devront demander à le rejoindre.
            </p>
            <p className={styles.note}>
              Nous gardons seulement le nom de l&apos;école, l&apos;équipe Lichess et le fuseau. Aucune donnée sur les élèves.
            </p>
          </StatusForm>
        </section>
      </div>
    </div>
  );
}
