// Classes de modules CSS utilisées dans le code mais absentes de la feuille.
// Usage : npm run check:css (échoue si une classe manque).
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("src");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
let bad = 0;
for (const f of walk(root).filter((f) => f.endsWith(".tsx"))) {
  const src = fs.readFileSync(f, "utf8");
  const m = src.match(/import styles from "(.+\.module\.css)"/);
  if (!m) continue;
  const css = fs.readFileSync(path.resolve(path.dirname(f), m[1]), "utf8");
  const defined = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((x) => x[1]));
  const used = new Set([...src.matchAll(/styles\.([a-zA-Z]\w*)/g)].map((x) => x[1]));
  for (const u of used) if (!defined.has(u)) { console.log(path.relative(root, f), "→", u); bad++; }
  // styles[`badge-${x}`] et styles[state] : signalés pour vérification manuelle.
  for (const x of src.matchAll(/styles\[([^\]]+)\]/g)) console.log("  (dynamique)", path.relative(root, f), x[1]);
}
console.log(bad ? `${bad} classe(s) manquante(s)` : "toutes les classes existent");
if (bad) process.exitCode = 1;
