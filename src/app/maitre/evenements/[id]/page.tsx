import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { db, schema } from "@/db";
import { formatPoints, type GameOutcome, swissStatus, tableState } from "@/lib/event-logic";
import { type EventRow, getEvent, getEventGroups, getPairings } from "@/lib/events";
import { exportGames, getSwiss, getSwissResults, type SwissInfo, type SwissStanding } from "@/lib/lichess";
import { readClub, requireStaff } from "@/lib/staff";

import { EntrerMaitre } from "../../entrer-maitre";
import { Icon } from "@/components/icon";

import styles from "../../maitre.module.css";
import { ActionButton } from "../../ui";
import { arreterSuisse, lancerRondeSuivante, supprimerEvenement, terminerRonde } from "../actions";
import { STATUS_LABEL } from "../labels";

export const metadata: Metadata = { title: "Événement" };

// Résultats lus en direct sur Lichess : rendu à la requête.
export const instant = false;

export default async function Evenement({ params }: PageProps<"/maitre/evenements/[id]">) {
  const access = await requireStaff();
  if (!access.ok) return <EntrerMaitre />;
  const { ctx } = access;
  const { id } = await params;
  const event = await getEvent(ctx.school.id, id);
  if (!event) notFound();

  const club = await readClub(ctx, false);
  const names = new Map(club.kind === "ok" ? club.members.map((m) => [m.id, m.name]) : []);
  const nameOf = (lichessId: string) => names.get(lichessId) ?? lichessId;

  return (
    <>
      <header className={styles.header}>
        <div>
          <Link href="/maitre/evenements" className={styles.crumb}>
            <Icon name="arrow-left" size={16} /> Événements
          </Link>
          <h1 className={styles.title}>{event.name}</h1>
          <p className={styles.meta}>
            {event.kind === "round" ? "Ronde" : "Tournoi suisse"} · {event.clockMinutes} minutes
          </p>
        </div>
      </header>
      {event.kind === "round" ? (
        <Round event={event} nameOf={nameOf} />
      ) : (
        <Swiss event={event} nameOf={nameOf} timeZone={ctx.school.timezone} />
      )}
    </>
  );
}

async function Round({ event, nameOf }: { event: EventRow; nameOf: (id: string) => string }) {
  const pairings = await getPairings(event.id);
  let games = new Map<string, GameOutcome>();
  let lichessDown = false;
  try {
    games = await exportGames(pairings.flatMap((p) => (p.gameId ? [p.gameId] : [])));
  } catch {
    lichessDown = true;
  }
  const tables = pairings.map((p) => ({ ...p, state: tableState(p.black, p.gameId, p.gameId ? games.get(p.gameId) : undefined) }));
  const played = tables.filter((t) => t.black !== null);
  const finished = played.filter((t) => t.state.kind === "finie").length;

  return (
    <>
      <div className={styles.actions}>
        <span className={event.status === "running" ? "pill pill-accent" : "pill"}>
          {STATUS_LABEL[event.status]}
        </span>
        {event.status === "running" && (
          <ActionButton
            action={terminerRonde.bind(null, event.id)}
            label="Terminer la ronde"
            variant="primary"
            confirm={
              finished < played.length
                ? { question: "Des parties ne sont pas finies. Terminer quand même ?", yes: "Terminer" }
                : undefined
            }
          />
        )}
        <ActionButton
          action={supprimerEvenement.bind(null, event.id)}
          label="Supprimer"
          variant="danger"
          confirm={{ question: "Supprimer cette ronde ?", yes: "Supprimer" }}
        />
      </div>

      <section aria-labelledby="tables" className={styles.card}>
        <div className={styles.cardHead}>
          <h2 id="tables" className={styles.cardTitle}>
            Appariements
          </h2>
          <span className={styles.small}>
            {finished} {finished > 1 ? "parties finies" : "partie finie"} sur {played.length}
          </span>
        </div>
        {lichessDown && (
          <p className={styles.error} role="alert">
            Lichess ne répond pas : résultats indisponibles.
          </p>
        )}
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Table</th>
                <th scope="col">Blancs</th>
                <th scope="col">Noirs</th>
                <th scope="col">Résultat</th>
              </tr>
            </thead>
            <tbody>
              {tables.map((t) => (
                <tr key={t.board}>
                  <th scope="row">{t.board}</th>
                  <td>{nameOf(t.white)}</td>
                  <td>{t.black ? nameOf(t.black) : "—"}</td>
                  <td>
                    <TableResult state={t.state} gameId={t.gameId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.small}>Les résultats se lisent en direct sur Lichess. Rechargez la page pour les voir.</p>
      </section>
    </>
  );
}

function TableResult({ state, gameId }: { state: ReturnType<typeof tableState>; gameId: string | null }) {
  switch (state.kind) {
    case "exempt":
      return <span className={styles.muted}>Exempt</span>;
    case "pas-commencee":
      return <span className={styles.muted}>Pas commencée</span>;
    case "annulee":
      return <span className={styles.muted}>Annulée, à rejouer</span>;
    case "en-cours":
      return (
        <span className="pill pill-green">
          {gameId ? (
            <a href={`https://lichess.org/${gameId}`} target="_blank" rel="noreferrer">
              En cours
            </a>
          ) : (
            "En cours"
          )}
        </span>
      );
    case "finie":
      return (
        <strong>
          {gameId ? (
            <a href={`https://lichess.org/${gameId}`} target="_blank" rel="noreferrer">
              {state.score}
            </a>
          ) : (
            state.score
          )}
        </strong>
      );
  }
}

async function Swiss({
  event,
  nameOf,
  timeZone,
}: {
  event: EventRow;
  nameOf: (id: string) => string;
  timeZone: string;
}) {
  const lichessId = event.lichessId ?? "";
  let info: SwissInfo | null = null;
  let standings: SwissStanding[] = [];
  let lichessDown = false;
  try {
    [info, standings] = await Promise.all([getSwiss(lichessId), getSwissResults(lichessId)]);
  } catch {
    lichessDown = true;
  }
  const groups = await getEventGroups(event.id);

  // Statut suivi depuis Lichess (prévu, en cours, fini).
  let status = event.status;
  if (info && status !== "cancelled" && swissStatus(info.status) !== status) {
    status = swissStatus(info.status);
    await db.update(schema.events).set({ status }).where(eq(schema.events.id, event.id));
  }
  const start = event.startsAt
    ? new Intl.DateTimeFormat("fr-FR", { timeZone, dateStyle: "full", timeStyle: "short" }).format(event.startsAt)
    : null;

  return (
    <>
      <div className={styles.actions}>
        <span className={status === "running" ? "pill pill-accent" : "pill"}>
          {info && status === "running" ? `Ronde ${info.round} sur ${info.nbRounds}` : STATUS_LABEL[status]}
        </span>
        {status === "running" && (
          <ActionButton
            action={lancerRondeSuivante.bind(null, event.id)}
            label="Lancer la ronde suivante"
            variant="primary"
            blocked={
              info && info.nbOngoing > 0
                ? `${info.nbOngoing} ${info.nbOngoing > 1 ? "parties en cours" : "partie en cours"} : attendez la fin.`
                : info && info.round >= info.nbRounds
                  ? "C'était la dernière ronde."
                  : undefined
            }
          />
        )}
        {status !== "finished" && (
          <ActionButton
            action={arreterSuisse.bind(null, event.id)}
            label="Arrêter le tournoi"
            confirm={{ question: "Arrêter le tournoi sur Lichess ?", yes: "Arrêter" }}
          />
        )}
        <ActionButton
          action={supprimerEvenement.bind(null, event.id)}
          label="Supprimer"
          variant="danger"
          confirm={{ question: "Supprimer ce tournoi ?", yes: "Supprimer" }}
        />
      </div>

      {info && (
        <ol className={styles.timeline} aria-label="Rondes du tournoi">
          {Array.from({ length: info.nbRounds }, (_, i) => {
            const n = i + 1;
            const current = status === "running" && n === info.round;
            const past = status === "finished" ? n <= info.round : n < info.round;
            return (
              <li key={n} className={current ? styles.roundNow : past ? styles.roundDone : styles.roundNext}>
                <strong>Ronde {n}</strong>
                <span>{current ? "en cours" : past ? "finie" : status === "finished" ? "non jouée" : "à venir"}</span>
              </li>
            );
          })}
        </ol>
      )}

      {lichessDown && (
        <p className={styles.error} role="alert">
          Lichess ne répond pas. Réessayez dans un moment.
        </p>
      )}

      <div className={styles.columns}>
        <section aria-labelledby="infos" className={`${styles.card} ${styles.wide}`}>
          <h2 id="infos" className={styles.cardTitle}>
            Le tournoi
          </h2>
          <ul className={styles.factList}>
            {start && <li>Début : {start}</li>}
            <li>Groupes : {groups.map((g) => g.name).join(", ") || "—"}</li>
            {info && (
              <>
                <li>
                  {info.nbPlayers} {info.nbPlayers > 1 ? "inscrits" : "inscrit"} · {info.nbRounds} rondes
                </li>
                {info.nbOngoing > 0 && <li>
                    {info.nbOngoing} {info.nbOngoing > 1 ? "parties" : "partie"} en cours
                  </li>}
                {info.nextRoundIn !== null && <li>Prochaine ronde dans {Math.max(0, Math.round(info.nextRoundIn / 60))} min</li>}
              </>
            )}
            <li>
              <a href={`https://lichess.org/swiss/${lichessId}`} target="_blank" rel="noreferrer">
                Voir sur Lichess <Icon name="external" size={14} />
              </a>
            </li>
          </ul>
          <p className={styles.small}>
            Les élèves s&apos;inscrivent depuis « Ma classe ». Leurs parties démarrent toutes seules si l&apos;appli
            est ouverte.
          </p>
        </section>

        <section aria-labelledby="classement" className={`${styles.card} ${styles.narrow}`}>
          <h2 id="classement" className={styles.cardTitle}>
            {status === "finished" ? "Classement" : "Classement provisoire"}
          </h2>
          {standings.length === 0 ? (
            <p className={styles.muted}>Pas encore de classement.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Rang</th>
                  <th scope="col">Joueur</th>
                  <th scope="col">Points</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.rank}</th>
                    <td>{nameOf(s.id) === s.id ? s.name : nameOf(s.id)}</td>
                    <td>{formatPoints(s.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={styles.small}>Visible par les maîtres seulement. Les élèves ne voient pas de classement.</p>
        </section>
      </div>
    </>
  );
}
