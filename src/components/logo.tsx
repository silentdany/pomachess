// Logo PomaChess : un pion (l'élève) sur un damier 2 × 2 (la classe),
// couleurs inversées case par case, tête jaune. Un seul chemin en evenodd : pas d'id
// de clipPath, donc plusieurs logos sur une page ne se gênent pas.
// Même dessin que src/app/icon.svg.

const SQUARES = "M4 14A10 10 0 0 1 14 4H32V32H4Z M32 32H60V50A10 10 0 0 1 50 60H32Z";
const PAWN =
  "M15 53H49V49.5C49 47.5 47.6 46.3 45.4 45.8C40.6 44.6 38.3 40.5 37.8 32H40.8V28H23.2V32H26.2C25.7 40.5 23.4 44.6 18.6 45.8C16.4 46.3 15 47.5 15 49.5Z";

export function LogoMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="4 4 56 56"
      className={className}
      aria-hidden
      focusable="false"
    >
      <rect x="4.6" y="4.6" width="54.8" height="54.8" rx="9.6" fill="#F3EAD3" />
      <path fill="#163A2C" fillRule="evenodd" d={`${SQUARES} ${PAWN}`} />
      <circle cx="32" cy="19" r="6.8" fill="#F6BE3B" />
    </svg>
  );
}
