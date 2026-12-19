"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { type ChallengeStreamEvent, type LiveEvent, readNdjson } from "@/lib/live";

import { useLiveEvents } from "../use-live-events";
import { accepterDefi, annulerDefi, quitterTournoi, refuserDefi, rejoindreTournoi } from "./actions";
import styles from "./classe.module.css";

type Status = { name: string; online: boolean; playing: boolean };
type Incoming = { id: string; de: { id: string; name: string }; minutes: number; ronde: boolean };
type Outgoing = { to: string; minutes: number; id?: string; abort: AbortController };

const STATUS_POLL_MS = 15_000;

/** Un copain, avec les cadences qu'on peut jouer ensemble et s'il peut jouer maintenant. */
export type Friend = { id: string; clocks: number[]; available: boolean };

/** Sa table dans une ronde lancée par le maître. */
export type RoundCard = {
  eventId: string;
  minutes: number;
  color: "white" | "black" | null;
  opponent: { id: string; name: string } | null;
  state: "a-jouer" | "en-cours" | "finie";
  gameId: string | null;
};

/** Un tournoi suisse ouvert à un de ses groupes. */
export type SwissCard = { eventId: string; name: string; minutes: number; when: string; joined: boolean };

export function ClasseLive({
  friends,
  canPlayNow,
  windows,
  refreshMs,
  rounds,
  swiss,
  initialPick,
}: {
  friends: Friend[];
  canPlayNow: boolean;
  windows: string[];
  refreshMs: number;
  rounds: RoundCard[];
  swiss: SwissCard[];
  /** Copain dont le choix du temps est déjà ouvert (« Rejouer » en fin de partie). */
  initialPick: string | null;
}) {
  const router = useRouter();
  // Clé stable : un nouveau rendu serveur ne relance pas la lecture des statuts.
  const idsKey = friends.map((f) => f.id).join(",");
  const friendIds = useMemo(() => (idsKey ? idsKey.split(",") : []), [idsKey]);

  // Les règles (horaires) sont calculées côté serveur : on redemande la page de temps en temps.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [router, refreshMs]);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [picking, setPicking] = useState<string | null>(initialPick);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nameOf = useCallback((id: string) => statuses[id]?.name ?? id, [statuses]);
  const goToGame = useCallback((gameId: string) => router.push(`/partie/${gameId}`), [router]);
  const outgoingRef = useRef(outgoing);
  useEffect(() => {
    outgoingRef.current = outgoing;
  }, [outgoing]);

  // ---------- Flux d'événements (défis reçus, débuts de partie) ----------
  const live = useLiveEvents(
    useCallback(
      (ev: LiveEvent) => {
        switch (ev.type) {
          case "defi-recu":
            setIncoming((list) =>
              list.some((c) => c.id === ev.id)
                ? list
                : [...list, { id: ev.id, de: ev.de, minutes: ev.minutes, ronde: ev.ronde }],
            );
            break;
          case "defi-fini":
            setIncoming((list) => list.filter((c) => c.id !== ev.id));
            break;
          case "partie":
            goToGame(ev.gameId);
            break;
        }
      },
      [goToGame],
    ),
  );

  // ---------- Statuts des copains ----------
  useEffect(() => {
    if (friendIds.length === 0) return;
    let stopped = false;
    async function poll() {
      try {
        const res = await fetch("/api/copains/statuts", { cache: "no-store" });
        if (!res.ok) return;
        const list = (await res.json()) as ({ id: string } & Status)[];
        if (!stopped) setStatuses(Object.fromEntries(list.map((s) => [s.id, s])));
      } catch {
        // on réessaiera au prochain tour
      }
    }
    void poll();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, STATUS_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [friendIds]);

  // Si l'élève quitte la page en attendant, le défi est abandonné.
  useEffect(() => () => outgoingRef.current?.abort.abort(), []);

  // ---------- Actions ----------
  /** Défi à un copain, ou défi de ronde (`ronde` : l'adversaire et la cadence viennent de la table). */
  async function challenge(friendId: string, minutes: number, ronde?: string) {
    setPicking(null);
    setNotice(null);
    const abort = new AbortController();
    setOutgoing({ to: friendId, minutes, abort });
    let gameId: string | undefined;
    let createdId: string | undefined;
    try {
      const res = await fetch("/api/defi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ronde ? { ronde } : { adversaire: friendId, minutes }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        setNotice("Tu ne peux pas défier ce copain maintenant.");
      } else {
        for await (const ev of readNdjson<ChallengeStreamEvent>(res.body)) {
          if (ev.type === "defi-cree") {
            createdId = ev.id;
            setOutgoing((o) => (o && o.abort === abort ? { ...o, id: ev.id } : o));
          } else if (ev.type === "defi-fin") {
            if (ev.etat === "accepte") gameId = createdId;
            else if (ev.etat === "refuse") setNotice(`${nameOf(friendId)} ne peut pas jouer maintenant.`);
            else if (ev.etat === "expire") setNotice(`${nameOf(friendId)} n'a pas répondu.`);
          } else if (ev.type === "erreur") {
            setNotice(ev.message);
          }
        }
      }
    } catch {
      // annulé par l'élève
    }
    setOutgoing((o) => (o && o.abort === abort ? null : o));
    // L'id de la partie est celui du défi.
    if (gameId) goToGame(gameId);
  }

  async function cancel() {
    const o = outgoing;
    if (!o) return;
    setOutgoing(null);
    o.abort.abort();
    if (o.id) await annulerDefi(o.id);
  }

  async function answer(c: Incoming, yes: boolean) {
    setBusy(true);
    setNotice(null);
    const result = yes ? await accepterDefi(c.id) : await refuserDefi(c.id);
    setBusy(false);
    setIncoming((list) => list.filter((x) => x.id !== c.id));
    if (!result.ok) setNotice(result.message);
    else if (yes) goToGame(c.id);
  }

  const challengeIn = incoming[0];

  return (
    <>
      {challengeIn && (
        <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="defi-titre">
          <div className={styles.dialog}>
            <div className={styles.dialogIcon} aria-hidden>
              ♞
            </div>
            {challengeIn.ronde && <p className={styles.dialogKind}>Ta partie de la ronde</p>}
            <h2 id="defi-titre" className={styles.dialogTitle}>
              {challengeIn.de.name} veut jouer !
            </h2>
            <p className={styles.dialogClock}>{challengeIn.minutes} min</p>
            <div className={styles.dialogActions}>
              <button
                className={styles.yes}
                type="button"
                disabled={busy}
                autoFocus
                onClick={() => answer(challengeIn, true)}
              >
                Oui
              </button>
              <button
                className={styles.secondary}
                type="button"
                disabled={busy}
                onClick={() => answer(challengeIn, false)}
              >
                Pas maintenant
              </button>
            </div>
          </div>
        </div>
      )}

      {outgoing && (
        <div className={styles.waiting} role="status">
          <span>
            Défi envoyé à <strong>{nameOf(outgoing.to)}</strong> ({outgoing.minutes} min). On attend…
          </span>
          <button className={styles.secondary} type="button" onClick={cancel}>
            Annuler
          </button>
        </div>
      )}

      {notice && (
        <p className={styles.note} role="alert">
          {notice}
        </p>
      )}

      {rounds.map((r) => (
        <RoundBanner
          key={r.eventId}
          round={r}
          canSend={!outgoing && live}
          onPlay={() => r.opponent && challenge(r.opponent.id, r.minutes, r.eventId)}
        />
      ))}

      {swiss.map((s) => (
        <SwissBanner key={s.eventId} swiss={s} />
      ))}

      {!canPlayNow && (
        <div className={styles.note} role="status">
          <p>
            <strong>Ce n&apos;est pas l&apos;heure de jouer.</strong>
          </p>
          {windows.length > 0 && <p>Tu peux jouer {windows.join(" ou ")}.</p>}
        </div>
      )}

      <section aria-labelledby="copains">
        <h2 id="copains" className={styles.subtitle}>
          Mes copains
          {!live && <span className={styles.offline}> · connexion…</span>}
        </h2>
        {friends.length === 0 ? (
          <p className={styles.note}>Pas encore de copains. Ton maître va t&apos;ajouter à un groupe.</p>
        ) : (
          <ul className={styles.grid}>
            {friends.map(({ id, clocks, available }) => {
              const s = statuses[id];
              const state = !s ? "inconnu" : s.playing ? "partie" : s.online ? "en-ligne" : "hors-ligne";
              const allowed = canPlayNow && available && clocks.length > 0;
              const canChallenge = allowed && state === "en-ligne" && !outgoing && live;
              return (
                <li key={id} className={styles.friend}>
                  <div className={styles.friendHead}>
                    <span className={styles.avatar} aria-hidden>
                      {nameOf(id).charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <div className={styles.name}>{nameOf(id)}</div>
                      <StatusLabel state={state} />
                      {canPlayNow && !allowed && <div className={styles.offline}>Pas maintenant</div>}
                    </div>
                  </div>
                  {picking === id ? (
                    <div className={styles.clocks} role="group" aria-label="Choisis le temps">
                      {clocks.map((m) => (
                        <button key={m} className={styles.clock} type="button" onClick={() => challenge(id, m)}>
                          {m} min
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      className={styles.challenge}
                      type="button"
                      disabled={!canChallenge}
                      onClick={() => setPicking(id)}
                    >
                      Défier
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function RoundBanner({ round, canSend, onPlay }: { round: RoundCard; canSend: boolean; onPlay: () => void }) {
  const { color, opponent, state, gameId } = round;
  let text: ReactNode;
  let action: ReactNode = null;
  if (!color || !opponent) {
    text = "Pas d'adversaire pour toi cette ronde. Attends la suivante.";
  } else if (state === "finie") {
    text = "Ta partie de la ronde est finie. Bravo !";
  } else if (state === "en-cours" && gameId) {
    text = (
      <>
        Ta partie contre <strong>{opponent.name}</strong> est en cours.
      </>
    );
    action = (
      <Link className={styles.play} href={`/partie/${gameId}`}>
        Reprendre
      </Link>
    );
  } else {
    text = (
      <>
        Tu joues contre <strong>{opponent.name}</strong>, avec les {color === "white" ? "Blancs" : "Noirs"} ·{" "}
        {round.minutes} min.
        {color === "black" && <span> Attends son défi.</span>}
      </>
    );
    if (color === "white") {
      action = (
        <button className={styles.play} type="button" disabled={!canSend} onClick={onPlay}>
          Jouer
        </button>
      );
    }
  }
  return (
    <section className={styles.event} aria-label="Ronde">
      <div className={styles.eventText}>
        <span className={styles.eventKind}>Ronde</span>
        <span>{text}</span>
      </div>
      {action}
    </section>
  );
}

function SwissBanner({ swiss }: { swiss: SwissCard }) {
  const [joined, setJoined] = useState(swiss.joined);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (yes: boolean) =>
    start(async () => {
      setMessage(null);
      const r = yes ? await rejoindreTournoi(swiss.eventId) : await quitterTournoi(swiss.eventId);
      if (r.ok) setJoined(yes);
      else setMessage(r.message);
    });
  return (
    <section className={styles.event} aria-label="Tournoi">
      <div className={styles.eventText}>
        <span className={styles.eventKind}>Tournoi</span>
        <span>
          <strong>{swiss.name}</strong> · {swiss.minutes} min · {swiss.when}
        </span>
        {joined && <span>Tu participes. Garde cette page ouverte : tes parties démarrent toutes seules.</span>}
        {message && <span role="alert">{message}</span>}
      </div>
      <div className={styles.eventActions}>
        {joined ? (
          <button className={styles.secondary} type="button" disabled={pending} onClick={() => run(false)}>
            Je m&apos;arrête
          </button>
        ) : (
          <button className={styles.play} type="button" disabled={pending} onClick={() => run(true)}>
            Participer
          </button>
        )}
      </div>
    </section>
  );
}

function StatusLabel({ state }: { state: "inconnu" | "partie" | "en-ligne" | "hors-ligne" }) {
  // Lisible sans la couleur : forme + texte.
  const [shape, label] =
    state === "en-ligne"
      ? ["●", "En ligne"]
      : state === "partie"
        ? ["■", "En partie"]
        : state === "hors-ligne"
          ? ["○", "Hors ligne"]
          : ["…", ""];
  return (
    <span className={`${styles.status} ${styles[state]}`}>
      <span aria-hidden>{shape}</span> {label}
    </span>
  );
}
