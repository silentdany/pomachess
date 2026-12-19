"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { type ChallengeStreamEvent, type LiveEvent, readNdjson } from "@/lib/live";

import { accepterDefi, annulerDefi, refuserDefi } from "./actions";
import styles from "./classe.module.css";

type Status = { name: string; online: boolean; playing: boolean };
type Incoming = { id: string; de: { id: string; name: string }; minutes: number };
type Outgoing = { to: string; minutes: number; id?: string; abort: AbortController };

const STATUS_POLL_MS = 15_000;

export function ClasseLive({ friendIds, clocks }: { friendIds: string[]; clocks: readonly number[] }) {
  const router = useRouter();
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [incoming, setIncoming] = useState<Incoming[]>([]);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);

  const nameOf = useCallback((id: string) => statuses[id]?.name ?? id, [statuses]);
  const goToGame = useCallback((gameId: string) => router.push(`/partie/${gameId}`), [router]);
  const outgoingRef = useRef(outgoing);
  useEffect(() => {
    outgoingRef.current = outgoing;
  }, [outgoing]);

  // ---------- Flux d'événements (défis reçus, débuts de partie) ----------
  useEffect(() => {
    let stopped = false;
    let running = false;
    let current: AbortController | null = null;
    let retry: number | undefined;

    function handle(ev: LiveEvent) {
      switch (ev.type) {
        case "pret":
          setLive(true);
          break;
        case "defi-recu":
          setIncoming((list) =>
            list.some((c) => c.id === ev.id) ? list : [...list, { id: ev.id, de: ev.de, minutes: ev.minutes }],
          );
          break;
        case "defi-fini":
          setIncoming((list) => list.filter((c) => c.id !== ev.id));
          break;
        case "partie":
          goToGame(ev.gameId);
          break;
      }
    }

    async function connect() {
      if (stopped || running) return;
      running = true;
      current = new AbortController();
      let raison: string = "erreur";
      try {
        const res = await fetch("/api/evenements", { signal: current.signal, cache: "no-store" });
        if (res.status === 401) raison = "expiree";
        else if (res.ok && res.body) {
          for await (const ev of readNdjson<LiveEvent>(res.body)) {
            if (ev.type === "fin") raison = ev.raison;
            else handle(ev);
          }
        }
      } catch {
        // coupure réseau ou arrêt volontaire
      }
      running = false;
      setLive(false);
      if (stopped) return;
      if (raison === "expiree") {
        // Route handler qui efface le cookie : il faut une vraie navigation, pas le routeur.
        window.location.href = new URL("/auth/expiree", window.location.origin).href;
        return;
      }
      // Renouvellement : tout de suite. Sinon on attend, et seulement si l'onglet est visible
      // (un autre onglet ouvert prend le flux : inutile de se le disputer).
      const delay = raison === "renouveler" ? 0 : raison === "remplace" ? 5_000 : 10_000;
      retry = window.setTimeout(() => {
        if (document.visibilityState === "visible") void connect();
      }, delay);
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") void connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    void connect();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      current?.abort();
    };
  }, [goToGame]);

  // ---------- Statuts des copains ----------
  useEffect(() => {
    if (friendIds.length === 0) return;
    let stopped = false;
    async function poll() {
      try {
        const res = await fetch("/api/copains/statuts", { cache: "no-store" });
        if (!res.ok) return;
        const list = (await res.json()) as ({ id: string } & Status)[];
        if (!stopped) setStatuses(Object.fromEntries(list.map((s) => [s.id, s])));
      } catch {
        // on réessaiera au prochain tour
      }
    }
    void poll();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, STATUS_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [friendIds]);

  // Si l'élève quitte la page en attendant, le défi est abandonné.
  useEffect(() => () => outgoingRef.current?.abort.abort(), []);

  // ---------- Actions ----------
  async function challenge(friendId: string, minutes: number) {
    setPicking(null);
    setNotice(null);
    const abort = new AbortController();
    setOutgoing({ to: friendId, minutes, abort });
    let gameId: string | undefined;
    let createdId: string | undefined;
    try {
      const res = await fetch("/api/defi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adversaire: friendId, minutes }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        setNotice("Tu ne peux pas défier ce copain maintenant.");
      } else {
        for await (const ev of readNdjson<ChallengeStreamEvent>(res.body)) {
          if (ev.type === "defi-cree") {
            createdId = ev.id;
            setOutgoing((o) => (o && o.abort === abort ? { ...o, id: ev.id } : o));
          } else if (ev.type === "defi-fin") {
            if (ev.etat === "accepte") gameId = createdId;
            else if (ev.etat === "refuse") setNotice(`${nameOf(friendId)} ne peut pas jouer maintenant.`);
            else if (ev.etat === "expire") setNotice(`${nameOf(friendId)} n'a pas répondu.`);
          } else if (ev.type === "erreur") {
            setNotice(ev.message);
          }
        }
      }
    } catch {
      // annulé par l'élève
    }
    setOutgoing((o) => (o && o.abort === abort ? null : o));
    // L'id de la partie est celui du défi.
    if (gameId) goToGame(gameId);
  }

  async function cancel() {
    const o = outgoing;
    if (!o) return;
    setOutgoing(null);
    o.abort.abort();
    if (o.id) await annulerDefi(o.id);
  }

  async function answer(c: Incoming, yes: boolean) {
    setBusy(true);
    setNotice(null);
    const result = yes ? await accepterDefi(c.id) : await refuserDefi(c.id);
    setBusy(false);
    setIncoming((list) => list.filter((x) => x.id !== c.id));
    if (!result.ok) setNotice(result.message);
    else if (yes) goToGame(c.id);
  }

  const challengeIn = incoming[0];

  return (
    <>
      {challengeIn && (
        <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="defi-titre">
          <div className={styles.dialog}>
            <div className={styles.dialogIcon} aria-hidden>
              ♞
            </div>
            <h2 id="defi-titre" className={styles.dialogTitle}>
              {challengeIn.de.name} veut jouer !
            </h2>
            <p className={styles.dialogClock}>{challengeIn.minutes} min</p>
            <div className={styles.dialogActions}>
              <button
                className={styles.yes}
                type="button"
                disabled={busy}
                autoFocus
                onClick={() => answer(challengeIn, true)}
              >
                Oui
              </button>
              <button
                className={styles.secondary}
                type="button"
                disabled={busy}
                onClick={() => answer(challengeIn, false)}
              >
                Pas maintenant
              </button>
            </div>
          </div>
        </div>
      )}

      {outgoing && (
        <div className={styles.waiting} role="status">
          <span>
            Défi envoyé à <strong>{nameOf(outgoing.to)}</strong> ({outgoing.minutes} min). On attend…
          </span>
          <button className={styles.secondary} type="button" onClick={cancel}>
            Annuler
          </button>
        </div>
      )}

      {notice && (
        <p className={styles.note} role="alert">
          {notice}
        </p>
      )}

      <section aria-labelledby="copains">
        <h2 id="copains" className={styles.subtitle}>
          Mes copains
          {!live && <span className={styles.offline}> · connexion…</span>}
        </h2>
        {friendIds.length === 0 ? (
          <p className={styles.note}>Pas encore de copains. Ton maître va t&apos;ajouter à un groupe.</p>
        ) : (
          <ul className={styles.grid}>
            {friendIds.map((id) => {
              const s = statuses[id];
              const state = !s ? "inconnu" : s.playing ? "partie" : s.online ? "en-ligne" : "hors-ligne";
              const canChallenge = state === "en-ligne" && !outgoing && live;
              return (
                <li key={id} className={styles.friend}>
                  <div className={styles.friendHead}>
                    <span className={styles.avatar} aria-hidden>
                      {nameOf(id).charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <div className={styles.name}>{nameOf(id)}</div>
                      <StatusLabel state={state} />
                    </div>
                  </div>
                  {picking === id ? (
                    <div className={styles.clocks} role="group" aria-label="Choisis le temps">
                      {clocks.map((m) => (
                        <button key={m} className={styles.clock} type="button" onClick={() => challenge(id, m)}>
                          {m} min
                        </button>
                      ))}
                    </div>
                  ) : (
                    <button
                      className={styles.challenge}
                      type="button"
                      disabled={!canChallenge}
                      onClick={() => setPicking(id)}
                    >
                      Défier
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function StatusLabel({ state }: { state: "inconnu" | "partie" | "en-ligne" | "hors-ligne" }) {
  // Lisible sans la couleur : forme + texte.
  const [shape, label] =
    state === "en-ligne"
      ? ["●", "En ligne"]
      : state === "partie"
        ? ["■", "En partie"]
        : state === "hors-ligne"
          ? ["○", "Hors ligne"]
          : ["…", ""];
  return (
    <span className={`${styles.status} ${styles[state]}`}>
      <span aria-hidden>{shape}</span> {label}
    </span>
  );
}
