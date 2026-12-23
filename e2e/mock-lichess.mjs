// Faux Lichess pour les tests de bout en bout : il imite seulement les routes
// que l'appli appelle (OAuth, compte, équipe, défis, Board API, parties, suisses).
// Tout est en mémoire. Les routes /_mock/* pilotent les scénarios.
//
// Usage : node e2e/mock-lichess.mjs [port]   (4100 par défaut)

import { createServer } from "node:http";

import { Chess } from "chess.js";

const PORT = Number(process.argv[2] ?? 4100);
const KEEPALIVE_MS = 7000;

let users, teams, tokens, challenges, games, swisses, streams, log;

function reset(seed = {}) {
  users = new Map((seed.users ?? []).map((u) => [u.id, { id: u.id, name: u.name ?? u.id, online: false }]));
  teams = new Map(
    Object.entries(seed.teams ?? {}).map(([id, t]) => [
      id,
      { id, open: t.open === true, leaders: new Set(t.leaders ?? []), members: new Set(t.members ?? []), requests: new Map(), clas: t.clas === true },
    ]),
  );
  tokens = new Map();
  challenges = new Map();
  games = new Map();
  swisses = new Map();
  streams = new Map();
  log = [];
}
reset();

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const newId = () => Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const userJson = (id) => ({ id, name: users.get(id)?.name ?? id });

// ---------- petites aides HTTP ----------

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw;
}
function form(raw) {
  return Object.fromEntries(new URLSearchParams(raw));
}
function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}
function ndjson(res, rows) {
  res.writeHead(200, { "Content-Type": "application/x-ndjson" });
  res.end(rows.map((r) => JSON.stringify(r) + "\n").join(""));
}
function openNdjson(res) {
  res.writeHead(200, { "Content-Type": "application/x-ndjson" });
  const timer = setInterval(() => res.write("\n"), KEEPALIVE_MS);
  res.on("close", () => clearInterval(timer));
  return (row) => !res.writableEnded && res.write(JSON.stringify(row) + "\n");
}
function who(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  return m ? tokens.get(m[1]) ?? null : null;
}

// ---------- flux d'événements (un seul par compte, comme Lichess) ----------

function emit(userId, row) {
  streams.get(userId)?.send(row);
}

// ---------- défis ----------

function challengeJson(c) {
  return {
    id: c.id,
    url: `http://localhost:${PORT}/${c.id}`,
    status: c.status,
    challenger: userJson(c.from),
    destUser: userJson(c.to),
    variant: { key: "standard", name: "Standard" },
    rated: false,
    speed: "rapid",
    timeControl: { type: "clock", limit: c.limit, increment: 0, show: `${c.limit / 60}+0` },
    color: c.color,
    finalColor: c.color === "white" ? "white" : undefined,
  };
}

function createChallenge(from, to, limit, color = "random", fromApp = true) {
  const c = { id: newId(), from, to, limit, color, status: "created", fromApp, done: null, reason: null };
  challenges.set(c.id, c);
  emit(to, { type: "challenge", challenge: challengeJson(c) });
  emit(from, { type: "challenge", challenge: challengeJson(c) });
  log.push({ what: "challenge", id: c.id, from, to, limit, color });
  return c;
}

function finishChallenge(c, status) {
  c.status = status;
  c.done?.(status);
}

// ---------- parties ----------

function gameJson(g, withMoves = true) {
  const player = (id) => (id ? { user: userJson(id), rating: 1500 } : { aiLevel: 3 });
  return {
    id: g.id,
    rated: false,
    variant: "standard",
    speed: "rapid",
    createdAt: g.createdAt,
    lastMoveAt: g.lastMoveAt,
    status: g.status,
    source: g.tournamentId ? "swiss" : "friend",
    players: { white: player(g.white), black: player(g.black) },
    ...(g.winner ? { winner: g.winner } : {}),
    ...(withMoves ? { moves: g.san.join(" ") } : {}),
    clock: { initial: g.limit, increment: 0, totalTime: g.limit },
    ...(g.tournamentId ? { swiss: g.tournamentId } : {}),
  };
}

function stateJson(g) {
  return {
    type: "gameState",
    moves: g.uci.join(" "),
    wtime: g.wtime,
    btime: g.btime,
    winc: 0,
    binc: 0,
    status: g.status,
    ...(g.winner ? { winner: g.winner } : {}),
    wdraw: g.drawOffer === "white",
    bdraw: g.drawOffer === "black",
  };
}

function createGame({ id = newId(), white, black, limit = 600, tournamentId = null, createdAt = Date.now() }) {
  const g = {
    id,
    white,
    black,
    limit,
    tournamentId,
    createdAt,
    lastMoveAt: createdAt,
    status: "started",
    winner: null,
    chess: new Chess(),
    uci: [],
    san: [],
    wtime: limit * 1000,
    btime: limit * 1000,
    drawOffer: null,
    watchers: new Set(),
    gone: null,
  };
  games.set(g.id, g);
  for (const p of [white, black]) {
    emit(p, {
      type: "gameStart",
      game: { gameId: g.id, fullId: g.id + "abcd", color: p === white ? "white" : "black", ...(tournamentId ? { swissId: tournamentId } : {}) },
    });
  }
  log.push({ what: "gameStart", id: g.id, white, black, tournamentId });
  return g;
}

function broadcast(g) {
  for (const send of g.watchers) send(stateJson(g));
}

function endGame(g, status, winner = null) {
  g.status = status;
  g.winner = winner;
  g.drawOffer = null;
  broadcast(g);
  for (const p of [g.white, g.black]) emit(p, { type: "gameFinish", game: { gameId: g.id } });
  for (const close of [...g.watchers].map((s) => s.close)) close?.();
  log.push({ what: "gameFinish", id: g.id, status, winner });
}

function colorOf(g, userId) {
  return g.white === userId ? "white" : g.black === userId ? "black" : null;
}

function tick(g) {
  const now = Date.now();
  if (g.uci.length >= 2) {
    const key = g.chess.turn() === "w" ? "wtime" : "btime";
    g[key] = Math.max(0, g[key] - (now - g.lastMoveAt));
  }
  g.lastMoveAt = now;
}

function playMove(g, userId, uci) {
  const color = colorOf(g, userId);
  if (!color || g.status !== "started") return "Partie finie ou pas la tienne";
  if ((g.chess.turn() === "w") !== (color === "white")) return "Pas ton tour";
  let from = uci.slice(0, 2);
  let to = uci.slice(2, 4);
  const promotion = uci[4];
  // Roque noté roi vers tour (e1h1) : on le traduit.
  const piece = g.chess.get(from);
  const target = g.chess.get(to);
  if (piece?.type === "k" && target?.type === "r" && target.color === piece.color) {
    to = (to[0] === "h" ? "g" : "c") + to[1];
  }
  let move;
  try {
    move = g.chess.move({ from, to, promotion });
  } catch {
    return "Coup illégal";
  }
  tick(g);
  g.uci.push(uci);
  g.san.push(move.san);
  g.drawOffer = null;
  if (g.chess.isCheckmate()) return endGame(g, "mate", color), null;
  if (g.chess.isStalemate()) return endGame(g, "stalemate"), null;
  if (g.chess.isDraw()) return endGame(g, "draw"), null;
  broadcast(g);
  return null;
}

// ---------- routes ----------

async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method;
  let m;

  // --- pilotage des scénarios ---
  if (path.startsWith("/_mock/")) {
    const body = method === "POST" ? JSON.parse((await readBody(req)) || "{}") : {};
    switch (path) {
      case "/_mock/reset":
        reset(body);
        return json(res, 200, { ok: true });
      case "/_mock/online":
        users.get(body.id).online = body.online;
        return json(res, 200, { ok: true });
      case "/_mock/request":
        teams.get(body.team).requests.set(body.user, { date: Date.now(), message: body.message ?? "" });
        return json(res, 200, { ok: true });
      case "/_mock/challenge": {
        const c = createChallenge(body.from, body.to, body.limit ?? 600, "random", false);
        return json(res, 200, { id: c.id });
      }
      case "/_mock/past-game": {
        const g = createGame({ id: body.id, white: body.white, black: body.black, createdAt: body.createdAt });
        for (const uci of body.moves ?? []) playMove(g, g.chess.turn() === "w" ? g.white : g.black, uci);
        if (g.status === "started") endGame(g, body.status ?? "resign", body.winner ?? null);
        return json(res, 200, { id: g.id });
      }
      case "/_mock/gone": {
        const g = games.get(body.game);
        g.gone = { user: body.user, claimIn: body.claimIn ?? 0 };
        const opponent = body.user === g.white ? g.black : g.white;
        for (const send of g.watchers) if (send.user === opponent) send({ type: "opponentGone", gone: true, claimWinInSeconds: g.gone.claimIn });
        return json(res, 200, { ok: true });
      }
      case "/_mock/swiss-round": {
        const s = swisses.get(body.id);
        s.status = "started";
        s.round += 1;
        const players = [...s.joined];
        const made = [];
        for (let i = 0; i + 1 < players.length; i += 2) {
          made.push(createGame({ white: players[i], black: players[i + 1], limit: s.limit, tournamentId: s.id }).id);
        }
        return json(res, 200, { games: made });
      }
      case "/_mock/state":
        return json(res, 200, {
          challenges: [...challenges.values()].map((c) => ({ ...c, done: undefined })),
          games: [...games.values()].map((g) => ({ ...gameJson(g), uci: g.uci, watchers: g.watchers.size })),
          swisses: [...swisses.values()].map((s) => ({ ...s, joined: [...s.joined] })),
          teams: [...teams.values()].map((t) => ({ id: t.id, members: [...t.members], requests: [...t.requests.keys()] })),
          tokens: tokens.size,
          streams: [...streams.keys()],
          log,
        });
    }
    return json(res, 404, { error: "mock" });
  }

  // --- OAuth : une page avec un bouton par compte (aucun mot de passe) ---
  if (path === "/oauth" && method === "GET") {
    const p = url.searchParams;
    const back = (code) => {
      const u = new URL(p.get("redirect_uri"));
      u.searchParams.set(code ? "code" : "error", code ?? "access_denied");
      u.searchParams.set("state", p.get("state"));
      return u.toString();
    };
    const auto = p.get("login_hint");
    if (auto && users.has(auto)) {
      res.writeHead(302, { Location: back(`code_${auto}_${p.get("scope").replace(/ /g, "+")}`) });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(
      `<!doctype html><title>Faux Lichess</title><h1>Faux Lichess (tests)</h1><p>Scopes : ${p.get("scope")}</p>` +
        [...users.keys()].map((id) => `<p><a href="${back(`code_${id}_x`)}">Autoriser ${id}</a></p>`).join("") +
        `<p><a href="${back(null)}">Annuler</a></p>`,
    );
  }
  if (path === "/api/token" && method === "POST") {
    const { code } = form(await readBody(req));
    const id = /^code_([a-z0-9_-]+?)_/.exec(code ?? "")?.[1];
    if (!id || !users.has(id)) return json(res, 400, { error: "invalid_grant" });
    const token = `lio_mock_${id}_${newId()}`;
    tokens.set(token, id);
    return json(res, 200, { token_type: "Bearer", access_token: token, expires_in: 31536000 });
  }
  if (path === "/api/token" && method === "DELETE") {
    const t = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    tokens.delete(t);
    log.push({ what: "revoke" });
    res.writeHead(204);
    return res.end();
  }

  // Routes publiques (sans token)
  if (path === "/api/users/status") {
    const ids = (url.searchParams.get("ids") ?? "").split(",").filter((id) => users.has(id));
    return json(
      res,
      200,
      ids.map((id) => ({
        id,
        name: users.get(id).name,
        online: users.get(id).online || streams.has(id),
        playing: [...games.values()].some((g) => g.status === "started" && colorOf(g, id)),
      })),
    );
  }
  if ((m = /^\/api\/games\/user\/([a-z0-9_-]+)$/.exec(path))) {
    const max = Number(url.searchParams.get("max") ?? 100);
    const since = Number(url.searchParams.get("since") ?? 0);
    const rows = [...games.values()]
      .filter((g) => colorOf(g, m[1]) && g.status !== "started" && g.createdAt >= since)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, max)
      .map((g) => gameJson(g, url.searchParams.get("moves") === "true"));
    return ndjson(res, rows);
  }
  if ((m = /^\/game\/export\/([A-Za-z0-9]{8})$/.exec(path))) {
    const g = games.get(m[1]);
    return g ? json(res, 200, gameJson(g)) : json(res, 404, { error: "Not found" });
  }
  if (path === "/api/games/export/_ids" && method === "POST") {
    const ids = (await readBody(req)).split(",");
    return ndjson(res, ids.flatMap((id) => (games.has(id) ? [gameJson(games.get(id), false)] : [])));
  }
  if ((m = /^\/api\/team\/([^/]+)$/.exec(path)) && method === "GET") {
    const t = teams.get(m[1]);
    if (!t) return json(res, 404, { error: "Not found" });
    return json(res, 200, {
      id: t.id,
      name: t.id,
      open: t.open,
      leaders: [...t.leaders].map((id) => ({ id, name: users.get(id)?.name ?? id })),
      nbMembers: t.members.size,
    });
  }
  if ((m = /^\/api\/swiss\/([A-Za-z0-9]+)$/.exec(path)) && method === "GET") {
    const s = swisses.get(m[1]);
    return s ? json(res, 200, swissJson(s)) : json(res, 404, { error: "Not found" });
  }
  if ((m = /^\/api\/swiss\/([A-Za-z0-9]+)\/results$/.exec(path))) {
    const s = swisses.get(m[1]);
    if (!s) return json(res, 404, {});
    const points = (id) =>
      [...games.values()]
        .filter((g) => g.tournamentId === s.id && colorOf(g, id))
        .reduce((p, g) => p + (g.winner === colorOf(g, id) ? 1 : !g.winner && g.status !== "started" ? 0.5 : 0), 0);
    const rows = [...s.joined].map((id) => ({ username: users.get(id).name, points: points(id) })).sort((a, b) => b.points - a.points);
    return ndjson(res, rows.map((r, i) => ({ rank: i + 1, points: r.points, tieBreak: 0, rating: 1500, username: r.username })));
  }

  // Routes avec token
  const me = who(req);
  if (!me) return json(res, 401, { error: "No such token" });

  if (path === "/api/account") return json(res, 200, { id: me, username: users.get(me).name });

  if (path === "/api/stream/event") {
    streams.get(me)?.close();
    const send = openNdjson(res);
    const entry = { send, close: () => res.end() };
    streams.set(me, entry);
    res.on("close", () => streams.get(me) === entry && streams.delete(me));
    for (const c of challenges.values()) if (c.status === "created" && c.to === me) send({ type: "challenge", challenge: challengeJson(c) });
    for (const g of games.values()) if (g.status === "started" && colorOf(g, me)) send({ type: "gameStart", game: { gameId: g.id } });
    return;
  }

  if ((m = /^\/api\/team\/([^/]+)\/users$/.exec(path))) {
    const t = teams.get(m[1]);
    if (!t) return json(res, 404, {});
    return ndjson(res, [...t.members].map((id) => ({ id, name: users.get(id)?.name ?? id })));
  }
  if ((m = /^\/api\/team\/([^/]+)\/requests$/.exec(path))) {
    const t = teams.get(m[1]);
    if (!t || !t.leaders.has(me)) return json(res, 403, {});
    // Équipe d'une classe : l'enseignant est chef, mais sans le droit sur les demandes.
    if (t.clas) return json(res, 400, { error: "Insufficient team permissions" });
    return json(
      res,
      200,
      [...t.requests].map(([id, r]) => ({ request: { teamId: t.id, userId: id, date: r.date, message: r.message }, user: { id, username: users.get(id).name } })),
    );
  }
  if ((m = /^\/api\/team\/([^/]+)\/request\/([^/]+)\/(accept|decline)$/.exec(path)) && method === "POST") {
    const t = teams.get(m[1]);
    if (!t || !t.leaders.has(me)) return json(res, 403, {});
    if (!t.requests.delete(m[2])) return json(res, 400, { error: "No request" });
    if (m[3] === "accept") t.members.add(m[2]);
    log.push({ what: "team-request", user: m[2], answer: m[3] });
    return json(res, 200, { ok: true });
  }

  if ((m = /^\/api\/challenge\/([a-z0-9_-]+)$/.exec(path)) && method === "POST") {
    const p = form(await readBody(req));
    if (!users.has(m[1])) return json(res, 400, { error: "No such user" });
    const c = createChallenge(me, m[1], Number(p["clock.limit"]), p.color ?? "random");
    c.params = p;
    const send = openNdjson(res);
    send({ ...challengeJson(c), challenge: challengeJson(c) });
    c.done = (status) => {
      send({ done: status });
      res.end();
    };
    res.on("close", () => {
      if (c.status === "created") {
        c.status = "canceled";
        emit(c.to, { type: "challengeCanceled", challenge: challengeJson(c) });
      }
    });
    return;
  }
  if ((m = /^\/api\/challenge\/([A-Za-z0-9]{8})\/(show|accept|decline|cancel)$/.exec(path))) {
    const c = challenges.get(m[1]);
    if (!c) return json(res, 404, { error: "Not found" });
    if (m[2] === "show") return json(res, 200, challengeJson(c));
    if (c.status !== "created") return json(res, 400, { error: "Challenge not open" });
    if (m[2] === "accept") {
      if (c.to !== me) return json(res, 403, {});
      const challengerWhite = c.color === "white" || (c.color === "random" && Math.random() < 0.5);
      finishChallenge(c, "accepted");
      createGame({ id: c.id, white: challengerWhite ? c.from : c.to, black: challengerWhite ? c.to : c.from, limit: c.limit });
    } else if (m[2] === "decline") {
      if (c.to !== me) return json(res, 403, {});
      c.reason = form(await readBody(req)).reason ?? "generic";
      finishChallenge(c, "declined");
      emit(c.from, { type: "challengeDeclined", challenge: challengeJson(c) });
      log.push({ what: "decline", id: c.id, by: me, reason: c.reason });
    } else {
      if (c.from !== me) return json(res, 403, {});
      finishChallenge(c, "canceled");
      emit(c.to, { type: "challengeCanceled", challenge: challengeJson(c) });
    }
    return json(res, 200, { ok: true });
  }

  if ((m = /^\/api\/board\/game\/stream\/([A-Za-z0-9]{8})$/.exec(path))) {
    const g = games.get(m[1]);
    if (!g) return json(res, 404, { error: "Not found" });
    const send = openNdjson(res);
    send.user = me;
    send.close = () => res.end();
    send({
      type: "gameFull",
      id: g.id,
      rated: false,
      variant: { key: "standard" },
      speed: "rapid",
      white: { ...userJson(g.white), rating: 1500 },
      black: { ...userJson(g.black), rating: 1500 },
      clock: { initial: g.limit * 1000, increment: 0 },
      initialFen: "startpos",
      createdAt: g.createdAt,
      // Le vrai gameFull ne donne tournamentId que pour une arène, jamais pour un suisse
      // (vérifié dans le code de Lichess) : l'appli doit s'en passer.
      state: stateJson(g),
    });
    // Le vrai flux contient le chat : l'appli doit le jeter (règle 1).
    send({ type: "chatLine", room: "player", username: "intrus", text: "MESSAGE-INTERDIT" });
    if (g.status !== "started") return res.end();
    g.watchers.add(send);
    res.on("close", () => g.watchers.delete(send));
    return;
  }
  if ((m = /^\/api\/board\/game\/([A-Za-z0-9]{8})\/(move\/([a-h][1-8][a-h][1-8][qrbn]?)|resign|abort|draw\/(yes|no)|claim-victory)$/.exec(path)) && method === "POST") {
    const g = games.get(m[1]);
    if (!g) return json(res, 404, { error: "Not found" });
    const color = colorOf(g, me);
    if (!color) return json(res, 403, {});
    if (g.status !== "started") return json(res, 400, { error: "Game over" });
    const action = m[2];
    if (m[3]) {
      const error = playMove(g, me, m[3]);
      return error ? json(res, 400, { error }) : json(res, 200, { ok: true });
    }
    if (action === "resign") endGame(g, "resign", color === "white" ? "black" : "white");
    else if (action === "abort") {
      const played = g.uci.length >= (color === "white" ? 1 : 2);
      if (played) return json(res, 400, { error: "Too late to abort" });
      endGame(g, "aborted");
    } else if (m[4]) {
      if (m[4] === "yes") {
        if (g.drawOffer && g.drawOffer !== color) endGame(g, "draw");
        else {
          g.drawOffer = color;
          broadcast(g);
        }
      } else if (g.drawOffer && g.drawOffer !== color) {
        g.drawOffer = null;
        broadcast(g);
      }
    } else {
      if (!g.gone || g.gone.user === me) return json(res, 400, { error: "Opponent is still here" });
      endGame(g, "timeout", color);
    }
    log.push({ what: "board", id: g.id, by: me, action });
    return json(res, 200, { ok: true });
  }

  if ((m = /^\/api\/swiss\/new\/([^/]+)$/.exec(path)) && method === "POST") {
    const t = teams.get(m[1]);
    if (!t || !t.leaders.has(me)) return json(res, 403, { error: "Not a team leader" });
    const p = form(await readBody(req));
    const s = {
      id: newId(),
      team: t.id,
      name: p.name,
      limit: Number(p["clock.limit"]),
      nbRounds: Number(p.nbRounds),
      startsAt: Number(p.startsAt),
      roundInterval: Number(p.roundInterval),
      rated: p.rated,
      chatFor: p.chatFor,
      allowList: (p["conditions.allowList"] ?? "").split(",").filter(Boolean),
      status: "created",
      round: 0,
      joined: new Set(),
      nextRoundAt: null,
    };
    swisses.set(s.id, s);
    log.push({ what: "swiss-new", id: s.id, params: p });
    return json(res, 200, swissJson(s));
  }
  if ((m = /^\/api\/swiss\/([A-Za-z0-9]+)\/(join|withdraw|terminate|schedule-next-round)$/.exec(path)) && method === "POST") {
    const s = swisses.get(m[1]);
    if (!s) return json(res, 404, {});
    const p = form(await readBody(req));
    if (m[2] === "join") {
      if (!s.allowList.includes(me) || !teams.get(s.team).members.has(me)) return json(res, 400, { error: "Not allowed" });
      s.joined.add(me);
    } else if (m[2] === "withdraw") s.joined.delete(me);
    else if (!teams.get(s.team).leaders.has(me)) return json(res, 403, {});
    else if (m[2] === "terminate") s.status = "finished";
    else s.nextRoundAt = Number(p.date);
    log.push({ what: "swiss-" + m[2], id: s.id, by: me });
    return json(res, 200, { ok: true });
  }

  return json(res, 404, { error: `mock : ${method} ${path} inconnu` });
}

function swissJson(s) {
  return {
    id: s.id,
    name: s.name,
    status: s.status,
    round: s.round,
    nbRounds: s.nbRounds,
    nbPlayers: s.joined.size,
    nbOngoing: [...games.values()].filter((g) => g.tournamentId === s.id && g.status === "started").length,
    startsAt: new Date(s.startsAt).toISOString(),
    ...(s.nextRoundAt ? { nextRound: { at: new Date(s.nextRoundAt).toISOString(), in: Math.round((s.nextRoundAt - Date.now()) / 1000) } } : {}),
  };
}

createServer((req, res) => {
  if (!req.headers["user-agent"]?.startsWith("pomachess/") && !req.url.startsWith("/_mock/") && !req.url.startsWith("/oauth")) {
    // L'appli doit toujours envoyer son User-Agent.
    log.push({ what: "no-user-agent", url: req.url });
  }
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: String(error) });
  });
}).listen(PORT, () => console.log(`Faux Lichess sur http://localhost:${PORT}`));
