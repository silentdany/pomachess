import { face, type Mood, SHAPE } from "@/lib/pieces";

const INK = "#12251C";

export type PieceType = keyof typeof SHAPE;

/** Le personnage d'un élève : une pièce avec un visage. Décoratif, le pseudo est toujours écrit à côté. */
export function Face({ id, mood = "open", size, className }: { id: string; mood?: Mood; size?: number; className?: string }) {
  const f = face(id, mood);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden focusable="false">
      <path d={f.d} fill="none" stroke={INK} strokeWidth="7" strokeLinejoin="round" />
      <path d={f.d} fill={f.tint} />
      <path d={f.det} fill="none" stroke={INK} strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
      <path d={f.eyes} fill="#fff" />
      <path d={f.pupils} fill={INK} />
      <path d={f.lids} fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <path d={f.mouth} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** Une pièce du jeu, sans visage. `onFelt` : contour clair pour une pièce noire posée sur le fond vert. */
export function ChessPiece({
  type,
  color,
  size,
  onFelt,
  className,
}: {
  type: PieceType;
  color: "white" | "black";
  size?: number;
  onFelt?: boolean;
  className?: string;
}) {
  const s = SHAPE[type];
  const white = color === "white";
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden focusable="false">
      <path d={s.d} fill="none" stroke={white ? INK : onFelt ? "#F6F1E2" : "#0B1611"} strokeWidth="7" strokeLinejoin="round" />
      <path d={s.d} fill={white ? "#FFFDF5" : "#2B3D34"} />
      <path d={s.det} fill="none" stroke={white ? "#8B9A90" : "#7D9387"} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
