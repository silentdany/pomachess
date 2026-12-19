"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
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
  const pickedFriend = picking ? friends.find((f) => f.id === picking) : undefined;

  // Les copains disponibles d'abord, puis ceux en partie, puis les autres.
  const rank = (id: string) => {
    const s = statuses[id];
    return !s ? 3 : s.online && !s.playing ? 0 : s.playing ? 1 : 2;
  };
  const ordered = [...friends].sort((a, b) => rank(a.id) - rank(b.id) || nameOf(a.id).localeCompare(nameOf(b.id), "fr"));

  return (
    <>
      {challengeIn && (
        <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="defi-titre">
          <div className={`dialog ${styles.incoming}`}>
            <div className={styles.incomingAvatar}>
              <Avatar id={challengeIn.de.id} name={challengeIn.de.name} size={88} />
            </div>
            {challengeIn.ronde && <p className="pill pill-green">Ta partie de la ronde</p>}
            <h2 id="defi-titre" className="dialog-title">
              {challengeIn.de.name} veut jouer !
            </h2>
            <p className="pill pill-accent">
              <Icon name="clock" size={14} /> {challengeIn.minutes} min
            </p>
            <div className="dialog-actions">
              <button
                className="btn btn-accent btn-lg btn-block"
                type="button"
                disabled={busy}
                autoFocus
                onClick={() => answer(challengeIn, true)}
              >
                <Icon name="check" /> Oui
              </button>
              <button
                className="btn btn-ghost btn-block"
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

      {pickedFriend && !outgoing && (
        <div
          className="scrim scrim-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="temps-titre"
          onClick={(e) => e.target === e.currentTarget && setPicking(null)}
        >
          <div className="dialog">
            <Avatar id={pickedFriend.id} name={nameOf(pickedFriend.id)} size={64} />
            <h2 id="temps-titre" className="dialog-title">
              Défier {nameOf(pickedFriend.id)}
            </h2>
            <p className="muted">Combien de temps pour chacun ?</p>
            <div className={styles.clocks} role="group" aria-label="Choisis le temps">
              {pickedFriend.clocks.map((m) => (
                <button key={m} className={styles.clock} type="button" onClick={() => challenge(pickedFriend.id, m)}>
                  <Icon name="clock" size={22} />
                  <span className={styles.clockValue}>{m}</span>
                  <span className={styles.clockUnit}>min</span>
                </button>
              ))}
            </div>
            <button className="btn btn-ghost btn-block" type="button" onClick={() => setPicking(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {outgoing && (
        <div className="scrim scrim-sheet" role="dialog" aria-modal="true" aria-labelledby="attente-titre">
          <div className="dialog">
            <div className={styles.waitingAvatar}>
              <Avatar id={outgoing.to} name={nameOf(outgoing.to)} size={72} />
            </div>
            <h2 id="attente-titre" className="dialog-title" role="status">
              On attend {nameOf(outgoing.to)}…
            </h2>
            <p className="muted">
              Défi envoyé · {outgoing.minutes} min. Dès que {nameOf(outgoing.to)} dit oui, la partie commence.
            </p>
            <button className="btn btn-outline btn-block" type="button" onClick={cancel}>
              Annuler le défi
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="notice notice-accent" role="alert">
          <Icon name="info" />
          <span>{notice}</span>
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
        <div className="notice notice-accent" role="status">
          <Icon name="moon" />
          <div>
            <p>
              <strong>Ce n&apos;est pas l&apos;heure de jouer.</strong>
            </p>
            {windows.length > 0 && <p>Tu peux jouer {windows.join(" ou ")}.</p>}
          </div>
        </div>
      )}

      <section aria-labelledby="copains" className={styles.friends}>
        <div className={styles.sectionHead}>
          <h2 id="copains" className={styles.subtitle}>
            Mes copains
          </h2>
          {!live && (
            <span className="pill">
              <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} /> connexion…
            </span>
          )}
        </div>
        {friends.length === 0 ? (
          <div className={`card ${styles.empty}`}>
            <Icon name="users" size={32} />
            <p>Pas encore de copains. Ton maître va t&apos;ajouter à un groupe.</p>
          </div>
        ) : (
          <ul className={styles.grid}>
            {ordered.map(({ id, clocks, available }) => {
              const s = statuses[id];
              const state = !s ? "inconnu" : s.playing ? "partie" : s.online ? "en-ligne" : "hors-ligne";
              const allowed = canPlayNow && available && clocks.length > 0;
              const canChallenge = allowed && state === "en-ligne" && !outgoing && live;
              return (
                <li key={id} className={`${styles.friend} ${state === "en-ligne" && allowed ? styles.friendReady : ""}`}>
                  <div className={styles.friendAvatar}>
                    <Avatar id={id} name={nameOf(id)} size={56} />
                    {state === "en-ligne" && <span className={styles.onlineDot} aria-hidden />}
                  </div>
                  <div className={styles.name}>{nameOf(id)}</div>
                  <StatusLabel state={state} />
                  {canPlayNow && !allowed && <div className={styles.notNow}>Pas maintenant</div>}
                  <button
                    className={`btn ${canChallenge ? "btn-primary" : "btn-soft"} btn-block ${styles.challenge}`}
                    type="button"
                    disabled={!canChallenge}
                    onClick={() => setPicking(id)}
                  >
                    <Icon name="play" size={18} />
                    Défier
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className={styles.quiet}>Pas de messages ici : on joue, c&apos;est tout.</p>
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
      <Link className="btn btn-accent btn-lg" href={`/partie/${gameId}`}>
        <Icon name="play" /> Reprendre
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
        <button className="btn btn-accent btn-lg" type="button" disabled={!canSend} onClick={onPlay}>
          <Icon name="play" /> Jouer
        </button>
      );
    }
  }
  return (
    <section className={styles.event} aria-label="Ronde">
      <span className={styles.eventIcon}>
        <Icon name="shuffle" size={24} />
      </span>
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
      <span className={styles.eventIcon}>
        <Icon name="trophy" size={24} />
      </span>
      <div className={styles.eventText}>
        <span className={styles.eventKind}>Tournoi</span>
        <span>
          <strong>{swiss.name}</strong> · {swiss.minutes} min · {swiss.when}
        </span>
        {joined && (
          <span className={styles.joined}>
            <Icon name="check" size={16} /> Tu participes. Garde cette page ouverte : tes parties démarrent toutes
            seules.
          </span>
        )}
        {message && <span role="alert">{message}</span>}
      </div>
      {joined ? (
        <button className="btn btn-outline" type="button" disabled={pending} onClick={() => run(false)}>
          Je m&apos;arrête
        </button>
      ) : (
        <button className="btn btn-accent btn-lg" type="button" disabled={pending} onClick={() => run(true)}>
          Participer
        </button>
      )}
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
