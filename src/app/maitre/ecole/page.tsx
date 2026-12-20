import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Icon } from "@/components/icon";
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
    title: "Un club Lichess fermé",
    text: "Créez une équipe sur Lichess, en adhésion sur demande. Vous en êtes chef.",
    link: { href: "https://lichess.org/team/form", label: "Créer l'équipe" },
  },
  {
    title: "Les comptes des élèves",
    text: "Créez-les dans Lichess Classes : le mode enfant y est activé (pas de chat sur Lichess).",
    link: { href: "https://lichess.org/class", label: "Ouvrir Lichess Classes" },
  },
  {
    title: "Le club relié ici",
    text: "Collez le lien du club dans le formulaire. Ensuite : groupes, règles, et c'est parti.",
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
              <span>Lien du club Lichess</span>
              <input
                className="input"
                name="club"
                required
                autoComplete="off"
                spellCheck={false}
                placeholder="lichess.org/team/mon-ecole"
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
              Nous gardons seulement le nom de l&apos;école, le club et le fuseau. Aucune donnée sur les élèves.
            </p>
          </StatusForm>
        </section>
      </div>
    </div>
  );
}
