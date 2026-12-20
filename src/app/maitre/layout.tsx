import type { Metadata } from "next";

import { signOut } from "@/app/auth/actions";
import { Icon } from "@/components/icon";
import { LogoMark } from "@/components/logo";

import styles from "./maitre.module.css";
import { MaitreNav } from "./ui";

export const metadata: Metadata = { title: { template: "%s · Espace maître", default: "Espace maître" } };

// Cadre statique : les pages vérifient elles-mêmes la session et le droit maître.
export default function MaitreLayout({ children }: LayoutProps<"/maitre">) {
  return (
    <div className={styles.shell}>
      <nav aria-label="Espace maître" className={styles.nav}>
        <div className={styles.brand}>
          <LogoMark size={40} className={styles.logo} />
          <span className={styles.brandText}>
            <span className={styles.brandName}>
              <b>Poma</b>Chess
            </span>
            <span className={styles.brandSub}>Espace maître</span>
          </span>
        </div>
        <MaitreNav />
        <form action={signOut} className={styles.signOut}>
          <button type="submit" className="btn btn-ghost">
            <Icon name="logout" />
            <span className={styles.signOutLabel}>Se déconnecter</span>
          </button>
        </form>
      </nav>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
