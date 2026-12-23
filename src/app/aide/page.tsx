import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Icon } from "@/components/icon";
import { CLASS_MSG_OPTION, CLASS_TEAM_OPTION } from "@/lib/lichess-class";

import styles from "./aide.module.css";
import { PublicShell } from "./public-shell";

export const metadata: Metadata = {
  title: "Mode d'emploi",
  description: "PomaChess en dix minutes : la mise en place pour le maître, le jeu pour les élèves.",
};

// Page publique, sans session : statique.

type Step = { title: string; body: ReactNode; link?: { href: string; label: string; external?: boolean } };

const MAITRE: Step[] = [
  {
    title: "Créer la classe et les comptes",
    body: (
      <>
        Dans Lichess Classes, créez <strong>une seule classe pour toute l&apos;école</strong> (100 élèves au plus) et
        un compte par élève. Le <strong>mode enfant</strong> y est activé : pas de chat sur Lichess. Gardez chez vous la
        liste pseudo → élève : PomaChess ne connaît que les pseudos.
      </>
    ),
    link: { href: "https://lichess.org/class", label: "Ouvrir Lichess Classes", external: true },
  },
  {
    title: "Régler deux cases",
    body: (
      <>
        Dans les réglages de la classe, <strong>cochez</strong> «&nbsp;{CLASS_TEAM_OPTION}&nbsp;» : les élèves entrent tout seuls
        dans l&apos;équipe. <strong>Laissez décoché</strong> «&nbsp;{CLASS_MSG_OPTION}&nbsp;» : cochée, cette case laisse les
        élèves s&apos;écrire sur lichess.org, même en mode enfant.
      </>
    ),
  },
  {
    title: "Relier l'école",
    body: (
      <>
        Sur l&apos;accueil de PomaChess, « Espace maître », puis connexion Lichess. Collez le lien de la classe :
        PomaChess vérifie que vous en êtes l&apos;enseignant. Un club Lichess fermé marche aussi, si vous en êtes chef ;
        les élèves demandent alors à le rejoindre, et vous acceptez depuis le tableau de bord.
      </>
    ),
  },
  {
    title: "Groupes et règles",
    body: (
      <>
        Créez un groupe (une classe, un créneau), ajoutez-y les élèves, puis réglez : qui peut-on défier (son groupe ou
        toute l&apos;école), les cadences (10, 15 ou 30 min), les horaires et le week-end.
      </>
    ),
  },
  {
    title: "Prévenir les familles",
    body: (
      <>
        Le tableau de bord propose un mot aux familles tout prêt : l&apos;adresse du site, le club, vos horaires et ce
        que l&apos;appli garantit. Imprimez-le ou envoyez-le en PDF.
      </>
    ),
  },
  {
    title: "Rondes et tournois",
    body: (
      <>
        Dans « Événements », cochez les élèves présents : PomaChess tire les paires et suit les résultats en direct. Pour
        un tournoi suisse, choisissez les groupes invités et la date ; les élèves s&apos;inscrivent depuis « Ma classe ».
      </>
    ),
  },
];

const ELEVE: Step[] = [
  {
    title: "Entrer",
    body: (
      <>
        Touche <strong>Entrer avec Lichess</strong> et connecte-toi avec le compte donné par ton maître. La première
        fois, quatre petits écrans t&apos;expliquent tout ; le bouton « ? » en haut les remontre.
      </>
    ),
  },
  {
    title: "Défier un copain",
    body: (
      <>
        Dans <strong>Ma classe</strong>, touche un copain qui a les yeux ouverts. Choisis le temps, puis touche{" "}
        <strong>Défier</strong>. Quand il dit oui, la partie commence.
      </>
    ),
  },
  {
    title: "Répondre à un défi",
    body: (
      <>
        Quand un copain te défie, une grande fenêtre s&apos;ouvre : <strong>Oui</strong> ou{" "}
        <strong>Pas maintenant</strong>. Garde PomaChess ouvert pour recevoir les défis.
      </>
    ),
  },
  {
    title: "Jouer",
    body: (
      <>
        Glisse ou touche les pièces. Tu peux proposer la nulle ou abandonner. Pas de messages pendant les parties : on
        joue, c&apos;est tout.
      </>
    ),
  },
  {
    title: "Revoir ses parties",
    body: (
      <>
        <strong>Mes parties</strong> montre tes dernières parties. Tu peux les rejouer coup par coup.
      </>
    ),
  },
];

const LIMITES: { title: string; body: ReactNode }[] = [
  {
    title: "Seulement dans l'appli",
    body: "Les groupes, horaires et cadences s'appliquent dans PomaChess, pas sur le site lichess.org.",
  },
  {
    title: "Messages sur Lichess",
    body: `PomaChess n'a aucun message. Sur lichess.org, vérifiez que « ${CLASS_MSG_OPTION}&nbsp;» reste décoché dans votre classe.`,
  },
  {
    title: "Appli ouverte",
    body: "Les défis venant d'un inconnu sont refusés seulement quand PomaChess est ouvert.",
  },
  {
    title: "Une fenêtre à la fois",
    body: "Lichess n'envoie les défis qu'à une seule fenêtre : gardez un seul onglet PomaChess ouvert par élève.",
  },
  {
    title: "Rien de personnel",
    body: "PomaChess garde les pseudos Lichess, les noms des groupes et les réglages. Jamais de prénom, d'âge ni d'email, ni les parties.",
  },
  {
    title: "Pas de classement",
    body: "Les élèves voient leurs progrès et l'objectif commun de la classe. Les classements de tournoi restent aux maîtres.",
  },
];

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map((s, i) => (
        <li key={s.title} className={styles.step}>
          <span className={styles.number} aria-hidden>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className={styles.stepBody}>
            <h3 className={styles.stepTitle}>{s.title}</h3>
            <p>{s.body}</p>
            {s.link && (
              <a href={s.link.href} target="_blank" rel="noreferrer" className={styles.link}>
                {s.link.label} <Icon name="external" size={14} />
              </a>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function Aide() {
  return (
    <PublicShell>
        <div className={styles.intro}>
          <p className="eyebrow">Mode d&apos;emploi</p>
          <h1 className={styles.title}>PomaChess en dix minutes</h1>
          <p className={styles.lead}>
            Les élèves jouent aux échecs entre copains de l&apos;école, sur Lichess, sans messages. Le maître organise
            les groupes, les règles et les tournois.
          </p>
          <nav aria-label="Sur cette page" className={styles.toc}>
            <a href="#maitre">Pour le maître</a>
            <a href="#eleve">Pour l&apos;élève</a>
            <a href="#limites">Bon à savoir</a>
          </nav>
        </div>

        <section id="maitre" className="spine-row" aria-labelledby="titre-maitre">
          <div>
            <h2 id="titre-maitre" className="spine-title">
              <Icon name="school" size={20} /> Pour le maître
            </h2>
            <p className="spine-note">Une seule fois, en début d&apos;année. Comptez dix minutes, plus les comptes.</p>
          </div>
          <Steps steps={MAITRE} />
        </section>

        <section id="eleve" className="spine-row" aria-labelledby="titre-eleve">
          <div>
            <h2 id="titre-eleve" className="spine-title">
              <Icon name="users" size={20} /> Pour l&apos;élève
            </h2>
            <p className="spine-note">À lire avec les élèves la première fois.</p>
          </div>
          <Steps steps={ELEVE} />
        </section>

        <section id="limites" className="spine-row" aria-labelledby="titre-limites">
          <div>
            <h2 id="titre-limites" className="spine-title">
              <Icon name="info" size={20} /> Bon à savoir
            </h2>
            <p className="spine-note">Ce que l&apos;appli garantit, et ses limites.</p>
          </div>
          <dl className={styles.facts}>
            {LIMITES.map((l) => (
              <div key={l.title} className={styles.fact}>
                <dt>{l.title}</dt>
                <dd>{l.body}</dd>
              </div>
            ))}
          </dl>
        </section>
    </PublicShell>
  );
}
