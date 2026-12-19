import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { signOut } from "@/app/auth/actions";
import { getAccount, getTeamMembers, LichessError, type TeamMember } from "@/lib/lichess";
import { getPerimeter } from "@/lib/perimeter";
import { findSchool } from "@/lib/school";
import { getSession } from "@/lib/session";

import { ClasseLive } from "./classe-live";
import styles from "./classe.module.css";

export const metadata: Metadata = { title: "Ma classe" };

// Toute la page dépend de la session : rendu à la requête, rien n'est mis en cache.
export const instant = false;

type Roster = { kind: "ok"; members: TeamMember[] } | { kind: "privee" } | { kind: "erreur"; message: string };

/**
 * Roster du club Lichess, pour le maître seulement. Lichess répond 401 aussi bien
 * pour un token mort que pour une liste privée lue sans `team:read` : on tranche
 * en revérifiant le token avec /api/account (qui relance un 401 s'il est mort).
 */
async function readRoster(teamId: string, token: string): Promise<Roster> {
  try {
    return { kind: "ok", members: await getTeamMembers(teamId, token) };
  } catch (error) {
    if (!(error instanceof LichessError)) throw error;
    if (error.status === 401 || error.status === 403) {
      await getAccount(token);
      return { kind: "privee" };
    }
    return {
      kind: "erreur",
      message: error.rateLimited ? "Lichess est occupé. Réessayez dans une minute." : "Lichess ne répond pas.",
    };
  }
}

export default async function MaClasse() {
  const session = await getSession();
  if (!session) redirect("/");

  const [access, perimeter] = await Promise.all([findSchool(session), getPerimeter(session.id)]);

  let roster: Roster | null = null;
  let expired = false;
  if (access?.staffRole) {
    try {
      roster = await readRoster(access.school.lichessTeamId, session.token);
    } catch (error) {
      if (!(error instanceof LichessError && error.unauthorized)) throw error;
      expired = true;
    }
  }
  // redirect() hors du try : il fonctionne en lançant une exception.
  if (expired) redirect("/auth/expiree");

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

      {!access && (
        <p className={styles.note}>Tu n&apos;es pas encore dans un groupe de l&apos;école. Demande à ton maître.</p>
      )}

      {access && perimeter.selfPaused && (
        <p className={styles.note}>Les parties sont en pause pour toi. Demande à ton maître.</p>
      )}

      {access && !perimeter.selfPaused && (
        <ClasseLive friendIds={[...perimeter.friends.keys()].sort()} clocks={perimeter.clocks} />
      )}

      {access?.staffRole && roster && (
        <section aria-labelledby="club" className={styles.staffSection}>
          <h2 id="club" className={styles.subtitle}>
            Club Lichess (vue maître)
          </h2>
          {roster.kind === "privee" && (
            <p className={styles.note}>La liste du club est privée. Entrez par « Espace maître » pour la lire.</p>
          )}
          {roster.kind === "erreur" && (
            <p className={styles.note} role="alert">
              {roster.message}
            </p>
          )}
          {roster.kind === "ok" && (
            <ul className={styles.roster}>
              {roster.members.map((m) => (
                <li key={m.id}>
                  {m.name}
                  {m.id === session.id && <span className={styles.you}> (vous)</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
