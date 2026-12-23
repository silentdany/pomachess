"use client";

import "chessground/assets/chessground.base.css";
import "../../partie/[id]/pieces.css";
import "../../partie/[id]/board.css";

import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import { useEffect, useMemo, useRef, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { frenchSan, replaySan, squareIsLight } from "@/lib/chess-position";

import styles from "../mes-parties.module.css";

// Revue coup par coup d'une partie terminée. Plateau en lecture seule, aucune
// évaluation ni suggestion (règle 4).

export function Revue({
  initialFen,
  moves,
  color,
  players,
}: {
  initialFen: string | null;
  moves: string[];
  color: "white" | "black";
  players: Record<"white" | "black", { id: string; name: string }>;
}) {
  const steps = useMemo(() => replaySan(initialFen, moves), [initialFen, moves]);
  const last = steps.length - 1;
  const [ply, setPly] = useState(last);
  const boardEl = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);

  useEffect(() => {
    if (!boardEl.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cg.current = Chessground(boardEl.current, {
      viewOnly: true,
      coordinates: true,
      orientation: color,
      animation: { enabled: !reduced, duration: 280 },
      drawable: { enabled: false },
    });
    return () => cg.current?.destroy();
  }, [color]);

  useEffect(() => {
    const step = steps[ply];
    if (!cg.current || !step) return;
    const custom = new Map<Key, string>();
    for (const sq of step.lastMove ?? []) custom.set(sq, squareIsLight(sq) ? "lm-light" : "lm-dark");
    cg.current.set({
      fen: step.fen,
      // Le trait dit à chessground quel roi est en échec.
      turnColor: step.fen.split(" ")[1] === "w" ? "white" : "black",
      check: step.check,
      highlight: { lastMove: false, check: true, custom },
    });
  }, [steps, ply]);

  // Flèches du clavier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight") setPly((p) => Math.min(last, p + 1));
      else if (e.key === "Home") setPly(0);
      else if (e.key === "End") setPly(last);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  const other = color === "white" ? "black" : "white";
  const current = steps[ply];
  // Coups groupés par deux : 1. e4 e5
  const pairs: { n: number; white?: number; black?: number }[] = [];
  for (let i = 1; i <= last; i++) {
    const n = Math.ceil(i / 2);
    if (i % 2 === 1) pairs.push({ n, white: i });
    else if (pairs.length) pairs[pairs.length - 1].black = i;
    else pairs.push({ n, black: i });
  }

  return (
    <div className={styles.review}>
      <div className={styles.boardColumn}>
        <Player {...players[other]} color={other} />
        <div className={styles.boardFrame}>
          <div ref={boardEl} className={`pomaboard ${styles.board}`} />
        </div>
        <Player {...players[color]} color={color} />
      </div>

      <aside className={styles.side}>
        <p className={styles.position} aria-live="polite">
          {ply === 0
            ? "Position de départ"
            : `Coup ${Math.ceil(ply / 2)} · ${ply % 2 === 1 ? "Blancs" : "Noirs"} : ${frenchSan(current?.san ?? "")}`}
        </p>
        <div className={styles.controls} role="group" aria-label="Avancer ou reculer">
          <button type="button" onClick={() => setPly(0)} disabled={ply === 0} aria-label="Début">
            <Icon name="first" size={22} />
          </button>
          <button type="button" onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0} aria-label="Coup précédent">
            <Icon name="chevron-left" size={26} />
          </button>
          <button
            type="button"
            className={styles.next}
            onClick={() => setPly((p) => Math.min(last, p + 1))}
            disabled={ply === last}
            aria-label="Coup suivant"
          >
            <Icon name="chevron-right" size={26} />
          </button>
          <button type="button" onClick={() => setPly(last)} disabled={ply === last} aria-label="Fin">
            <Icon name="last" size={22} />
          </button>
        </div>
        <p className={styles.keys}>Astuce : les flèches du clavier marchent aussi.</p>
        <ol className={styles.moves}>
          {pairs.map((p) => (
            <li key={p.n}>
              <span className={styles.moveNumber}>{p.n}.</span>
              {[p.white, p.black].map((i, k) =>
                i === undefined ? (
                  <span key={k} />
                ) : (
                  <button
                    key={k}
                    type="button"
                    className={i === ply ? `${styles.move} ${styles.moveCurrent}` : styles.move}
                    aria-current={i === ply ? "step" : undefined}
                    onClick={() => setPly(i)}
                  >
                    {frenchSan(steps[i]?.san ?? "")}
                  </button>
                ),
              )}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

function Player({ id, name, color }: { id: string; name: string; color: "white" | "black" }) {
  return (
    <p className={styles.player}>
      <Avatar id={id} name={name} size={36} />
      {name}
      <span className={styles.playerColor}>{color === "white" ? "Blancs" : "Noirs"}</span>
    </p>
  );
}
