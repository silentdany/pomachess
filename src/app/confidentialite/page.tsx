import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/icon";
import { CONTACT_EMAIL } from "@/lib/site";

import styles from "../aide/aide.module.css";
import { PublicShell } from "../aide/public-shell";

export const metadata: Metadata = {
  title: "Confidentialité",
  description: "Ce que PomaChess garde, ce qu'il ne garde pas, et vos droits.",
};

// Page publique, sans session : statique. À relire à chaque changement de ce que
// l'appli stocke (src/db/schema.ts), de ses cookies ou de ses prestataires.

type Fact = { term: string; body: ReactNode };

function Row({ id, icon, title, note, facts }: { id: string; icon: IconName; title: string; note: string; facts: Fact[] }) {
  return (
    <section className="spine-row" aria-labelledby={`titre-${id}`}>
      <div>
        <h2 id={`titre-${id}`} className="spine-title">
          <Icon name={icon} size={20} /> {title}
        </h2>
        <p className="spine-note">{note}</p>
      </div>
      <dl className={styles.facts}>
        {facts.map((f) => (
          <div key={f.term} className={styles.fact}>
            <dt>{f.term}</dt>
            <dd>{f.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

export default function Confidentialite() {
  return (
    <PublicShell>
      <div className={styles.intro}>
        <p className="eyebrow">Confidentialité</p>
        <h1 className={styles.title}>Le strict minimum</h1>
        <p className={styles.lead}>
          PomaChess ne connaît que des pseudos Lichess. Pas de publicité, pas de mesure d&apos;audience, aucun cookie de
          suivi. Mise à jour le 20 décembre 2026.
        </p>
      </div>

      <Row
        id="garde"
        icon="check"
        title="Ce qui est gardé"
        note="Dans la base de données, à Francfort."
        facts={[
          {
            term: "Pseudos Lichess",
            body: "Ceux des élèves placés dans un groupe, des maîtres et de leurs collègues, et des joueurs appariés pour une ronde. Jamais de prénom, d'email, d'âge ni d'adresse.",
          },
          {
            term: "Organisation",
            body: "Le nom de l'école et de ses groupes, le club Lichess relié, le fuseau horaire, les règles (cadences, horaires), l'objectif de la semaine et les événements (nom, cadence, date).",
          },
          {
            term: "Parties",
            body: "Jamais gardées. L'historique et l'activité de la classe sont lus en direct sur Lichess. L'activité reste au plus une heure dans le cache du serveur, jamais en base.",
          },
        ]}
      />

      <Row
        id="pas"
        icon="alert"
        title="Ce qui n'existe pas"
        note="Par construction."
        facts={[
          { term: "Messages", body: "Aucun chat, aucun message, aucun champ de texte libre côté élève." },
          {
            term: "Jeton Lichess",
            body: "Jamais en base : il reste dans le cookie de session, chiffré, sur l'appareil de l'élève ou du maître.",
          },
          { term: "Publicité, revente", body: "Aucune. Aucun outil de mesure d'audience." },
        ]}
      />

      <Row
        id="cookies"
        icon="sliders"
        title="Cookies"
        note="Seulement ceux qu'il faut pour se connecter : pas de bandeau."
        facts={[
          {
            term: "session",
            body: "La connexion. Chiffré, il contient le jeton Lichess. 30 jours au plus ; effacé à la déconnexion, et le jeton est alors révoqué chez Lichess.",
          },
          { term: "oauth", body: "Le temps de la connexion à Lichess : 10 minutes au plus." },
          {
            term: "Mémoire du navigateur",
            body: "Retient que les écrans de découverte ont été vus (« pomachess:bienvenue »). Rien n'est envoyé au serveur.",
          },
        ]}
      />

      <Row
        id="qui"
        icon="users"
        title="Qui traite les données"
        note="L'éditeur et deux prestataires techniques."
        facts={[
          { term: "Responsable", body: <>L&apos;éditeur du site (voir les mentions légales), joignable à {mail}.</> },
          {
            term: "Hébergement",
            body: "Vercel Inc. (États-Unis). Les fonctions tournent à Francfort. Vercel garde brièvement des journaux techniques (adresse IP, page demandée) ; nos messages d'erreur n'y mettent jamais de jeton, parfois un pseudo.",
          },
          { term: "Base de données", body: "Neon, à Francfort (Allemagne)." },
          {
            term: "Lichess",
            body: (
              <>
                Les comptes et les parties sont chez Lichess, selon sa{" "}
                <a href="https://lichess.org/privacy" target="_blank" rel="noreferrer">
                  politique de confidentialité
                </a>
                .
              </>
            ),
          },
        ]}
      />

      <Row
        id="pourquoi"
        icon="target"
        title="Pourquoi et combien de temps"
        note="Pour faire jouer une classe, rien d'autre."
        facts={[
          {
            term: "But",
            body: "Organiser les parties entre élèves d'une même école, voulues par leur maître : groupes, règles, défis, rondes et tournois.",
          },
          { term: "Base légale", body: "L'intérêt légitime de l'école à organiser cette activité (article 6.1.f du RGPD)." },
          {
            term: "Durée",
            body: "Le pseudo d'un élève est effacé de ses groupes quand le maître l'en retire, et des tables de ronde quand le maître supprime l'événement. L'école et tout ce qui s'y rattache sont effacés sur demande du maître.",
          },
        ]}
      />

      <Row
        id="droits"
        icon="info"
        title="Vos droits"
        note="Accès, rectification, effacement, opposition."
        facts={[
          {
            term: "Demander",
            body: (
              <>
                Écrivez à {mail} en donnant le pseudo Lichess concerné : PomaChess ne sait pas quel enfant se cache
                derrière un pseudo. Le maître peut aussi retirer un élève de ses groupes à tout moment.
              </>
            ),
          },
          {
            term: "Réclamation",
            body: (
              <>
                Auprès de la CNIL,{" "}
                <a href="https://www.cnil.fr" target="_blank" rel="noreferrer">
                  cnil.fr
                </a>
                .
              </>
            ),
          },
        ]}
      />
    </PublicShell>
  );
}
