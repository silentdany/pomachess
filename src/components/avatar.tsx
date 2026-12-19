/** Teinte stable tirée du pseudo : chaque copain garde sa couleur, partout dans l'appli. */
export function hueOf(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** Pastille ronde avec l'initiale. Texte foncé sur fond pâle : contraste largement au-dessus de 4.5:1. */
export function Avatar({ id, name, size = 44 }: { id: string; name: string; size?: number }) {
  const hue = hueOf(id);
  return (
    <span
      className="avatar"
      aria-hidden
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: `hsl(${hue} 62% 88%)`,
        color: `hsl(${hue} 55% 24%)`,
      }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
