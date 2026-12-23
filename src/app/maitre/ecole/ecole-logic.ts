// Logique pure de la création d'école (testable sans base ni Lichess).

/** Fuseaux proposés : France, outre-mer et pays francophones voisins. */
export const TIMEZONES = [
  { id: "Europe/Paris", label: "France métropolitaine" },
  { id: "Europe/Brussels", label: "Belgique" },
  { id: "Europe/Zurich", label: "Suisse" },
  { id: "Europe/Luxembourg", label: "Luxembourg" },
  { id: "Europe/Monaco", label: "Monaco" },
  { id: "America/Guadeloupe", label: "Guadeloupe" },
  { id: "America/Martinique", label: "Martinique" },
  { id: "America/Cayenne", label: "Guyane" },
  { id: "Indian/Reunion", label: "La Réunion" },
  { id: "Indian/Mayotte", label: "Mayotte" },
  { id: "Pacific/Noumea", label: "Nouvelle-Calédonie" },
  { id: "Pacific/Tahiti", label: "Polynésie française" },
  { id: "America/Toronto", label: "Québec, Ontario" },
] as const;

/**
 * Id d'équipe Lichess tiré de ce que le maître colle : le lien d'une classe
 * (lichess.org/class/AbCd1234), celui d'un club (lichess.org/team/mon-ecole), avec ou
 * sans https, avec une suite, ou l'id seul. L'équipe d'une classe porte l'id de la
 * classe : 8 caractères où majuscules et minuscules comptent. Un club est en minuscules.
 */
export function teamIdFrom(input: string): string | null {
  const raw = input.trim();
  const url = /(?:^|[/.@])lichess\.org\/(team|class)\/([a-z0-9-]+)/i.exec(raw);
  const id = url ? url[2] : raw;
  if (CLASS_ID.test(id)) return id;
  if (url?.[1].toLowerCase() === "class") return null;
  return /^[a-z0-9][a-z0-9-]{1,59}$/i.test(id) ? id.toLowerCase() : null;
}

const CLASS_ID = /^[A-Za-z0-9]{8}$/;

/** Le maître a collé le lien d'une classe (et non celui d'un club). */
export const isClassLink = (input: string) => /lichess\.org\/class\//i.test(input);
