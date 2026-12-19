import styles from "./maitre.module.css";

/** Compte maître entré par « Entrer avec Lichess » : le token n'a pas les scopes d'équipe. */
export function EntrerMaitre() {
  return (
    <div className={styles.center}>
      <h1 className={styles.title}>Espace maître</h1>
      <p>Vous êtes entré comme élève. Pour gérer les groupes, reconnectez-vous par l&apos;espace maître.</p>
      <p>
        {/* Lien simple : la route démarre l'OAuth avec les scopes du maître. */}
        <a className={styles.primary} href="/auth/lichess?espace=maitre" style={{ display: "inline-flex", alignItems: "center" }}>
          Entrer dans l&apos;espace maître
        </a>
      </p>
    </div>
  );
}
