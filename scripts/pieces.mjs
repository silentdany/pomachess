// Génère src/app/partie/[id]/pieces.css, les pièces du plateau (chessground), à partir de
// src/lib/pieces.ts. À relancer si les formes changent :
//   node scripts/pieces.mjs
import { writeFileSync } from "node:fs";

import { SHAPE } from "../src/lib/pieces.ts";

const ROLES = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" };
const COLORS = {
  white: { line: "#12251C", fill: "#FFFDF5", detail: "#8B9A90" },
  black: { line: "#0B1611", fill: "#2B3D34", detail: "#7D9387" },
};

let css = "/* Généré par scripts/pieces.mjs. Ne pas modifier à la main. */\n";
for (const [color, c] of Object.entries(COLORS)) {
  for (const [type, role] of Object.entries(ROLES)) {
    const s = SHAPE[type];
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 110 110">` +
      `<path d="${s.d}" fill="none" stroke="${c.line}" stroke-width="7" stroke-linejoin="round"/>` +
      `<path d="${s.d}" fill="${c.fill}"/>` +
      `<path d="${s.det}" fill="none" stroke="${c.detail}" stroke-width="3.5" stroke-linecap="round"/></svg>`;
    css += `.pomaboard piece.${role}.${color} {\n  background-image: url("data:image/svg+xml,${encodeURIComponent(svg)}");\n}\n`;
  }
}
writeFileSync(new URL("../src/app/partie/[id]/pieces.css", import.meta.url), css);
console.log("pieces.css");
