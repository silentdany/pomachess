import "server-only";

// Client Lichess. Règles : une seule requête à la fois par token, User-Agent
// obligatoire, attendre une minute après un 429, et ne jamais journaliser un token.

// Tests de bout en bout seulement (e2e/) : LICHESS_URL peut viser un faux Lichess local.
// Toute autre valeur est ignorée, pour ne jamais envoyer un token ailleurs que chez Lichess.
const LOCAL_URL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/;
export const LICHESS_URL = LOCAL_URL.test(process.env.LICHESS_URL ?? "")
  ? process.env.LICHESS_URL!
  : "https://lichess.org";
const USER_AGENT = "pomachess/0.1 (+https://pomachess.accura.dev)";

export type Space = "eleve" | "maitre";

/** Scopes OAuth minimaux par espace. Noms vérifiés dans la spec OpenAPI de Lichess. */
export const SCOPES: Record<Space, string[]> = {
  // tournament:write : rejoindre ou quitter un tournoi suisse de l'école.
  eleve: ["board:play", "challenge:read", "challenge:write", "tournament:write"],
  maitre: [
    "board:play",
    "challenge:read",
    "challenge:write",
    "team:read",
    "team:lead",
    "challenge:bulk",
    "tournament:write",
  ],
};

export class LichessError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "LichessError";
  }
  get rateLimited() {
    return this.status === 429;
  }
  get unauthorized() {
    return this.status === 401;
  }
}

// File par token, dans ce processus : chaque appel attend la fin du précédent.
const queues = new Map<string, Promise<void>>();

async function oneAtATime<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const current = previous.then(() => gate);
  queues.set(key, current);
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (queues.get(key) === current) queues.delete(key);
  }
}

// Après un 429, Lichess demande d'attendre une minute. Pendant ce temps, les appels de la
// même file (même token, ou « anonyme ») échouent tout de suite, sans repartir chez Lichess.
// Comme la file, ce délai ne vaut que dans ce processus : chaque 429 est journalisé
// (méthode et début du chemin, jamais le token ni un pseudo) pour le repérer dans les logs.
const COOL_DOWN_MS = 60_000;
const coolDown = new Map<string, number>();

function routeOf(path: string) {
  return path.split("?")[0].split("/").slice(0, 3).join("/");
}

function rateLimited(key: string, method: string, path: string) {
  coolDown.set(key, Date.now() + COOL_DOWN_MS);
  console.warn(`Lichess 429 : ${method} ${routeOf(path)}, pause d'une minute`);
}

type Init = {
  token?: string;
  method?: "GET" | "POST" | "DELETE";
  body?: URLSearchParams;
  /** Corps en texte brut (text/plain), à la place de `body`. */
  rawBody?: string;
  accept?: string;
};

/** Appelle Lichess et renvoie le corps en texte. Le corps est lu en entier avant de libérer la file. */
async function call(path: string, { token, method = "GET", body, rawBody, accept = "application/json" }: Init) {
  const key = token ?? "anonyme";
  return oneAtATime(key, async () => {
    const until = coolDown.get(key);
    if (until !== undefined) {
      if (until > Date.now()) throw new LichessError(429, `Lichess ${method} ${routeOf(path)} : en pause après un 429`);
      coolDown.delete(key);
    }
    const headers: Record<string, string> = { "User-Agent": USER_AGENT, Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (rawBody !== undefined) headers["Content-Type"] = "text/plain";
    const res = await fetch(`${LICHESS_URL}${path}`, {
      method,
      headers,
      body: rawBody ?? body,
      cache: "no-store",
    });
    const text = await res.text();
    if (res.status === 429) rateLimited(key, method, path);
    if (!res.ok) {
      // Le chemin seul : jamais le token ni les en-têtes.
      throw new LichessError(res.status, `Lichess ${method} ${path} : HTTP ${res.status}`);
    }
    return text;
  });
}

function parseNdjson(text: string): unknown[] {
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as unknown);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Ouvre un flux ndjson de Lichess et rend un objet par ligne (les lignes vides de
 * keep-alive sont sautées). Hors de la file : un flux reste ouvert longtemps et
 * bloquerait les autres appels. S'arrête quand Lichess ferme le flux ou sur `signal`.
 */
export async function* streamNdjson(
  path: string,
  { token, method = "GET", body, signal }: Init & { signal?: AbortSignal },
): AsyncGenerator<unknown> {
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/x-ndjson",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${LICHESS_URL}${path}`, { method, headers, body, signal, cache: "no-store" });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    if (res.status === 429) rateLimited(token ?? "anonyme", method, path);
    throw new LichessError(res.status, `Lichess ${method} ${path} : HTTP ${res.status}`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) yield JSON.parse(line) as unknown;
      }
    }
    if (buffer.trim()) yield JSON.parse(buffer) as unknown;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// ---------- OAuth ----------

export function authorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string;
  scopes: string[];
}): string {
  const url = new URL("/oauth", LICHESS_URL);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    code_challenge_method: "S256",
    code_challenge: params.challenge,
    scope: params.scopes.join(" "),
    state: params.state,
  }).toString();
  return url.toString();
}

export async function exchangeCode(params: {
  code: string;
  verifier: string;
  redirectUri: string;
  clientId: string;
}): Promise<{ token: string; expiresIn: number }> {
  const text = await call("/api/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: params.code,
      code_verifier: params.verifier,
      redirect_uri: params.redirectUri,
      client_id: params.clientId,
    }),
  });
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || typeof data.access_token !== "string") {
    throw new LichessError(502, "Réponse de token Lichess inattendue");
  }
  const expiresIn = typeof data.expires_in === "number" ? data.expires_in : 0;
  return { token: data.access_token, expiresIn };
}

export async function revokeToken(token: string): Promise<void> {
  await call("/api/token", { token, method: "DELETE" });
}

// ---------- Compte ----------

export type Account = { id: string; username: string; disabled: boolean };

/** Vérifie le token et renvoie l'identité Lichess : notre seule identité. */
export async function getAccount(token: string): Promise<Account> {
  const data: unknown = JSON.parse(await call("/api/account", { token }));
  if (!isRecord(data) || typeof data.id !== "string" || typeof data.username !== "string") {
    throw new LichessError(502, "Profil Lichess inattendu");
  }
  return { id: data.id, username: data.username, disabled: data.disabled === true };
}

// ---------- Équipes ----------

export type TeamMember = { id: string; name: string; title?: string };

/** Membres de l'équipe, du plus récent au plus ancien (5 000 au plus). */
export async function getTeamMembers(teamId: string, token: string): Promise<TeamMember[]> {
  const text = await call(`/api/team/${encodeURIComponent(teamId)}/users`, {
    token,
    accept: "application/x-ndjson",
  });
  return parseNdjson(text).flatMap((m) =>
    isRecord(m) && typeof m.id === "string" && typeof m.name === "string"
      ? [{ id: m.id, name: m.name, ...(typeof m.title === "string" ? { title: m.title } : {}) }]
      : [],
  );
}

/**
 * Demandes d'adhésion en attente (scope team:read). Le champ `message` d'une
 * demande est du texte libre écrit par l'enfant : il n'est jamais lu (règle 1).
 */
export type JoinRequest = { id: string; name: string; date: number | null };

export async function getTeamRequests(teamId: string, token: string): Promise<JoinRequest[]> {
  const data: unknown = JSON.parse(await call(`/api/team/${encodeURIComponent(teamId)}/requests`, { token }));
  if (!Array.isArray(data)) return [];
  return data.flatMap((r) => {
    if (!isRecord(r) || !isRecord(r.user) || typeof r.user.id !== "string") return [];
    const name = typeof r.user.username === "string" ? r.user.username : r.user.id;
    const date = isRecord(r.request) && typeof r.request.date === "number" ? r.request.date : null;
    return [{ id: r.user.id, name, date }];
  });
}

/** Accepter ou refuser une demande d'adhésion (scope team:lead). */
export async function answerTeamRequest(
  teamId: string,
  userId: string,
  answer: "accept" | "decline",
  token: string,
): Promise<void> {
  await call(`/api/team/${encodeURIComponent(teamId)}/request/${encodeURIComponent(userId)}/${answer}`, {
    token,
    method: "POST",
  });
}

export type TeamInfo = { id: string; name: string; open: boolean; leaders: string[] };

/** Fiche publique d'une équipe (sans token), ou null si elle n'existe pas. */
export async function getTeam(teamId: string): Promise<TeamInfo | null> {
  let text: string;
  try {
    text = await call(`/api/team/${encodeURIComponent(teamId)}`, {});
  } catch (error) {
    if (error instanceof LichessError && error.status === 404) return null;
    throw error;
  }
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || typeof data.id !== "string") return null;
  const leaders = Array.isArray(data.leaders)
    ? data.leaders.flatMap((l) => (isRecord(l) && typeof l.id === "string" ? [l.id] : []))
    : [];
  return {
    id: data.id,
    name: typeof data.name === "string" ? data.name : data.id,
    open: data.open === true,
    leaders,
  };
}

// ---------- Statuts ----------

export type UserStatus = { id: string; name: string; online: boolean; playing: boolean };

/** Statut en ligne / en partie, sans token. 100 ids au plus par appel. */
export async function getStatuses(ids: string[]): Promise<UserStatus[]> {
  if (ids.length === 0) return [];
  const query = new URLSearchParams({ ids: ids.slice(0, 100).join(",") });
  const data: unknown = JSON.parse(await call(`/api/users/status?${query}`, {}));
  if (!Array.isArray(data)) return [];
  return data.flatMap((u) =>
    isRecord(u) && typeof u.id === "string" && typeof u.name === "string"
      ? [{ id: u.id, name: u.name, online: u.online === true, playing: u.playing === true }]
      : [],
  );
}

// ---------- Défis ----------

/** Ce qu'on garde d'un défi Lichess (ChallengeJson). */
export type Challenge = {
  id: string;
  status: string;
  challenger: { id: string; name: string };
  destUser: { id: string; name: string } | null;
  variant: string;
  rated: boolean;
  /** Pendule en secondes, ou null pour une partie par correspondance ou sans limite. */
  clock: { limit: number; increment: number } | null;
};

function readUser(v: unknown): { id: string; name: string } | null {
  return isRecord(v) && typeof v.id === "string" && typeof v.name === "string"
    ? { id: v.id, name: v.name }
    : null;
}

export function parseChallenge(v: unknown): Challenge | null {
  if (!isRecord(v) || typeof v.id !== "string") return null;
  const challenger = readUser(v.challenger);
  if (!challenger) return null;
  const variant = isRecord(v.variant) && typeof v.variant.key === "string" ? v.variant.key : "";
  const tc = v.timeControl;
  const clock =
    isRecord(tc) && tc.type === "clock" && typeof tc.limit === "number" && typeof tc.increment === "number"
      ? { limit: tc.limit, increment: tc.increment }
      : null;
  return {
    id: v.id,
    status: typeof v.status === "string" ? v.status : "",
    challenger,
    destUser: readUser(v.destUser),
    variant,
    rated: v.rated === true,
    clock,
  };
}

/** Raisons de refus acceptées par Lichess (traduites chez l'autre joueur). */
export type DeclineReason = "generic" | "later" | "casual" | "standard" | "timeControl";

/**
 * Défi direct, amical, en partie standard. Avec keepAliveStream, le défi reste
 * valable tant que la connexion est ouverte (sinon il expire en 20 s).
 * Rend d'abord le défi créé, puis `{ done: "accepted" | ... }`.
 */
export function challengeStream(
  token: string,
  username: string,
  minutes: number,
  signal: AbortSignal,
  color: "random" | "white" = "random",
): AsyncGenerator<unknown> {
  return streamNdjson(`/api/challenge/${encodeURIComponent(username)}`, {
    token,
    method: "POST",
    signal,
    body: new URLSearchParams({
      rated: "false",
      "clock.limit": String(minutes * 60),
      "clock.increment": "0",
      color,
      variant: "standard",
      keepAliveStream: "true",
    }),
  });
}

export async function showChallenge(token: string, id: string): Promise<Challenge | null> {
  return parseChallenge(JSON.parse(await call(`/api/challenge/${encodeURIComponent(id)}/show`, { token })));
}

export async function acceptChallenge(token: string, id: string): Promise<void> {
  await call(`/api/challenge/${encodeURIComponent(id)}/accept`, { token, method: "POST" });
}

export async function declineChallenge(token: string, id: string, reason: DeclineReason): Promise<void> {
  await call(`/api/challenge/${encodeURIComponent(id)}/decline`, {
    token,
    method: "POST",
    body: new URLSearchParams({ reason }),
  });
}

export async function cancelChallenge(token: string, id: string): Promise<void> {
  await call(`/api/challenge/${encodeURIComponent(id)}/cancel`, { token, method: "POST" });
}

// ---------- Board API ----------
// Pas de chat : le flux de partie contient des `chatLine`, que nous ne relayons jamais (règle 1).

export const GAME_ID = /^[A-Za-z0-9]{8}$/;
export const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function gameStream(token: string, gameId: string, signal: AbortSignal): AsyncGenerator<unknown> {
  return streamNdjson(`/api/board/game/stream/${gameId}`, { token, signal });
}

async function boardPost(token: string, path: string): Promise<void> {
  await call(`/api/board/game/${path}`, { token, method: "POST" });
}

export const boardMove = (token: string, gameId: string, uci: string) =>
  boardPost(token, `${gameId}/move/${uci}`);
export const boardResign = (token: string, gameId: string) => boardPost(token, `${gameId}/resign`);
export const boardAbort = (token: string, gameId: string) => boardPost(token, `${gameId}/abort`);
/** "yes" : proposer ou accepter la nulle ; "no" : refuser celle de l'adversaire. */
export const boardDraw = (token: string, gameId: string, answer: "yes" | "no") =>
  boardPost(token, `${gameId}/draw/${answer}`);
export const boardClaimVictory = (token: string, gameId: string) =>
  boardPost(token, `${gameId}/claim-victory`);

// ---------- Parties (lecture) ----------

/** Statut et vainqueur de parties, sans token (300 ids au plus). Les parties en cours sont incluses. */
export async function exportGames(
  ids: string[],
  token?: string,
): Promise<Map<string, { status: string; winner: "white" | "black" | null }>> {
  const valid = [...new Set(ids.filter((id) => GAME_ID.test(id)))].slice(0, 300);
  const out = new Map<string, { status: string; winner: "white" | "black" | null }>();
  if (valid.length === 0) return out;
  const query = new URLSearchParams({ moves: "false", tags: "false" });
  const text = await call(`/api/games/export/_ids?${query}`, {
    token,
    method: "POST",
    accept: "application/x-ndjson",
    rawBody: valid.join(","),
  });
  for (const g of parseNdjson(text)) {
    if (!isRecord(g) || typeof g.id !== "string" || typeof g.status !== "string") continue;
    out.set(g.id, { status: g.status, winner: g.winner === "white" || g.winner === "black" ? g.winner : null });
  }
  return out;
}

// ---------- Tournois suisses ----------
// Créés par le maître (tournament:write, chef de l'équipe), rejoints par chaque élève
// avec son propre token. Toujours sans chat (chatFor=0) et non classés.

export type SwissInfo = {
  id: string;
  name: string;
  status: string;
  round: number;
  nbRounds: number;
  nbPlayers: number;
  nbOngoing: number;
  nextRoundIn: number | null;
};

function parseSwiss(v: unknown): SwissInfo | null {
  if (!isRecord(v) || typeof v.id !== "string") return null;
  const num = (x: unknown) => (typeof x === "number" ? x : 0);
  return {
    id: v.id,
    name: typeof v.name === "string" ? v.name : "",
    status: typeof v.status === "string" ? v.status : "created",
    round: num(v.round),
    nbRounds: num(v.nbRounds),
    nbPlayers: num(v.nbPlayers),
    nbOngoing: num(v.nbOngoing),
    nextRoundIn: isRecord(v.nextRound) && typeof v.nextRound.in === "number" ? v.nextRound.in : null,
  };
}

export async function createSwiss(
  token: string,
  teamId: string,
  params: { name: string; minutes: number; nbRounds: number; startsAt: number; roundInterval: number; allowList: string[] },
): Promise<SwissInfo> {
  const body = new URLSearchParams({
    name: params.name,
    "clock.limit": String(params.minutes * 60),
    "clock.increment": "0",
    nbRounds: String(params.nbRounds),
    startsAt: String(params.startsAt),
    roundInterval: String(params.roundInterval),
    variant: "standard",
    rated: "false",
    chatFor: "0", // règle 1 : personne ne peut écrire
    "conditions.allowList": params.allowList.join(","),
  });
  const swiss = parseSwiss(
    JSON.parse(await call(`/api/swiss/new/${encodeURIComponent(teamId)}`, { token, method: "POST", body })),
  );
  if (!swiss) throw new LichessError(502, "Réponse de tournoi Lichess inattendue");
  return swiss;
}

export async function getSwiss(id: string): Promise<SwissInfo | null> {
  return parseSwiss(JSON.parse(await call(`/api/swiss/${encodeURIComponent(id)}`, {})));
}

export type SwissStanding = { rank: number; points: number; id: string; name: string };

/** Classement (réservé aux maîtres, règle 5). Peut être incohérent pendant le tournoi. */
export async function getSwissResults(id: string): Promise<SwissStanding[]> {
  const text = await call(`/api/swiss/${encodeURIComponent(id)}/results`, { accept: "application/x-ndjson" });
  return parseNdjson(text).flatMap((r) =>
    isRecord(r) && typeof r.username === "string" && typeof r.rank === "number" && typeof r.points === "number"
      ? [{ rank: r.rank, points: r.points, id: r.username.toLowerCase(), name: r.username }]
      : [],
  );
}

const swissPost = (token: string, id: string, action: string, body?: URLSearchParams) =>
  call(`/api/swiss/${encodeURIComponent(id)}/${action}`, { token, method: "POST", body });

export const joinSwiss = (token: string, id: string) => swissPost(token, id, "join").then(() => {});
export const withdrawSwiss = (token: string, id: string) => swissPost(token, id, "withdraw").then(() => {});
export const terminateSwiss = (token: string, id: string) => swissPost(token, id, "terminate").then(() => {});
/** Lance la ronde suivante à `at` (ms) ; les rondes suivantes restent alors manuelles. */
export const scheduleNextSwissRound = (token: string, id: string, at: number) =>
  swissPost(token, id, "schedule-next-round", new URLSearchParams({ date: String(at) })).then(() => {});

// ---------- Historique (lu en direct, jamais stocké : règle 2) ----------

/** Ce qu'on lit d'une partie terminée (GameJson). `moves` : coups en SAN, si demandés. */
export type PastGame = {
  id: string;
  createdAt: number;
  status: string;
  winner: "white" | "black" | null;
  white: { id: string | null; name: string };
  black: { id: string | null; name: string };
  variant: string;
  /** Minutes de pendule, ou null (correspondance). */
  minutes: number | null;
  initialFen: string | null;
  moves: string[];
};

function pastPlayer(v: unknown): { id: string | null; name: string } {
  if (!isRecord(v)) return { id: null, name: "?" };
  if (isRecord(v.user) && typeof v.user.id === "string") {
    return { id: v.user.id, name: typeof v.user.name === "string" ? v.user.name : v.user.id };
  }
  return { id: null, name: typeof v.aiLevel === "number" ? `Ordinateur niveau ${v.aiLevel}` : "Anonyme" };
}

export function parsePastGame(v: unknown): PastGame | null {
  if (!isRecord(v) || typeof v.id !== "string" || typeof v.status !== "string" || !isRecord(v.players)) return null;
  return {
    id: v.id,
    createdAt: typeof v.createdAt === "number" ? v.createdAt : 0,
    status: v.status,
    winner: v.winner === "white" || v.winner === "black" ? v.winner : null,
    white: pastPlayer(v.players.white),
    black: pastPlayer(v.players.black),
    variant: typeof v.variant === "string" ? v.variant : "standard",
    minutes: isRecord(v.clock) && typeof v.clock.initial === "number" ? Math.round(v.clock.initial / 60) : null,
    initialFen: typeof v.initialFen === "string" ? v.initialFen : null,
    moves: typeof v.moves === "string" ? v.moves.split(" ").filter(Boolean) : [],
  };
}

/** Parties terminées d'un joueur, des plus récentes aux plus anciennes. Sans token. */
export async function getUserGames(
  userId: string,
  opts: { max: number; since?: number; moves?: boolean },
): Promise<PastGame[]> {
  const query = new URLSearchParams({
    max: String(opts.max),
    moves: opts.moves ? "true" : "false",
    tags: "false",
    finished: "true",
    ongoing: "false",
  });
  if (opts.since) query.set("since", String(opts.since));
  const text = await call(`/api/games/user/${encodeURIComponent(userId)}?${query}`, {
    accept: "application/x-ndjson",
  });
  return parseNdjson(text).flatMap((g) => {
    const game = parsePastGame(g);
    return game ? [game] : [];
  });
}

/** Une partie, avec ses coups en SAN. null si elle n'existe pas. */
export async function getPastGame(gameId: string): Promise<PastGame | null> {
  if (!GAME_ID.test(gameId)) return null;
  try {
    return parsePastGame(JSON.parse(await call(`/game/export/${gameId}?moves=true&tags=false&clocks=false`, {})));
  } catch (error) {
    if (error instanceof LichessError && error.status === 404) return null;
    throw error;
  }
}
