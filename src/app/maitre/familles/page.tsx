import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { Icon } from "@/components/icon";
import { LogoMark } from "@/components/logo";
import { getSchoolRule, NO_RULE } from "@/lib/groups";
import { isClassTeam } from "@/lib/lichess-class";
import { requireStaff } from "@/lib/staff";

import { EntrerMaitre } from "../entrer-maitre";
import styles from "./familles.module.css";
import { Imprimer } from "./imprimer";

export const metadata: Metadata = { title: "Mot aux familles" };

// Dépend de la session et des réglages : rendu à la requête.
export const instant = false;

function hoursText(from: string | null, until: string | null, weekend: boolean): string {
  const hours = from && until ? `de ${from.replace(":", " h ")} à ${until.replace(":", " h ")}` : "à toute heure";
  return weekend ? `${hours}, week-end compris` : `${hours}, en semaine seulement`;
}

export default async function MotAuxFamilles() {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;
  const rule = (await getSchoolRule(ctx.school.id)) ?? NO_RULE;
  const host = (await headers()).get("host") ?? "pomachess.accura.dev";
  const appUrl = host.startsWith("localhost") ? `http://${host}` : `https://${host}`;
  const teamUrl = `lichess.org/team/${ctx.school.lichessTeamId}`;

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <Link href="/maitre" className="btn btn-ghost">
          <Icon name="arrow-left" /> Tableau de bord
        </Link>
        <p className={styles.hint}>Une page A4, à imprimer ou à envoyer en PDF.</p>
        <Imprimer />
      </div>

      <article className={styles.sheet}>
        <header className={styles.top}>
          <LogoMark size={48} />
          <div>
            <p className={styles.brand}>
              <b>Poma</b>Chess
            </p>
            <p className={styles.school}>{ctx.school.name}</p>
          </div>
        </header>

        <h1 className={styles.title}>Votre enfant joue aux échecs avec sa classe</h1>
        <p className={styles.intro}>
          L&apos;école propose aux élèves de jouer aux échecs en ligne, entre copains de l&apos;école, sur Lichess : un
          site d&apos;échecs gratuit, sans publicité. Les parties se jouent à la maison, sous votre responsabilité.
        </p>

        <h2 className={styles.h2}>Pour commencer</h2>
        <ol className={styles.steps}>
          <li>
            <span className={styles.num}>1</span>
            <span>
              Ouvrez <strong className={styles.url}>{appUrl.replace(/^https?:\/\//, "")}</strong> sur une tablette ou un
              ordinateur.
            </span>
          </li>
          <li>
            <span className={styles.num}>2</span>
            <span>
              Touchez <strong>Entrer avec Lichess</strong> et connectez-vous avec le compte donné par l&apos;enseignant.
            </span>
          </li>
          {/* Avec une classe Lichess, les élèves sont déjà dans l'équipe. */}
          {!isClassTeam(ctx.school.lichessTeamId) && (
            <li>
              <span className={styles.num}>3</span>
              <span>
                Sur Lichess, demandez à rejoindre le club de l&apos;école : <strong className={styles.url}>{teamUrl}</strong>
              </span>
            </li>
          )}
        </ol>

        <div className={styles.two}>
          <section>
            <h2 className={styles.h2}>Ce que l&apos;appli garantit</h2>
            <ul className={styles.list}>
              <li>
                <strong>Aucun message.</strong> Pas de chat ni de commentaire, à aucun moment.
              </li>
              <li>
                <strong>Seulement l&apos;école.</strong> Votre enfant joue avec les élèves choisis par l&apos;enseignant.
              </li>
              <li>
                <strong>Des horaires.</strong> On peut jouer {hoursText(rule.playFrom, rule.playUntil, rule.weekend)}.
              </li>
              <li>
                <strong>Aucune donnée personnelle.</strong> Nous gardons le pseudo Lichess, jamais le prénom, l&apos;âge ni
                l&apos;email.
              </li>
              <li>
                <strong>Pas de classement</strong> entre élèves : chacun voit ses progrès et l&apos;objectif de la classe.
              </li>
            </ul>
          </section>

          <section>
            <h2 className={styles.h2}>Bon à savoir</h2>
            <ul className={styles.list}>
              <li>
                Ces règles valent <strong>dans l&apos;appli</strong>. Sur le site lichess.org directement, elles ne
                s&apos;appliquent pas : préférez l&apos;appli.
              </li>
              <li>
                Les défis venant d&apos;inconnus sont refusés seulement <strong>quand l&apos;appli est ouverte</strong>.
              </li>
              <li>
                Le compte de votre enfant est en <strong>mode enfant</strong> sur Lichess : pas de chat sur le site non
                plus.
              </li>
            </ul>
          </section>
        </div>

        <footer className={styles.foot}>
          Une question ? Parlez-en à l&apos;enseignant de votre enfant. Données personnelles : {appUrl.replace(/^https?:\/\//, "")}/confidentialite
        </footer>
      </article>
    </div>
  );
}
