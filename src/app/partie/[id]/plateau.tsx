"use client";

import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.cburnett.css";
import "./board.css";

import type { Square } from "chess.js";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Icon, type IconName } from "@/components/icon";
import { frenchSan, legalDests, needsPromotion, replay, squareIsLight } from "@/lib/chess-position";
import { type Color, type GameEvent, readNdjson } from "@/lib/live";

import { useLiveEvents } from "../../use-live-events";
import { abandonner, annulerPartie, jouerCoup, nulle, reclamerVictoire } from "./actions";
import styles from "./partie.module.css";

type Info = Extract<GameEvent, { type: "partie" }>;
type State = Extract<GameEvent, { type: "etat" }>;
type Gone = { claimWinInSeconds: number | null; at: number };

const PLAYING = new Set(["created", "started"]);
const PROMOTIONS = [
  { role: "q", label: "Dame", icon: "♛" },
  { role: "r", label: "Tour", icon: "♜" },
  { role: "b", label: "Fou", icon: "♝" },
  { role: "n", label: "Cavalier", icon: "♞" },
] as const;

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

type Result = { kind: "gagnee" | "perdue" | "nulle" | "annulee"; title: string; detail: string };

function resultText(state: State, me: Color, opponent: string): Result {
  const reasons: Record<string, string> = {
    mate: "Échec et mat.",
    resign: "Abandon.",
    outoftime: "Temps écoulé.",
    timeout: "Un joueur est parti.",
    stalemate: "Pat.",
    draw: "Nulle acceptée.",
    insufficientMaterialClaim: "Pas assez de pièces pour gagner.",
  };
  const detail = reasons[state.status] ?? "";
  if (state.status === "aborted" || state.status === "noStart") {
    return { kind: "annulee", title: "Partie annulée", detail: "Personne n'a perdu." };
  }
  if (!state.winner) return { kind: "nulle", title: "Partie nulle", detail: `${detail} Bien joué tous les deux !` };
  if (state.winner === me) return { kind: "gagnee", title: "Tu as gagné !", detail: `${detail} Bravo !` };
  // Message doux : on retient l'effort, pas la défaite.
  return {
    kind: "perdue",
    title: "Pas cette fois",
    detail: `${detail} Chaque partie te fait progresser. Merci d'avoir joué contre ${opponent} !`,
  };
}

/** Petite fête de victoire : des pièces qui tombent. Coupée si l'appareil demande moins d'animations (CSS). */
const PARTY = ["♔", "♕", "♖", "♗", "♘", "★", "♔", "♕", "★", "♘", "♗", "★"];

function Party() {
  return (
    <div className={styles.party} aria-hidden>
      {PARTY.map((p, i) => (
        <span key={i} style={{ left: `${(i * 83) % 100}%`, animationDelay: `${(i % 6) * 0.25}s` }}>
          {p}
        </span>
      ))}
    </div>
  );
}

export function Plateau({ gameId }: { gameId: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [moves, setMoves] = useState<string[]>([]);
  const [gone, setGone] = useState<Gone | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [lost, setLost] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [resultOpen, setResultOpen] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  const stateRef = useRef<State | null>(null);
  const boardEl = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);

  // Le flux d'événements reste ouvert pendant la partie : il refuse les défis hors périmètre.
  useLiveEvents(useCallback(() => {}, []));

  // ---------- Relais de la partie ----------
  useEffect(() => {
    let stopped = false;
    let refused = false;
    let current: AbortController | null = null;
    let retry: number | undefined;

    async function connect() {
      current = new AbortController();
      let raison = "erreur";
      try {
        const res = await fetch(`/api/partie/${gameId}/flux`, { signal: current.signal, cache: "no-store" });
        if (res.status === 401) raison = "expiree";
        else if (res.ok && res.body) {
          for await (const ev of readNdjson<GameEvent>(res.body)) {
            switch (ev.type) {
              case "partie":
                setInfo(ev);
                setLost(false);
                break;
              case "etat":
                stateRef.current = ev;
                setState(ev);
                setMoves(ev.moves);
                setReceivedAt(Date.now());
                break;
              case "adversaire-parti":
                setGone(ev.gone ? { claimWinInSeconds: ev.claimWinInSeconds, at: Date.now() } : null);
                break;
              case "interdit":
                refused = true;
                setForbidden(true);
                break;
              case "fin":
                raison = ev.raison;
                break;
            }
          }
        }
      } catch {
        // coupure réseau ou arrêt volontaire
      }
      if (stopped) return;
      if (raison === "expiree") {
        window.location.href = new URL("/auth/expiree", window.location.origin).href;
        return;
      }
      // Lichess ferme le flux à la fin de la partie. Si elle est encore en cours, c'est une coupure.
      const stillPlaying = stateRef.current === null || PLAYING.has(stateRef.current.status);
      if (raison === "terminee" && (refused || !stillPlaying)) return;
      setLost(true);
      retry = window.setTimeout(connect, raison === "renouveler" ? 0 : 3_000);
    }

    void connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      current?.abort();
    };
  }, [gameId]);

  // ---------- Position ----------
  const position = useMemo(() => (info ? replay(info.initialFen, moves) : null), [info, moves]);
  const playing = state ? PLAYING.has(state.status) : false;
  const turn: Color | null = position ? (position.chess.turn() === "w" ? "white" : "black") : null;
  const myTurn = playing && info !== null && turn === info.color;
  const opponent = info ? (info.color === "white" ? info.black : info.white) : null;
  const opponentColor: Color | null = info ? (info.color === "white" ? "black" : "white") : null;

  // ---------- Jouer un coup ----------
  const play = useCallback(
    async (uci: string) => {
      setNotice(null);
      setMoves((m) => [...m, uci]); // affichage immédiat, confirmé par le flux
      const result = await jouerCoup(gameId, uci);
      if (!result.ok) {
        setMoves(stateRef.current?.moves ?? []);
        setNotice(result.message === "Ça n'a pas marché." ? "Ce coup n'est pas passé. Rejoue." : result.message);
      }
    },
    [gameId],
  );

  const onUserMove = useRef<(from: Key, to: Key) => void>(() => {});
  useEffect(() => {
    onUserMove.current = (from, to) => {
      if (!position) return;
      if (needsPromotion(position.chess, from as Square, to as Square)) {
        setPromo({ from: from as Square, to: to as Square });
      } else {
        void play(`${from}${to}`);
      }
    };
  }, [position, play]);

  // ---------- Chessground ----------
  useEffect(() => {
    if (!boardEl.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cg.current = Chessground(boardEl.current, {
      coordinates: true,
      animation: { enabled: !reduced, duration: 200 },
      highlight: { lastMove: false, check: true },
      premovable: { enabled: false },
      drawable: { enabled: false },
      draggable: { showGhost: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => onUserMove.current(o, d) } },
    });
    // Chessground garde la position du plateau en mémoire et ne la relit qu'au défilement ou
    // quand le plateau change de taille. Si la page bouge autour (bandeau, avis, barre qui
    // apparaît), on lui fait relire sa position, sinon les clics tombent à côté.
    const page = boardEl.current.closest(`.${styles.layout}`) ?? document.body;
    const observer = new ResizeObserver(() => cg.current?.state.dom.bounds.clear());
    observer.observe(page);
    return () => {
      observer.disconnect();
      cg.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!cg.current || !position || !info) return;
    const custom = new Map<Key, string>();
    for (const sq of position.lastMove ?? []) custom.set(sq, squareIsLight(sq) ? "lm-light" : "lm-dark");
    cg.current.state.dom.bounds.clear();
    cg.current.set({
      fen: position.chess.fen(),
      orientation: info.color,
      turnColor: turn ?? "white",
      check: position.chess.inCheck(),
      highlight: { lastMove: false, check: true, custom },
      movable: {
        color: myTurn && !promo ? info.color : undefined,
        dests: myTurn && !promo ? (legalDests(position.chess) as Map<Key, Key[]>) : new Map(),
      },
    });
  }, [position, info, turn, myTurn, promo]);

  // ---------- Pendules ----------
  const clockRunning = playing && (state?.moves.length ?? 0) >= 2;
  useEffect(() => {
    if (!clockRunning && !gone) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [clockRunning, gone]);

  function clockOf(color: Color): number {
    if (!state) return 0;
    const base = color === "white" ? state.wtime : state.btime;
    const serverTurn = state.moves.length % 2 === 0 ? "white" : "black";
    return clockRunning && serverTurn === color ? base - (now - receivedAt) : base;
  }

  // ---------- Actions ----------
  async function act(run: () => Promise<{ ok: boolean; message?: string }>) {
    setNotice(null);
    const r = await run();
    if (!r.ok && r.message) setNotice(r.message);
  }

  const canAbort = (state?.moves.length ?? 0) < 2;
  const claimIn =
    gone?.claimWinInSeconds != null ? Math.max(0, gone.claimWinInSeconds - Math.floor((now - gone.at) / 1000)) : null;

  if (forbidden) {
    return (
      <div className={styles.center}>
        <div className={`card ${styles.forbidden}`}>
          <Icon name="info" size={32} />
          <p>Cette partie ne se joue pas ici.</p>
          <Link className="btn btn-primary" href="/classe">
            <Icon name="arrow-left" /> Retour à ma classe
          </Link>
        </div>
      </div>
    );
  }

  const result = state && info && opponent && !playing ? resultText(state, info.color, opponent.name) : null;
  const me = info ? (info.color === "white" ? info.white : info.black) : null;
  const endActions = result && (
    <div className={styles.endActions}>
      {opponent && (
        <Link className="btn btn-accent btn-lg btn-block" href={`/classe?defier=${encodeURIComponent(opponent.id)}`}>
          <Icon name="play" /> Rejouer
        </Link>
      )}
      {result.kind !== "annulee" && (state?.moves.length ?? 0) > 0 && (
        <Link className="btn btn-soft btn-block" href={`/mes-parties/${gameId}`}>
          <Icon name="history" /> Revoir la partie
        </Link>
      )}
      <Link className="btn btn-ghost btn-block" href="/classe">
        Ma classe
      </Link>
    </div>
  );

  return (
    <div className={styles.layout}>
      <Link href="/classe" className={`btn btn-ghost ${styles.back}`}>
        <Icon name="arrow-left" /> Ma classe
      </Link>

      <div className={styles.boardColumn}>
        {/* Les barres gardent leur place avant l'arrivée de la partie : le plateau ne bouge pas. */}
        {info && opponent && opponentColor ? (
          <PlayerBar
            id={opponent.id}
            name={opponent.name}
            color={opponentColor}
            clock={info.clock ? clockOf(opponentColor) : null}
            active={playing && turn === opponentColor}
          />
        ) : (
          <div className={styles.player} aria-hidden />
        )}
        <div className={styles.boardWrap}>
          <div ref={boardEl} className={`pomaboard ${styles.board}`} />
          {promo && (
            <div className={styles.promo} role="dialog" aria-label="Choisis ta pièce">
              <p className={styles.promoTitle}>Choisis ta pièce</p>
              <div className={styles.promoGrid}>
                {PROMOTIONS.map((p) => (
                  <button
                    key={p.role}
                    type="button"
                    className={styles.promoButton}
                    onClick={() => {
                      const { from, to } = promo;
                      setPromo(null);
                      void play(`${from}${to}${p.role}`);
                    }}
                  >
                    <span aria-hidden className={styles.promoIcon}>
                      {p.icon}
                    </span>
                    {p.label}
                  </button>
                ))}
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setPromo(null)}>
                Retour
              </button>
            </div>
          )}
        </div>
        {info && me ? (
          <PlayerBar
            id={me.id}
            name="Toi"
            color={info.color}
            clock={info.clock ? clockOf(info.color) : null}
            active={playing && turn === info.color}
          />
        ) : (
          <div className={styles.player} aria-hidden />
        )}
      </div>

      <aside className={styles.side}>
        {!info && !lost && (
          <p className="notice">
            <span className="spinner" /> Chargement de la partie…
          </p>
        )}
        {lost && playing && (
          <p className="notice notice-accent">
            <span className="spinner" /> Connexion perdue. On reconnecte…
          </p>
        )}

        {result ? (
          <div className={`card ${styles.resultSmall}`} role="status">
            <ResultBadge kind={result.kind} size={48} />
            <div>
              <h1 className={styles.resultSmallTitle}>{result.title}</h1>
              {result.detail && <p className="small">{result.detail.trim()}</p>}
            </div>
            {endActions}
          </div>
        ) : (
          info &&
          opponent && (
            <>
              <div className={`${styles.turn} ${myTurn ? styles.turnMine : ""}`} aria-live="polite">
                <span className={styles.turnDot} aria-hidden />
                {myTurn ? "À toi de jouer !" : `À ${opponent.name} de jouer`}
              </div>

              <div className={`card ${styles.lastMove}`}>
                <span className="eyebrow">Dernier coup</span>
                <span className={styles.lastMoveValue}>
                  {position?.lastSan ? frenchSan(position.lastSan) : "Aucun coup joué."}
                </span>
              </div>

              {state?.drawOffer === opponentColor && (
                <div className={`card ${styles.offer}`} role="alert">
                  <p>
                    <Icon name="handshake" /> <strong>{opponent.name}</strong> propose la nulle.
                  </p>
                  <div className={styles.row}>
                    <button className="btn btn-primary" type="button" onClick={() => act(() => nulle(gameId, "yes"))}>
                      <Icon name="check" /> Accepter
                    </button>
                    <button className="btn btn-outline" type="button" onClick={() => act(() => nulle(gameId, "no"))}>
                      Non
                    </button>
                  </div>
                </div>
              )}
              {state?.drawOffer === info.color && (
                <p className="notice">
                  <span className="spinner" /> Nulle proposée. On attend…
                </p>
              )}

              {gone && (
                <div className={`card ${styles.offer}`} role="status">
                  <p>
                    <strong>{opponent.name}</strong> a quitté la partie.
                  </p>
                  {claimIn !== null &&
                    (claimIn > 0 ? (
                      <p>Tu pourras gagner dans {claimIn} s s&apos;il ne revient pas.</p>
                    ) : (
                      <button
                        className="btn btn-accent btn-lg"
                        type="button"
                        onClick={() => act(() => reclamerVictoire(gameId))}
                      >
                        <Icon name="trophy" /> Gagner la partie
                      </button>
                    ))}
                </div>
              )}

              {notice && (
                <p className="notice notice-accent" role="alert">
                  <Icon name="info" />
                  <span>{notice}</span>
                </p>
              )}

              <div className={styles.actions}>
                {!canAbort && (
                  <button
                    className="btn btn-outline"
                    type="button"
                    disabled={state?.drawOffer === info.color}
                    onClick={() => act(() => nulle(gameId, "yes"))}
                  >
                    <Icon name="handshake" /> Proposer nulle
                  </button>
                )}
                <button className="btn btn-outline" type="button" onClick={() => setConfirmResign(true)}>
                  <Icon name={canAbort ? "undo" : "flag"} />
                  {canAbort ? "Annuler la partie" : "Abandonner"}
                </button>
              </div>
              <p className={styles.quiet}>Pas de messages pendant les parties.</p>
            </>
          )
        )}
      </aside>

      {result && resultOpen && (
        <div
          className="scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resultat-titre"
          onClick={(e) => e.target === e.currentTarget && setResultOpen(false)}
        >
          <div className={`dialog ${styles.result} ${styles[result.kind]}`}>
            {result.kind === "gagnee" && <Party />}
            <ResultBadge kind={result.kind} size={96} />
            <h2 id="resultat-titre" className={styles.resultTitle}>
              {result.title}
            </h2>
            {result.detail && <p className={styles.resultDetail}>{result.detail.trim()}</p>}
            {endActions}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResultOpen(false)}>
              Voir le plateau
            </button>
          </div>
        </div>
      )}

      {confirmResign && (
        <div className="scrim scrim-sheet" role="dialog" aria-modal="true" aria-labelledby="confirm-titre">
          <div className="dialog">
            <span className={styles.confirmIcon}>
              <Icon name={canAbort ? "undo" : "flag"} size={28} />
            </span>
            <h2 id="confirm-titre" className="dialog-title">
              {canAbort ? "Annuler la partie ?" : "Abandonner la partie ?"}
            </h2>
            {!canAbort && <p className="muted">Tu perdras cette partie.</p>}
            <div className="dialog-actions">
              <button className="btn btn-primary btn-lg btn-block" type="button" autoFocus onClick={() => setConfirmResign(false)}>
                Non, je continue
              </button>
              <button
                className="btn btn-danger-soft btn-block"
                type="button"
                onClick={() => {
                  setConfirmResign(false);
                  void act(() => (canAbort ? annulerPartie(gameId) : abandonner(gameId)));
                }}
              >
                Oui
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const BADGES: Record<Result["kind"], IconName> = {
  gagnee: "trophy",
  perdue: "sprout",
  nulle: "handshake",
  annulee: "undo",
};

function ResultBadge({ kind, size }: { kind: Result["kind"]; size: number }) {
  return (
    <span className={`${styles.badge} ${styles[`badge-${kind}`]}`} style={{ width: size, height: size }}>
      <Icon name={BADGES[kind]} size={Math.round(size * 0.5)} />
    </span>
  );
}

function PlayerBar({
  id,
  name,
  color,
  clock,
  active,
}: {
  id: string;
  name: string;
  color: Color;
  clock: number | null;
  active: boolean;
}) {
  const low = clock !== null && clock < 30_000;
  return (
    <div className={styles.player}>
      <Avatar id={id} name={name === "Toi" ? id : name} size={40} />
      <span className={styles.playerName}>
        <span className={styles.playerLabel}>{name}</span>
        <span className={styles.playerColor}>
          <span className={`${styles.colorDot} ${styles[color]}`} aria-hidden />
          {color === "white" ? "Blancs" : "Noirs"}
        </span>
      </span>
      {clock !== null && (
        <span
          className={`${styles.clock} ${active ? styles.clockActive : ""} ${active && low ? styles.clockLow : ""}`}
          aria-label={`Pendule de ${name}`}
        >
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
}
