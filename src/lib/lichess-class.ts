// Lichess Classes : ce que PomaChess en sait, vérifié dans le code de Lichess (12/2026).
// Une classe n'a pas d'API, mais elle peut avoir une équipe : même id que la classe,
// élèves ajoutés tout seuls, fermée, membres cachés, ni chat ni forum.

/** Libellés exacts des deux cases, dans les réglages de la classe sur Lichess (la première n'est pas traduite). */
export const CLASS_TEAM_OPTION = "Make a Lichess team for this class";
export const CLASS_MSG_OPTION = "Permettre les messages entre élèves";

/**
 * L'équipe reliée est-elle celle d'une classe ? L'id d'un club est toujours en minuscules,
 * celui d'une classe est tiré au hasard et contient presque toujours une majuscule (99 %).
 * Sert seulement à choisir les textes : dans le doute, on parle de club.
 */
export const isClassTeam = (teamId: string) => /[A-Z]/.test(teamId);
