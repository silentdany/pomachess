// Règles de jeu : logique pure (sans base ni réseau), partagée par le serveur et
// testable seule. Un élève dans plusieurs groupes suit les règles les plus larges
// de ses groupes ; la pause, elle, bloque tout.

export const CLOCKS = [10, 15, 30] as const;

export type Rule = {
  clocks: number[];
  /** "HH:MM" en heure locale de l'école, ou null : pas de limite horaire. */
  playFrom: string | null;
  playUntil: string | null;
  weekend: boolean;
  /** « Qui peut-on défier ? » : toute l'école plutôt que seulement son groupe. */
  openToSchool: boolean;
};

/** Sans aucune règle : toutes les cadences, à toute heure, week-end compris, son groupe seulement. */
export const NO_RULE: Rule = {
  clocks: [...CLOCKS],
  playFrom: null,
  playUntil: null,
  weekend: true,
  openToSchool: false,
};

export type LocalTime = { weekend: boolean; hhmm: string };

/** Jour et heure locaux de l'école. Fuseau inconnu : Europe/Paris. */
export function localTime(timeZone: string, at: Date): LocalTime {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return localTime("Europe/Paris", at);
  }
  const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
  return { weekend: parts.weekday === "Sat" || parts.weekday === "Sun", hhmm: `${parts.hour}:${parts.minute}` };
}

export function ruleAllows(rule: Rule, t: LocalTime): boolean {
  if (t.weekend && !rule.weekend) return false;
  if (rule.playFrom && rule.playUntil) return t.hhmm >= rule.playFrom && t.hhmm < rule.playUntil;
  return true;
}

/** Ce qu'un élève peut faire, d'après tous ses groupes. */
export type Access = {
  paused: boolean;
  clocks: number[];
  /** Peut jouer en ce moment (au moins une de ses règles l'autorise). */
  now: boolean;
  open: boolean;
  /** Quand jouer, en phrases courtes, pour l'élève. */
  windows: string[];
};

export type Membership = { rule: Rule; timeZone: string; paused: boolean };

/** "08:00" → "8 h", "13:30" → "13 h 30". */
function spokenTime(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

function windowText(rule: Rule): string {
  const days = rule.weekend ? "tous les jours" : "du lundi au vendredi";
  const hours =
    rule.playFrom && rule.playUntil ? `de ${spokenTime(rule.playFrom)} à ${spokenTime(rule.playUntil)}` : "";
  return [days, hours].filter(Boolean).join(", ");
}

export function accessOf(memberships: Membership[], at: Date): Access {
  const clocks = new Set<number>();
  const windows = new Set<string>();
  let now = false;
  let open = false;
  for (const m of memberships) {
    for (const c of m.rule.clocks) clocks.add(c);
    if (ruleAllows(m.rule, localTime(m.timeZone, at))) now = true;
    if (m.rule.openToSchool) open = true;
    windows.add(windowText(m.rule));
  }
  return {
    paused: memberships.some((m) => m.paused),
    clocks: [...clocks].sort((a, b) => a - b),
    now,
    open,
    windows: [...windows],
  };
}

export type MemberRow = { id: string; groupId: string; schoolId: string; paused: boolean };

/**
 * Accès de `me` et de ses copains. Copains : membres des mêmes groupes, plus, si un
 * de mes groupes est ouvert à l'école, les élèves dont un groupe est ouvert aussi
 * (relation symétrique). Règle d'un groupe : la sienne, sinon celle de l'école, sinon NO_RULE.
 */
export function computePerimeter(
  me: string,
  rows: MemberRow[],
  rules: { byGroup: Map<string, Rule>; bySchool: Map<string, Rule>; timeZones: Map<string, string> },
  at: Date,
): { self: Access | null; friends: Map<string, Access> } {
  const memberships = new Map<string, Membership[]>();
  const groupsOf = new Map<string, Set<string>>();
  for (const row of rows) {
    const rule = rules.byGroup.get(row.groupId) ?? rules.bySchool.get(row.schoolId) ?? NO_RULE;
    const list = memberships.get(row.id) ?? [];
    list.push({ rule, timeZone: rules.timeZones.get(row.schoolId) ?? "Europe/Paris", paused: row.paused });
    memberships.set(row.id, list);
    const groups = groupsOf.get(row.id) ?? new Set<string>();
    groups.add(row.groupId);
    groupsOf.set(row.id, groups);
  }

  const mine = memberships.get(me);
  if (!mine) return { self: null, friends: new Map() };
  const self = accessOf(mine, at);
  const myGroups = groupsOf.get(me) ?? new Set<string>();
  const friends = new Map<string, Access>();
  for (const [id, list] of memberships) {
    if (id === me) continue;
    const access = accessOf(list, at);
    const sameGroup = [...(groupsOf.get(id) ?? [])].some((g) => myGroups.has(g));
    if (sameGroup || (self.open && access.open)) friends.set(id, access);
  }
  return { self, friends };
}

/** Cadences possibles entre deux élèves : celles que les deux ont le droit de jouer. */
export function sharedClocks(a: Access, b: Access): number[] {
  return a.clocks.filter((c) => b.clocks.includes(c));
}

/** Résumé d'une règle pour le maître. */
export function describeRule(rule: Rule): string {
  const clocks = rule.clocks.map((c) => `${c} min`).join(", ");
  const hours = rule.playFrom && rule.playUntil ? `de ${rule.playFrom} à ${rule.playUntil}` : "à toute heure";
  const weekend = rule.weekend ? "week-end compris" : "pas le week-end";
  const who = rule.openToSchool ? "toute l'école" : "son groupe seulement";
  return `${clocks} · ${hours} · ${weekend} · ${who}`;
}

/** La même règle, en une phrase : « On joue du lundi au vendredi, de 8 h à 20 h, 10 ou 15 minutes, dans le groupe. » */
export function ruleSentence(rule: Rule): string {
  if (rule.clocks.length === 0) return "Choisissez au moins une cadence.";
  if (rule.playFrom !== null && rule.playUntil !== null && !(rule.playFrom < rule.playUntil)) {
    return "L'heure de fin doit venir après l'heure de début.";
  }
  const clocks = rule.clocks.map(String);
  const list = clocks.length > 1 ? `${clocks.slice(0, -1).join(", ")} ou ${clocks.at(-1)}` : clocks[0];
  const who = rule.openToSchool ? "avec toute l'école" : "dans le groupe";
  const when = windowText(rule) + (rule.playFrom && rule.playUntil ? "" : ", à toute heure");
  return `On joue ${when}, ${list} minutes, ${who}.`;
}
