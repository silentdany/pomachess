import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { signOut } from "@/app/auth/actions";
import { schoolGames } from "@/lib/activity";
import { classGames, weekStart } from "@/lib/activity-logic";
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

export default async function MaClasse({ searchParams }: PageProps<"/classe">) {
  const session = await getSession();
  if (!session) redirect("/");
  const { defier } = await searchParams;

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
  // « Rejouer » depuis la fin de partie : on ouvre le choix du temps pour ce copain, s'il est permis.
  const rematch = friends.find((f) => f.id === defier && f.available && f.clocks.length > 0);
  const initialPick = self?.now && rematch ? rematch.id : null;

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
        Tu es <strong>{session.username}</strong> ·{" "}
        <Link href="/mes-parties" className={styles.meLink}>
          Mes parties
        </Link>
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
          initialPick={initialPick}
        />
      )}

      {access && (
        // Lu sur Lichess (en cache quelques minutes) : la page s'affiche sans attendre.
        <Suspense fallback={<GoalCard goal={access.school.weeklyGoal} done={null} mine={null} />}>
          <ClassGoal
            schoolId={access.school.id}
            timeZone={access.school.timezone}
            goal={access.school.weeklyGoal}
            me={session.id}
          />
        </Suspense>
      )}
    </main>
  );
}

/** Objectif commun : parties jouées entre élèves de l'école cette semaine. Pas de classement (règle 5). */
async function ClassGoal({ schoolId, timeZone, goal, me }: { schoolId: string; timeZone: string; goal: number; me: string }) {
  const { done, mine } = await weekProgress(schoolId, timeZone, me);
  return <GoalCard goal={goal} done={done} mine={mine} />;
}

async function weekProgress(schoolId: string, timeZone: string, me: string) {
  const now = Date.now();
  const { students, games } = await schoolGames(schoolId, now);
  const since = weekStart(new Date(now), timeZone).getTime();
  const everyone = new Set(students);
  return {
    done: classGames(games, everyone, since),
    mine: classGames(
      games.filter((g) => g.white === me || g.black === me),
      everyone,
      since,
    ),
  };
}

function GoalCard({ goal, done, mine }: { goal: number; done: number | null; mine: number | null }) {
  const reached = done !== null && done >= goal;
  return (
    <section className={styles.goal} aria-labelledby="objectif">
      <h2 id="objectif" className={styles.subtitle}>
        Objectif de la classe
      </h2>
      <p>
        {goal} {goal > 1 ? "parties" : "partie"} entre copains cette semaine{reached ? " : bravo, c'est gagné !" : "."}
      </p>
      <div
        className={styles.goalBar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={done ?? 0}
        aria-label="Parties jouées par la classe"
      >
        <span style={{ width: `${Math.min(100, ((done ?? 0) / goal) * 100)}%` }} />
      </div>
      <p className={styles.goalText}>
        {done === null ? "On compte les parties…" : `${done} sur ${goal}`}
        {mine !== null && mine > 0 && ` · dont ${mine} ${mine > 1 ? "parties" : "partie"} pour toi`}
      </p>
    </section>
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
