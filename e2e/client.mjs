// Client de test : se connecte comme un vrai navigateur (cookies, OAuth via le faux
// Lichess), lit les pages, appelle les Server Actions et lit les flux ndjson.

import { readFileSync } from "node:fs";

export const APP = process.env.E2E_APP ?? "http://localhost:3001";
export const MOCK = process.env.E2E_MOCK ?? "http://localhost:4100";

// ---------- faux Lichess ----------

export async function mock(path, body) {
  const res = await fetch(`${MOCK}/_mock/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.json();
}

// ---------- Server Actions : id lu dans le manifeste du build ----------

let actionIds = null;
function actionId(name) {
  if (!actionIds) {
    const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8"));
    actionIds = new Map();
    for (const [id, entry] of Object.entries(manifest.node ?? {})) {
      const exported = entry.exportedName ?? Object.values(entry.exportedNames ?? {})[0];
      const file = entry.filename ?? Object.values(entry.filenames ?? {})[0] ?? "";
      if (exported) actionIds.set(`${file}#${exported}`, id);
    }
  }
  const hits = [...actionIds].filter(([key]) => key.endsWith(`#${name.split("#").pop()}`) && key.includes(name.split("#")[0]));
  if (hits.length !== 1) throw new Error(`Action ${name} : ${hits.length} correspondance(s)`);
  return hits[0][1];
}

// ---------- un « navigateur » ----------

export class Browser {
  constructor(label) {
    this.label = label;
    this.jar = new Map();
  }

  cookieHeader() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  keep(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => /max-age=0/i.test(a)) || value === "";
      if (expired) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }

  async fetch(path, init = {}) {
    const res = await fetch(path.startsWith("http") ? path : APP + path, {
      redirect: "manual",
      ...init,
      headers: { Cookie: this.cookieHeader(), ...(init.headers ?? {}) },
    });
    this.keep(res);
    return res;
  }

  /** Connexion complète : /auth/lichess → faux /oauth → /auth/callback. */
  async login(userId, espace = "eleve") {
    let res = await this.fetch(`/auth/lichess?espace=${espace}`);
    const oauth = new URL(res.headers.get("location"));
    this.lastScopes = oauth.searchParams.get("scope");
    oauth.searchParams.set("login_hint", userId);
    res = await fetch(oauth, { redirect: "manual" });
    const callback = res.headers.get("location");
    res = await this.fetch(callback);
    this.user = userId;
    return res.headers.get("location");
  }

  async page(path) {
    const res = await this.fetch(path);
    const html = await res.text();
    // Une redirection pendant le rendu en streaming arrive dans la page (NEXT_REDIRECT).
    const streamed = /NEXT_REDIRECT;(?:replace|push);([^;"\\]+)/.exec(html)?.[1] ?? null;
    return { status: res.status, location: res.headers.get("location") ?? streamed, redirected: Boolean(res.headers.get("location") ?? streamed), html };
  }

  /** Appelle une Server Action comme le fait React : POST sur la page, en-tête Next-Action. */
  async action(pagePath, name, args) {
    const isForm = args.at(-1) instanceof FormData;
    let body;
    const headers = {
      "Next-Action": actionId(name),
      Origin: APP,
      Accept: "text/x-component",
      "Next-Router-State-Tree": encodeURIComponent(JSON.stringify(["", { children: ["__PAGE__", {}] }, null, null, true])),
    };
    if (isForm) {
      // Encodage React (encodeReply) : le FormData devient « $K1 », ses champs « _1_nom ».
      // L'ordre compte : les champs d'abord, la racine « 0 » à la fin.
      body = new FormData();
      for (const [k, v] of args.at(-1)) body.append(`_1_${k}`, v);
      body.set("0", JSON.stringify([...args.slice(0, -1), "$K1"]));
    } else {
      body = JSON.stringify(args);
      headers["Content-Type"] = "text/plain;charset=UTF-8";
    }
    const res = await this.fetch(pagePath, { method: "POST", headers, body });
    const text = await res.text();
    // Résultat de l'action : la ligne « 0: » porte { a: "$@N" }, la ligne « N: » le résultat.
    const rows = new Map();
    for (const l of text.split("\n")) {
      const m = /^([0-9a-f]+):(.*)$/.exec(l);
      if (m) rows.set(m[1], m[2]);
    }
    const parse = (s) => {
      try {
        return JSON.parse(s);
      } catch {
        return s ?? null;
      }
    };
    let result = parse(rows.get("0"));
    if (result && typeof result === "object" && "a" in result) {
      const ref = /^\$@([0-9a-f]+)$/.exec(String(result.a));
      result = ref ? parse(rows.get(ref[1])) : result.a;
    }
    // Une action qui finit par redirect() renvoie l'en-tête x-action-redirect.
    const redirect = res.headers.get("x-action-redirect");
    if (redirect) result = { ok: true, redirect };
    return { status: res.status, result, raw: text, redirect };
  }

  /** Ouvre un flux ndjson et garde les événements reçus dans `events`. */
  stream(path, init = {}) {
    const controller = new AbortController();
    const events = [];
    const waiters = [];
    const done = (async () => {
      const res = await this.fetch(path, { ...init, signal: controller.signal });
      events.status = res.status;
      if (!res.body) return;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line) continue;
            const ev = JSON.parse(line);
            events.push(ev);
            for (const w of [...waiters]) if (w.test(ev)) w.resolve(ev);
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      }
    })().catch(() => {});
    return {
      events,
      done,
      close: () => controller.abort(),
      /** Attend un événement qui vérifie `test` (déjà reçu ou à venir). */
      wait(test, ms = 8000) {
        const found = events.find(test);
        if (found) return Promise.resolve(found);
        return new Promise((resolve, reject) => {
          const w = { test, resolve };
          waiters.push(w);
          setTimeout(() => reject(new Error(`Attente dépassée sur ${path}`)), ms);
        });
      },
    };
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Texte visible approximatif d'une page HTML (sans balises ni scripts). */
export function text(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}
