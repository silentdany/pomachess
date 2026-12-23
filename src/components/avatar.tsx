import type { Mood } from "@/lib/pieces";

import { Face } from "./piece";

/**
 * Pastille d'un pseudo : sa pièce à visage. Yeux ouverts : là. Yeux baissés : joue.
 * Yeux fermés : pas là. L'humeur double toujours un texte, elle ne le remplace pas.
 */
export function Avatar({ id, size = 44, mood }: { id: string; name: string; size?: number; mood?: Mood }) {
  return (
    <span className="avatar" aria-hidden style={{ width: size, height: size }}>
      <Face id={id} mood={mood} size={size} />
    </span>
  );
}
