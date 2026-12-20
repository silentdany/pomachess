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
 * Id d'équipe Lichess tiré de ce que le maître colle : un lien
 * (https://lichess.org/team/mon-ecole, avec ou sans https, avec une suite) ou l'id seul.
 */
export function teamIdFrom(input: string): string | null {
  const raw = input.trim().toLowerCase();
  const fromUrl = /(?:^|\/\/|^www\.|\b)lichess\.org\/team\/([a-z0-9-]+)/.exec(raw);
  const id = fromUrl ? fromUrl[1] : raw;
  return /^[a-z0-9][a-z0-9-]{1,59}$/.test(id) ? id : null;
}
