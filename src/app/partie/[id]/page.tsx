import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { GAME_ID } from "@/lib/lichess";
import { getSession } from "@/lib/session";

import styles from "./partie.module.css";
import { Plateau } from "./plateau";

export const metadata: Metadata = { title: "Partie" };

// Dépend de la session et de la partie demandée : rendu à la requête.
export const instant = false;

export default async function Partie({ params }: PageProps<"/partie/[id]">) {
  const { id } = await params;
  if (!GAME_ID.test(id)) notFound();
  if (!(await getSession())) redirect("/");

  return (
    <main className={`feutre ${styles.main}`}>
      <Plateau gameId={id} />
    </main>
  );
}
