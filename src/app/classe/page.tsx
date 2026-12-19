import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { signOut } from "@/app/auth/actions";
import { getAccount, getTeamMembers, LichessError, type TeamMember } from "@/lib/lichess";
import { findSchool, type SchoolAccess } from "@/lib/school";
import { getSession } from "@/lib/session";

import styles from "./classe.module.css";

export const metadata: Metadata = { title: "Ma classe" };

// Toute la page dépend de la session : rendu à la requête, rien n'est mis en cache.
export const instant = false;

type State =
  | { kind: "ok"; access: SchoolAccess; members: TeamMember[] }
  | { kind: "liste-privee"; access: SchoolAccess }
  | { kind: "sans-ecole" }
  | { kind: "erreur"; message: string };

/**
 * Membres de l'équipe, ou null si la liste est privée pour ce token.
 * Lichess répond 401 aussi bien pour un token mort que pour une liste privée
 * lue sans `team:read` : on tranche en revérifiant le token avec /api/account.
 */
async function readMembers(teamId: string, token: string): Promise<TeamMember[] | null> {
  try {
    return await getTeamMembers(teamId, token);
  } catch (error) {
    if (!(error instanceof LichessError) || (error.status !== 401 && error.status !== 403)) {
      throw error;
    }
    await getAccount(token); // relance un 401 si le token est vraiment mort
    return null;
  }
}

export default async function MaClasse() {
  const session = await getSession();
  if (!session) redirect("/");

  let state: State;
  let expired = false;
  try {
    const access = await findSchool(session);
    if (!access) {
      state = { kind: "sans-ecole" };
    } else {
      const members = await readMembers(access.school.lichessTeamId, session.token);
      state = members ? { kind: "ok", access, members } : { kind: "liste-privee", access };
    }
  } catch (error) {
    if (!(error instanceof LichessError)) throw error;
    expired = error.unauthorized;
    state = {
      kind: "erreur",
      message: error.rateLimited
        ? "Lichess est occupé. Réessaie dans une minute."
        : "Lichess ne répond pas. Réessaie plus tard.",
    };
  }
  // redirect() hors du try : il fonctionne en lançant une exception.
  if (expired) redirect("/auth/expiree");

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Ma classe</h1>
          {(state.kind === "ok" || state.kind === "liste-privee") && (
            <p className={styles.school}>{state.access.school.name}</p>
          )}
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

      {(state.kind === "ok" || state.kind === "liste-privee") && state.access.staffRole && (
        <p className={styles.note}>Vous êtes maître de cette école. L&apos;espace maître arrive bientôt.</p>
      )}

      {state.kind === "liste-privee" && (
        <p className={styles.note}>
          {state.access.staffRole
            ? "La liste du club est privée. Entrez par « Espace maître » pour la lire."
            : "Je ne peux pas encore voir les copains du club."}
        </p>
      )}

      {state.kind === "sans-ecole" && (
        <p className={styles.note}>Tu n&apos;es pas encore dans le club de l&apos;école. Demande à ton maître.</p>
      )}

      {state.kind === "erreur" && (
        <p className={styles.note} role="alert">
          {state.message}
        </p>
      )}

      {state.kind === "ok" && (
        <section aria-labelledby="copains">
          <h2 id="copains" className={styles.subtitle}>
            Les copains ({state.members.length})
          </h2>
          <ul className={styles.grid}>
            {state.members.map((m) => (
              <li key={m.id} className={styles.friend}>
                <span className={styles.avatar} aria-hidden>
                  {m.name.charAt(0).toUpperCase()}
                </span>
                <span className={styles.name}>
                  {m.name}
                  {m.id === session.id && <span className={styles.you}> (toi)</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
