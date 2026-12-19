import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/auth/actions";
import { clocksWith, getPerimeter } from "@/lib/perimeter";
import { findSchool } from "@/lib/school";
import { getSession } from "@/lib/session";

import { ClasseLive } from "./classe-live";
import styles from "./classe.module.css";

export const metadata: Metadata = { title: "Ma classe" };

// Toute la page dépend de la session : rendu à la requête, rien n'est mis en cache.
export const instant = false;

export default async function MaClasse() {
  const session = await getSession();
  if (!session) redirect("/");

  const [access, perimeter] = await Promise.all([findSchool(session), getPerimeter(session.id)]);
  const { self } = perimeter;
  const friends = [...perimeter.friends.keys()].sort().map((id) => {
    const f = perimeter.friends.get(id)!;
    return { id, clocks: clocksWith(perimeter, id), available: !f.paused && f.now };
  });

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Ma classe</h1>
          {access && <p className={styles.school}>{access.school.name}</p>}
        </div>
        <form action={signOut}>
          <button className={styles.secondary} type="submit">
            Sortir
          </button>
        </form>
      </header>

      <p className={styles.me}>
        Tu es <strong>{session.username}</strong>
      </p>

      {access?.staffRole && (
        <p className={styles.note}>
          <Link href="/maitre">Espace maître : groupes, élèves et règles</Link>
        </p>
      )}

      {!access && (
        <p className={styles.note}>Tu n&apos;es pas encore dans un groupe de l&apos;école. Demande à ton maître.</p>
      )}

      {self?.paused && <p className={styles.note}>Les parties sont en pause pour toi. Demande à ton maître.</p>}

      {access && self && !self.paused && (
        <ClasseLive
          friends={friends}
          canPlayNow={self.now}
          windows={self.windows}
          // Nouveau rendu toutes les deux minutes : les horaires passent.
          refreshMs={120_000}
        />
      )}
    </main>
  );
}
