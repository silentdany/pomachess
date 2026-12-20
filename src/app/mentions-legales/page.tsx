import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/icon";
import { CONTACT_EMAIL, SOURCE_URL } from "@/lib/site";

import styles from "../aide/aide.module.css";
import { PublicShell } from "../aide/public-shell";

export const metadata: Metadata = {
  title: "Mentions légales",
  description: "Éditeur, hébergeur et licence de PomaChess.",
};

// Page publique, sans session : statique.

export default function MentionsLegales() {
  return (
    <PublicShell>
      <div className={styles.intro}>
        <p className="eyebrow">Mentions légales</p>
        <h1 className={styles.title}>Qui fait tourner PomaChess</h1>
        <p className={styles.lead}>
          Les informations demandées par la loi pour la confiance dans l&apos;économie numérique. Pour les données
          personnelles, voir la page <Link href="/confidentialite">Confidentialité</Link>.
        </p>
      </div>

      <section className="spine-row" aria-labelledby="titre-site">
        <div>
          <h2 id="titre-site" className="spine-title">
            <Icon name="school" size={20} /> Le site
          </h2>
          <p className="spine-note">pomachess.accura.dev</p>
        </div>
        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Éditeur</dt>
            <dd>
              Un particulier, à titre non professionnel. Conformément à l&apos;article 6, III, 2 de la loi n° 2004-575
              du 21 juin 2004, l&apos;éditeur garde l&apos;anonymat ; ses coordonnées ont été communiquées à
              l&apos;hébergeur.
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Contact</dt>
            <dd>
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Hébergeur</dt>
            <dd>
              Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis. Contact :{" "}
              <a href="https://vercel.com/help" target="_blank" rel="noreferrer">
                vercel.com/help
              </a>
              . Les fonctions du site tournent à Francfort (Allemagne).
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Base de données</dt>
            <dd>Neon, à Francfort (Allemagne).</dd>
          </div>
        </dl>
      </section>

      <section className="spine-row" aria-labelledby="titre-lichess">
        <div>
          <h2 id="titre-lichess" className="spine-title">
            <Icon name="users" size={20} /> Lichess
          </h2>
          <p className="spine-note">Un service à part.</p>
        </div>
        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Indépendance</dt>
            <dd>
              PomaChess est une couche « classe » posée sur Lichess. Il n&apos;est ni édité ni soutenu par Lichess. Les
              comptes, les parties et la modération restent chez Lichess, selon ses propres conditions.
            </dd>
          </div>
        </dl>
      </section>

      <section className="spine-row" aria-labelledby="titre-licence">
        <div>
          <h2 id="titre-licence" className="spine-title">
            <Icon name="external" size={20} /> Licence
          </h2>
          <p className="spine-note">Un logiciel libre.</p>
        </div>
        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Code source</dt>
            <dd>
              Sous licence GNU GPL version 3, sur{" "}
              <a href={SOURCE_URL} target="_blank" rel="noreferrer">
                GitHub
              </a>
              .
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Crédits</dt>
            <dd>Plateau : chessground (GPL-3), de Lichess. Police : Lexend (SIL Open Font License).</dd>
          </div>
        </dl>
      </section>
    </PublicShell>
  );
}
