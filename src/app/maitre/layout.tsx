import type { Metadata } from "next";

import { signOut } from "@/app/auth/actions";

import styles from "./maitre.module.css";
import { MaitreNav } from "./ui";

export const metadata: Metadata = { title: { template: "%s · Espace maître", default: "Espace maître" } };

// Cadre statique : les pages vérifient elles-mêmes la session et le droit maître.
export default function MaitreLayout({ children }: LayoutProps<"/maitre">) {
  return (
    <div className={styles.shell}>
      <div className={styles.frame}>
        <nav aria-label="Espace maître" className={styles.nav}>
          <div className={styles.brand}>
            <span className={styles.brandName}>Échecs en classe</span>
            <span className={styles.brandSub}>Espace maître</span>
          </div>
          <MaitreNav />
          <form action={signOut} className={styles.signOut}>
            <button type="submit">Se déconnecter</button>
          </form>
        </nav>
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
