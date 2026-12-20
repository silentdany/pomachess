// Jeu d'icônes maison (traits SVG 24×24) : aucune librairie, rien de chargé ailleurs.

const PATHS = {
  home: ["M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"],
  users: [
    "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
    "M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5",
    "M16 4.6a3.5 3.5 0 0 1 0 6.8",
    "M18.5 14.8c1.6.7 2.6 2.4 3 5.2",
  ],
  "user-plus": [
    "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
    "M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5",
    "M19 8v6",
    "M16 11h6",
  ],
  history: ["M3 12a9 9 0 1 0 2.6-6.4", "M3 4v4.5h4.5", "M12 7.5V12l3 2"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  logout: ["M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3", "M14 8l4 4-4 4", "M18 12H9"],
  trophy: ["M8 4h8v5a4 4 0 0 1-8 0z", "M8 6H5c0 2.5 1.3 4 3.2 4.3", "M16 6h3c0 2.5-1.3 4-3.2 4.3", "M12 13v4", "M8 20h8", "M10 17h4v3h-4z"],
  sprout: ["M12 21v-8", "M12 13C12 9 9 7 5 7c0 4 3 6 7 6z", "M12 11c0-3.5 2.5-6 6.5-6 0 3.5-2.5 6-6.5 6z"],
  equal: ["M5 9h14", "M5 15h14"],
  undo: ["M9 14 4 9l5-5", "M4 9h10a6 6 0 0 1 0 12h-3"],
  calendar: ["M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M3 10h18", "M8 3v4", "M16 3v4"],
  sliders: [
    "M4 7h9",
    "M17 7h3",
    "M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M4 17h3",
    "M11 17h9",
    "M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  ],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  x: ["M6 6l12 12", "M18 6 6 18"],
  plus: ["M12 5v14", "M5 12h14"],
  "chevron-right": ["M9 6l6 6-6 6"],
  "chevron-left": ["M15 6l-6 6 6 6"],
  first: ["M7 6v12", "M18 6l-6 6 6 6"],
  last: ["M17 6v12", "M6 6l6 6-6 6"],
  "arrow-left": ["M19 12H5", "M11 6l-6 6 6 6"],
  flag: ["M5 21V4", "M5 4h12l-2.5 4 2.5 4H5"],
  pause: ["M9 5v14", "M15 5v14"],
  play: ["M8 5.5v13a.5.5 0 0 0 .8.4l10-6.5a.5.5 0 0 0 0-.8l-10-6.5a.5.5 0 0 0-.8.4z"],
  trash: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 13h10l1-13", "M9 7V4h6v3"],
  external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  alert: ["M12 9v4", "M12 17h.01", "M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"],
  star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],
  target: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M12 12.01V12"],
  moon: ["M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"],
  dashboard: ["M4 4h7v7H4z", "M13 4h7v4h-7z", "M13 10h7v10h-7z", "M4 13h7v7H4z"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5", "M12 8h.01"],
  help: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8", "M12 17h.01"],
  printer: ["M7 9V3h10v6", "M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2", "M7 14h10v7H7z"],
  school: ["M3 21h18", "M5 21V9l7-5 7 5v12", "M10 21v-5h4v5"],
  shuffle: ["M16 4h4v4", "M4 20 20 4", "M20 16v4h-4", "M15 15l5 5", "M4 4l5 5"],
  handshake: ["M3 12l4-4 4 3 3-3 3 1 4 3", "M7 8 3 12l5 5 2-1 2 2 2-1 2 1 3-4", "M11 11l3 3"],
  sparkles: ["M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z", "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
