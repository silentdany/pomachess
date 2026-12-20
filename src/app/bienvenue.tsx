"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Icon } from "@/components/icon";
import { LogoMark } from "@/components/logo";

import styles from "./bienvenue.module.css";

// Découverte de l'appli pour l'élève : quatre écrans dessinés, très peu de mots.
// Ouverte seule à la première visite (souvenir gardé dans le navigateur, rien en base),
// puis à la demande par le bouton « ? » de l'en-tête.

const KEY = "pomachess:bienvenue";
export const OPEN_EVENT = "pomachess:aide";

type Step = { title: string; text: string; art: () => React.ReactNode };

const STEPS: Step[] = [
  {
    title: "Bienvenue !",
    text: "Ici, tu joues aux échecs avec les copains de ton école.",
    art: () => <LogoMark size={132} />,
  },
  {
    title: "Choisis un copain",
    text: "Le rond plein veut dire : il est là. Touche Défier.",
    art: ArtCopains,
  },
  {
    title: "Choisis le temps",
    text: "Ton copain dit oui, et la partie commence.",
    art: ArtTemps,
  },
  {
    title: "On joue sans messages",
    text: "Pas de messages pendant les parties. Gagner ou perdre, on reste copains.",
    art: ArtPlateau,
  },
];

/** Bouton « ? » de l'en-tête : rouvre la découverte. */
export function AideButton() {
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      aria-label="Aide"
      title="Aide"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      <Icon name="help" />
    </button>
  );
}

// Souvenir « déjà vu » dans le navigateur. Côté serveur, et si le stockage est
// bloqué, on fait comme s'il était vu : la découverte ne s'impose jamais.
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function readSeen() {
  try {
    return localStorage.getItem(KEY) === "vu";
  } catch {
    return true;
  }
}
function markSeen() {
  try {
    localStorage.setItem(KEY, "vu");
  } catch {}
  for (const cb of listeners) cb();
}

export function Bienvenue() {
  const seen = useSyncExternalStore(subscribe, readSeen, () => true);
  const [asked, setAsked] = useState(false);
  const [step, setStep] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const open = asked || !seen;

  useEffect(() => {
    const show = () => {
      setStep(0);
      setAsked(true);
    };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  useEffect(() => {
    if (open) nextRef.current?.focus();
  }, [open, step]);

  if (!open) return null;

  const close = () => {
    markSeen();
    setAsked(false);
    setStep(0);
  };
  const last = step === STEPS.length - 1;
  const s = STEPS[step];

  return (
    <div
      className={`scrim scrim-sheet ${styles.scrim}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        if (e.key === "ArrowRight" && !last) setStep(step + 1);
        if (e.key === "ArrowLeft" && step > 0) setStep(step - 1);
      }}
    >
      <div className={`dialog ${styles.card}`} role="dialog" aria-modal="true" aria-labelledby="bienvenue-titre">
        <div className={styles.art} key={step} aria-hidden>
          {s.art()}
        </div>
        <h2 id="bienvenue-titre" className={styles.title}>
          {s.title}
        </h2>
        <p className={styles.text}>{s.text}</p>

        <div className={styles.dots} role="img" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? `${styles.dot} ${styles.dotOn}` : styles.dot} />
          ))}
        </div>

        <div className={styles.actions}>
          {step > 0 ? (
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => setStep(step - 1)}>
              <Icon name="chevron-left" /> Retour
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-lg" onClick={close}>
              Passer
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => (last ? close() : setStep(step + 1))}
          >
            {last ? "C'est parti !" : "Suivant"}
            {!last && <Icon name="chevron-right" />}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Dessins : des morceaux de la vraie interface, en petit ----------

function MiniCopain({ name, hue, status, cta }: { name: string; hue: number; status: "on" | "off"; cta?: boolean }) {
  return (
    <span className={cta ? `${styles.mini} ${styles.miniCta}` : styles.mini}>
      <span className={styles.miniAvatar} style={{ background: `hsl(${hue} 62% 88%)`, color: `hsl(${hue} 55% 24%)` }}>
        {name[0]}
      </span>
      <span className={styles.miniName}>{name}</span>
      <span className={styles.miniStatus}>
        <span className={status === "on" ? styles.on : styles.off} /> {status === "on" ? "En ligne" : "Absent"}
      </span>
      {cta && <span className={styles.miniBtn}>Défier</span>}
    </span>
  );
}

function ArtCopains() {
  return (
    <span className={styles.copains}>
      <MiniCopain name="Léa" hue={340} status="off" />
      <MiniCopain name="Sami" hue={150} status="on" cta />
      <MiniCopain name="Noé" hue={40} status="off" />
    </span>
  );
}

function ArtTemps() {
  return (
    <span className={styles.temps}>
      {[10, 15, 30].map((m) => (
        <span key={m} className={m === 10 ? `${styles.chip} ${styles.chipOn}` : styles.chip}>
          <Icon name="clock" size={22} />
          {m} min
        </span>
      ))}
    </span>
  );
}

const ART_PIECES: Record<number, string> = { 1: "♚", 6: "♟", 9: "♞", 14: "♙", 18: "♘", 23: "♔" };

function ArtPlateau() {
  return (
    <span className={styles.plateau}>
      {Array.from({ length: 25 }, (_, i) => (
        <span key={i} className={(Math.floor(i / 5) + (i % 5)) % 2 === 0 ? styles.sqLight : styles.sqDark}>
          {ART_PIECES[i]}
        </span>
      ))}
    </span>
  );
}
