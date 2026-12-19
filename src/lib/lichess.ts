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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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

export type TeamRef = { id: string; name: string };

export async function getTeamsOf(username: string, token: string): Promise<TeamRef[]> {
  const data: unknown = JSON.parse(
    await call(`/api/team/of/${encodeURIComponent(username)}`, { token }),
  );
  if (!Array.isArray(data)) return [];
  return data.flatMap((t) =>
    isRecord(t) && typeof t.id === "string" && typeof t.name === "string"
      ? [{ id: t.id, name: t.name }]
      : [],
  );
}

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
