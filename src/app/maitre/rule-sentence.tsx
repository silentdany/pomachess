"use client";

import { useEffect, useRef, useState } from "react";

import { type Rule, ruleSentence } from "@/lib/rules";

import styles from "./maitre.module.css";

/** Ce que donnent les réglages du formulaire autour, en une phrase, avant d'enregistrer. */
export function RuleSentence({ initial }: { initial: Rule }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [rule, setRule] = useState(initial);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () => {
      const f = new FormData(form);
      const limited = f.has("horaires");
      setRule({
        clocks: f.getAll("cadence").map(Number),
        playFrom: limited ? String(f.get("de")) : null,
        playUntil: limited ? String(f.get("a")) : null,
        weekend: f.has("weekend"),
        openToSchool: f.get("ouvert") === "ecole",
      });
    };
    form.addEventListener("input", read);
    return () => form.removeEventListener("input", read);
  }, []);

  return (
    <p ref={ref} className={styles.sentence} aria-live="polite">
      {ruleSentence(rule)}
    </p>
  );
}
