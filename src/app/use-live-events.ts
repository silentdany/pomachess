"use client";

import { useEffect, useRef, useState } from "react";

import { type LiveEvent, readNdjson } from "@/lib/live";

/**
 * Garde ouvert le flux d'événements (/api/evenements) tant que la page est
 * affichée. C'est lui qui refuse côté serveur les défis hors périmètre : il doit
 * tourner sur toutes les pages de l'appli. Rend `true` quand le flux est actif.
 */
export function useLiveEvents(onEvent: (ev: LiveEvent) => void): boolean {
  const [live, setLive] = useState(false);
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let current: AbortController | null = null;
    let retry: number | undefined;

    async function connect() {
      if (stopped || running) return;
      running = true;
      current = new AbortController();
      let raison = "erreur";
      try {
        const res = await fetch("/api/evenements", { signal: current.signal, cache: "no-store" });
        if (res.status === 401) raison = "expiree";
        else if (res.ok && res.body) {
          for await (const ev of readNdjson<LiveEvent>(res.body)) {
            if (ev.type === "fin") raison = ev.raison;
            else if (ev.type === "pret") setLive(true);
            else handler.current(ev);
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
      // Renouvellement : tout de suite. Sinon on attend, et seulement si l'onglet est
      // visible (un autre onglet ouvert prend le flux : inutile de se le disputer).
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
  }, []);

  return live;
}
