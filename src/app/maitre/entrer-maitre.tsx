import { Icon } from "@/components/icon";

import styles from "./maitre.module.css";

/** Compte maître entré par « Entrer avec Lichess » : le token n'a pas les scopes d'équipe. */
export function EntrerMaitre() {
  return (
    <div className={styles.center}>
      <div className={`card ${styles.centerCard}`}>
        <span className={styles.bigIcon}>
          <Icon name="school" size={32} />
        </span>
        <h1 className={styles.title}>Espace maître</h1>
        <p className="muted">
          Vous êtes entré comme élève. Pour gérer les groupes, reconnectez-vous par l&apos;espace maître.
        </p>
        {/* Lien simple : la route démarre l'OAuth avec les scopes du maître. */}
        <a className="btn btn-primary btn-lg" href="/auth/lichess?espace=maitre">
          Entrer dans l&apos;espace maître
          <Icon name="chevron-right" />
        </a>
      </div>
    </div>
  );
}
