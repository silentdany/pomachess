import "server-only";

// Client Lichess. Règles : une seule requête à la fois par token, User-Agent
// obligatoire, attendre une minute après un 429, et ne jamais journaliser un token.

export const LICHESS_URL = "https://lichess.org";
const USER_AGENT = "pomachess/0.1 (Echecs en classe)";

export type Space = "eleve" | "maitre";

/** Scopes OAuth minimaux par espace. Noms vérifiés dans la spec OpenAPI de Lichess. */
export const SCOPES: Record<Space, string[]> = {
  eleve: ["board:play", "challenge:read", "challenge:write"],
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

type Init = {
  token?: string;
  method?: "GET" | "POST" | "DELETE";
  body?: URLSearchParams;
  accept?: string;
};

/** Appelle Lichess et renvoie le corps en texte. Le corps est lu en entier avant de libérer la file. */
async function call(path: string, { token, method = "GET", body, accept = "application/json" }: Init) {
  return oneAtATime(token ?? "anonyme", async () => {
    const headers: Record<string, string> = { "User-Agent": USER_AGENT, Accept: accept };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${LICHESS_URL}${path}`, { method, headers, body, cache: "no-store" });
    const text = await res.text();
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
): AsyncGenerator<unknown> {
  return streamNdjson(`/api/challenge/${encodeURIComponent(username)}`, {
    token,
    method: "POST",
    signal,
    body: new URLSearchParams({
      rated: "false",
      "clock.limit": String(minutes * 60),
      "clock.increment": "0",
      color: "random",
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
