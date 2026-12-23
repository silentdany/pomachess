"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { Icon } from "@/components/icon";
import { Face } from "@/components/piece";
import { type ChallengeStreamEvent, type LiveEvent, readNdjson } from "@/lib/live";
import type { Mood } from "@/lib/pieces";

import { useLiveEvents } from "../use-live-events";
import { accepterDefi, annulerDefi, quitterTournoi, refuserDefi, rejoindreTournoi } from "./actions";
import styles from "./classe.module.css";

type Status = { name: string; online: boolean; playing: boolean };
type Incoming = { id: string; de: { id: string; name: string }; minutes: number; ronde: boolean };
type Outgoing = { to: string; name: string; minutes: number; id?: string; abort: AbortController };
/** Ce que le copain (ou Lichess) a répondu au dernier défi : affiché dans le panneau. */
type Reply = { to: string; title: string; text: string };
type State = "inconnu" | "partie" | "en-ligne" | "hors-ligne";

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
  goal,
}: {
  friends: Friend[];
  canPlayNow: boolean;
  windows: string[];
  refreshMs: number;
  rounds: RoundCard[];
  swiss: SwissCard[];
  /** Copain déjà choisi à l'ouverture (« Rejouer » en fin de partie). */
  initialPick: string | null;
  /** Objectif de la classe, rendu côté serveur, posé sous le panneau. */
  goal: ReactNode;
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
  const [picked, setPicked] = useState<string | null>(initialPick);
  const [minutes, setMinutes] = useState(10);
  const [reply, setReply] = useState<Reply | null>(null);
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
  async function challenge(friendId: string, name: string, minutes: number, ronde?: string) {
    setReply(null);
    setNotice(null);
    const abort = new AbortController();
    const failed = (title: string, text: string) => setReply({ to: friendId, title, text });
    setOutgoing({ to: friendId, name, minutes, abort });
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
        failed("Pas maintenant", "Tu ne peux pas défier ce copain maintenant.");
      } else {
        for await (const ev of readNdjson<ChallengeStreamEvent>(res.body)) {
          if (ev.type === "defi-cree") {
            createdId = ev.id;
            setOutgoing((o) => (o && o.abort === abort ? { ...o, id: ev.id } : o));
          } else if (ev.type === "defi-fin") {
            if (ev.etat === "accepte") gameId = createdId;
            else if (ev.etat === "refuse") failed("Plus tard !", `${name} ne peut pas jouer maintenant.`);
            else if (ev.etat === "expire") failed("Pas de réponse", `${name} n'a pas répondu.`);
          } else if (ev.type === "erreur") {
            failed("Ça n'a pas marché", ev.message);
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
  const stateOf = (id: string): State => {
    const s = statuses[id];
    return !s ? "inconnu" : s.playing ? "partie" : s.online ? "en-ligne" : "hors-ligne";
  };

  // Les copains disponibles d'abord, puis ceux en partie, puis les autres.
  const RANK: Record<State, number> = { "en-ligne": 0, partie: 1, "hors-ligne": 2, inconnu: 3 };
  const ordered = [...friends].sort(
    (a, b) => RANK[stateOf(a.id)] - RANK[stateOf(b.id)] || nameOf(a.id).localeCompare(nameOf(b.id), "fr"),
  );
  const here = friends.filter((f) => stateOf(f.id) === "en-ligne").length;
  const known = friends.some((f) => statuses[f.id]);

  const choose = (id: string) => {
    if (outgoing) return; // un défi à la fois : on l'annule d'abord
    setReply(null);
    setPicked(id);
  };
  const close = () => {
    setReply(null);
    setPicked(null);
  };

  return (
    <>
      {challengeIn && (
        <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="defi-titre">
          <div className={`soleil ${styles.incoming}`}>
            <Face id={challengeIn.de.id} mood="happy" className={styles.incomingFace} />
            <h2 id="defi-titre" className={styles.incomingTitle}>
              {challengeIn.de.name} veut jouer&nbsp;!
            </h2>
            <p className={styles.incomingText}>
              {challengeIn.ronde && "Ta partie de la ronde. "}
              {challengeIn.minutes} minutes chacun.
            </p>
            <div className={styles.incomingActions}>
              <button
                className={`btn btn-primary ${styles.yes}`}
                type="button"
                disabled={busy}
                autoFocus
                onClick={() => answer(challengeIn, true)}
              >
                Oui&nbsp;!
              </button>
              <button
                className={`btn btn-outline ${styles.no}`}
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
          onPlay={() => r.opponent && challenge(r.opponent.id, r.opponent.name, r.minutes, r.eventId)}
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

      <div className={styles.columns}>
        <section aria-labelledby="copains" className={styles.friends}>
          <div className={styles.sectionHead}>
            <h2 id="copains" className={styles.subtitle}>
              Avec qui tu joues&nbsp;?
            </h2>
            {friends.length > 0 && (
              <span className={styles.count}>
                {!live
                  ? "Connexion…"
                  : !known
                    ? ""
                    : here === 0
                      ? "Personne pour l'instant"
                      : here === 1
                        ? "1 copain est là"
                        : `${here} copains sont là`}
              </span>
            )}
          </div>
          {friends.length === 0 ? (
            <div className={styles.empty}>
              <Icon name="users" size={32} />
              <p>Pas encore de copains. Ton maître va t&apos;ajouter à un groupe.</p>
            </div>
          ) : (
            <ul className={styles.grid}>
              {ordered.map(({ id, clocks, available }) => (
                <Mate
                  key={id}
                  id={id}
                  name={nameOf(id)}
                  state={stateOf(id)}
                  blocked={canPlayNow && !(available && clocks.length > 0)}
                  selected={!outgoing && picked === id}
                  onPick={() => choose(id)}
                />
              ))}
              <Fillers count={ordered.length} />
            </ul>
          )}
          <p className={styles.quiet}>Pas de messages ici : on joue, c&apos;est tout.</p>
        </section>

        <aside className={styles.side}>
          {friends.length > 0 || outgoing ? panel() : null}
          {goal}
        </aside>
      </div>
    </>
  );

  /** Le panneau : le copain choisi, le temps, et un seul gros bouton. Sur téléphone, il monte du bas. */
  function panel() {
    const id = outgoing?.to ?? reply?.to ?? picked;
    const friend = friends.find((f) => f.id === id);
    if (!id || (!friend && !outgoing && !reply)) {
      return (
        <section className={`soleil ${styles.panel} ${styles.panelIdle}`} aria-label="Défi">
          <p>Touche un copain pour le défier.</p>
        </section>
      );
    }

    const name = outgoing?.name ?? nameOf(id);
    const state = stateOf(id);
    const clocks = friend?.clocks ?? [];
    const time = clocks.includes(minutes) ? minutes : clocks[0];
    const allowed = canPlayNow && friend?.available === true && time !== undefined;
    const ready = !outgoing && !reply && allowed && state === "en-ligne";

    let mood: Mood = "open";
    let title = name;
    let text: string;
    if (outgoing) {
      mood = "down";
      title = `${name} réfléchit…`;
      text = `Défi envoyé, ${outgoing.minutes} min. On attend sa réponse.`;
    } else if (reply) {
      ({ title, text } = reply);
    } else if (!canPlayNow) {
      mood = "sleep";
      text = "Ce n'est pas l'heure de jouer.";
    } else if (!allowed) {
      mood = "sleep";
      text = "Vous ne pouvez pas jouer ensemble maintenant.";
    } else if (state === "partie") {
      mood = "down";
      text = "Une partie est en cours. Reviens dans un moment.";
    } else if (state === "hors-ligne") {
      mood = "sleep";
      text = "Pas là pour le moment. Choisis une pièce réveillée.";
    } else if (state === "inconnu") {
      text = "On regarde qui est là…";
    } else {
      mood = "happy";
      text = "Une partie de combien de temps ?";
    }

    return (
      <section className={`soleil ${styles.panel}`} aria-label="Défi">
        {!outgoing && (
          <button type="button" className={`btn btn-ghost btn-icon ${styles.panelClose}`} aria-label="Fermer" onClick={close}>
            <Icon name="x" />
          </button>
        )}
        <Face id={id} mood={mood} className={styles.panelFace} />
        <div className={styles.panelText} role="status">
          <h3 className={styles.panelTitle}>{title}</h3>
          <p>{text}</p>
        </div>
        <div className={styles.panelActions}>
          {ready && (
            <>
              <div className={styles.clocks} role="group" aria-label="Choisis le temps">
                {clocks.map((m) => (
                  <button
                    key={m}
                    className={styles.clock}
                    type="button"
                    aria-pressed={m === time}
                    onClick={() => setMinutes(m)}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <button
                className={`btn btn-primary btn-lg btn-block ${styles.challenge}`}
                type="button"
                disabled={!live}
                onClick={() => challenge(id, name, time)}
              >
                Défier
              </button>
            </>
          )}
          {outgoing && (
            <button className="btn btn-outline btn-lg btn-block" type="button" onClick={cancel}>
              Annuler le défi
            </button>
          )}
          {!outgoing && reply && (
            <button className="btn btn-outline btn-lg btn-block" type="button" onClick={() => setReply(null)}>
              D&apos;accord
            </button>
          )}
        </div>
      </section>
    );
  }
}

const MATE: Record<State, { mood: Mood; note: string }> = {
  "en-ligne": { mood: "open", note: "est là" },
  partie: { mood: "down", note: "joue" },
  "hors-ligne": { mood: "sleep", note: "pas là" },
  inconnu: { mood: "open", note: "…" },
};

/** Un copain sur sa case. L'état se lit dans les yeux et dans le mot, jamais dans la couleur seule. */
function Mate({
  id,
  name,
  state,
  blocked,
  selected,
  onPick,
}: {
  id: string;
  name: string;
  state: State;
  blocked: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  const { mood, note } = MATE[state];
  const asleep = blocked || state === "hors-ligne";
  return (
    <li className={styles.square}>
      <button type="button" className={`${styles.mate} ${asleep ? styles.asleep : ""}`} aria-pressed={selected} onClick={onPick}>
        <Face id={id} mood={selected && !asleep ? "happy" : asleep ? "sleep" : mood} className={styles.mateFace} />
        <span className={styles.name}>{name}</span>
        <span className={styles.note}>{blocked ? "Pas maintenant" : note}</span>
      </button>
    </li>
  );
}

/** Cases vides pour finir la dernière rangée, selon le nombre de colonnes à l'écran (5, 4 ou 3). */
function Fillers({ count }: { count: number }) {
  const need = (cols: number) => (cols - (count % cols)) % cols;
  return Array.from({ length: 4 }, (_, i) => (
    <li
      key={i}
      aria-hidden
      className={[
        styles.square,
        i < need(5) ? "" : styles.not5,
        i < need(4) ? "" : styles.not4,
        i < need(3) ? "" : styles.not3,
      ].join(" ")}
    />
  ));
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
