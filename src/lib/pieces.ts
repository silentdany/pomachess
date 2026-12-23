import type { PieceSymbol } from "chess.js";

// Jeu de pièces dessiné pour PomaChess, dans un carré de 100. `y` : hauteur des yeux.
// Les mêmes formes servent au plateau (sans visage, voir scripts/pieces.mjs) et aux élèves (avec).
const ci = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const BASE = "M28 77H72a6 6 0 0 1 6 6v3a5 5 0 0 1 -5 5H27a5 5 0 0 1 -5 -5v-3a6 6 0 0 1 6 -6Z";
export const SHAPE: Record<PieceSymbol, { d: string; det: string; y: number }> = {
  p: {
    d:
      BASE +
      "M37 79C40 68 43 60 43 52H57C57 60 60 68 63 79Z" +
      "M38 47H62a4 4 0 0 1 0 8H38a4 4 0 0 1 0 -8Z" +
      ci(50, 32, 17),
    det: "M40 55H60M30 77H70",
    y: 32,
  },
  r: {
    d: BASE + "M34 79L38 42H62L66 79Z" + "M27 16H38V25H45V16H55V25H62V16H73V38a7 7 0 0 1 -7 7H34a7 7 0 0 1 -7 -7Z",
    det: "M37 50H63M30 77H70",
    y: 35,
  },
  b: {
    d:
      BASE +
      "M37 79C40 70 43 65 43 58H57C57 65 60 70 63 79Z" +
      "M36 54H64a4 4 0 0 1 0 8H36a4 4 0 0 1 0 -8Z" +
      "M50 15C64 25 70 36 67 47Q65 55 57 55H43Q35 55 33 47C30 36 36 25 50 15Z" +
      ci(50, 12, 5),
    det: "M59 27L52 35M39 62H61M30 77H70",
    y: 43,
  },
  q: {
    d:
      BASE +
      "M34 79L40 50H60L66 79Z" +
      "M24 23L38 35L50 17L62 35L76 23L69 54H31Z" +
      ci(24, 21, 5) +
      ci(50, 14, 5) +
      ci(76, 21, 5),
    det: "M36 60H64M30 77H70",
    y: 44,
  },
  k: {
    d:
      BASE +
      "M35 79L40 52H60L65 79Z" +
      "M32 55C20 38 32 27 50 30C68 27 80 38 68 55Z" +
      "M46 7H54V13H60V21H54V31H46V21H40V13H46Z",
    det: "M37 61H63M30 77H70",
    y: 43,
  },
  n: {
    d:
      BASE +
      "M33 79C33 66 45 61 46 51C40 56 33 60 27 57C20 54 20 47 25 41C31 33 36 22 48 18L51 8L60 18C75 24 80 44 74 62C72 69 69 73 69 79Z",
    det: "M66 27C71 37 71 49 67 59M30 77H70",
    y: 35,
  },
};

const KINDS: PieceSymbol[] = ["p", "r", "n", "b", "q", "k"];
const TINTS = [
  "#EE7452",
  "#9B78CC",
  "#F2B33D",
  "#D9563F",
  "#EFA0BB",
  "#5FA8DC",
  "#49AFA0",
  "#6DB65F",
  "#C79A6B",
  "#4C8FE0",
  "#E88FB0",
  "#8CC8EA",
  "#F0C95C",
];
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** Chaque élève garde sa pièce et sa couleur, partout. Un pseudo comme « TourAgile » donne une tour, sinon c'est tiré du pseudo. */
export function look(name: string): { kind: PieceSymbol; tint: string } {
  const id = name.toLowerCase(),
    h = hash(id);
  const named = (
    [
      ["reine", "q"],
      ["dame", "q"],
      ["fou", "b"],
      ["tour", "r"],
      ["cavalier", "n"],
      ["pion", "p"],
      ["roi", "k"],
    ] as const
  ).find(([w]) => id.includes(w));
  return { kind: named?.[1] ?? KINDS[h % 6]!, tint: TINTS[(h >>> 8) % TINTS.length]! };
}

export type Mood = "open" | "down" | "sleep" | "happy";
export function face(name: string, mood: Mood) {
  const { kind, tint } = look(name),
    s = SHAPE[kind],
    n = kind === "n";
  const x = n ? 53 : 50,
    y = s.y,
    l = x - 8,
    r = x + 8,
    dx = n ? -1 : 0.6,
    dy = mood === "down" ? 2.4 : 0;
  const open = mood === "open" || mood === "down";
  return {
    ...s,
    tint,
    eyes: open ? ci(l, y, 5.6) + ci(r, y, 5.6) : "",
    pupils: open ? ci(l + dx, y + dy, 3) + ci(r + dx, y + dy, 3) : "",
    lids:
      mood === "sleep"
        ? `M${l - 5} ${y}q5 4.5 10 0M${r - 5} ${y}q5 4.5 10 0`
        : mood === "happy"
          ? `M${l - 5} ${y + 2}q5 -7 10 0M${r - 5} ${y + 2}q5 -7 10 0`
          : "",
    mouth: mood === "sleep" ? "" : n ? "M27 50q4 3 8 0" : `M${x - 5} ${y + 8.5}q5 4 10 0`,
  };
}
