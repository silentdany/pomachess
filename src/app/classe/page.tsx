import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/auth/actions";
import { type GameOutcome, tableState } from "@/lib/event-logic";
import { studentEvents } from "@/lib/events";
import { exportGames, getStatuses, getSwissResults } from "@/lib/lichess";
import { clocksWith, getPerimeter } from "@/lib/perimeter";
import { findSchool } from "@/lib/school";
import { getSession } from "@/lib/session";

import { ClasseLive, type RoundCard, type SwissCard } from "./classe-live";
import styles from "./classe.module.css";

export const metadata: Metadata = { title: "Ma classe" };

// Toute la page dépend de la session : rendu à la requête, rien n'est mis en cache.
export const instant = false;

export default async function MaClasse() {
  const session = await getSession();
  if (!session) redirect("/");

  const [access, perimeter, events] = await Promise.all([
    findSchool(session),
    getPerimeter(session.id),
    studentEvents(session.id),
  ]);
  const { self } = perimeter;
  const { rounds, swiss } = await eventCards(session.id, events, access?.school.timezone ?? "Europe/Paris");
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
          rounds={rounds}
          swiss={swiss}
        />
      )}
    </main>
  );
}

/**
 * Bandeaux de ronde et de tournoi. Lichess est lu en direct : état des parties de
 * ronde, noms des adversaires, et inscrits des tournois. Si Lichess ne répond pas,
 * on affiche quand même les bandeaux (« à jouer », pas encore inscrit).
 */
async function eventCards(
  me: string,
  events: Awaited<ReturnType<typeof studentEvents>>,
  timeZone: string,
): Promise<{ rounds: RoundCard[]; swiss: SwissCard[] }> {
  const gameIds = events.rounds.flatMap((r) => (r.gameId ? [r.gameId] : []));
  const opponents = events.rounds.flatMap((r) => (r.opponent ? [r.opponent] : []));
  const [games, statuses, joined] = await Promise.all([
    exportGames(gameIds).catch(() => new Map<string, GameOutcome>()),
    getStatuses(opponents).catch(() => []),
    Promise.all(
      events.swiss.map((s) =>
        getSwissResults(s.lichessId)
          .then((list) => list.some((p) => p.id === me))
          .catch(() => false),
      ),
    ),
  ]);
  const names = new Map(statuses.map((s) => [s.id, s.name]));
  const when = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    rounds: events.rounds.map((r) => {
      const game = r.gameId ? games.get(r.gameId) : undefined;
      const table = tableState(r.opponent, r.gameId, game);
      return {
        eventId: r.eventId,
        minutes: r.minutes,
        color: r.color,
        opponent: r.opponent ? { id: r.opponent, name: names.get(r.opponent) ?? r.opponent } : null,
        // Défi refusé ou expiré : pas de partie chez Lichess, la table reste à jouer.
        state: table.kind === "finie" ? "finie" : table.kind === "en-cours" && game ? "en-cours" : "a-jouer",
        gameId: r.gameId,
      };
    }),
    swiss: events.swiss.map((s, i) => ({
      eventId: s.eventId,
      name: s.name,
      minutes: s.minutes,
      when: s.status === "running" ? "en cours" : s.startsAt ? `début ${when.format(s.startsAt)}` : "bientôt",
      joined: joined[i],
    })),
  };
}
