// Génère les icônes PNG à partir de src/app/icon.svg (à relancer si le logo change) :
//   node scripts/icones.mjs
// sharp est déjà installé avec Next.
import { readFileSync } from "node:fs";

import sharp from "sharp";

const svg = readFileSync(new URL("../src/app/icon.svg", import.meta.url));
const CREME = "#F2F5F0";

/** Le logo centré sur un fond crème plein (les systèmes arrondissent eux-mêmes). */
async function icone(file, size, part) {
  const inner = Math.round(size * part);
  const mark = await sharp(svg, { density: 72 * (inner / 64) * 1.2 })
    .resize(inner, inner)
    .png()
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: CREME } })
    .composite([{ input: mark, gravity: "center" }])
    .png()
    .toFile(new URL(file, import.meta.url).pathname);
  console.log(file);
}

await icone("../src/app/apple-icon.png", 180, 0.78);
await icone("../public/icone-192.png", 192, 0.78);
await icone("../public/icone-512.png", 512, 0.78);
// Zone sûre des icônes « maskable » : 80 % du diamètre.
await icone("../public/icone-maskable-512.png", 512, 0.62);
