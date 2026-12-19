import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { outcomeFor } from "@/lib/activity-logic";
import { GAME_ID, getPastGame } from "@/lib/lichess";
import { getSession } from "@/lib/session";

import styles from "../mes-parties.module.css";
import { Revue } from "./revue";

export const metadata: Metadata = { title: "Revoir la partie" };

// Lue en direct sur Lichess : rendu à la requête.
export const instant = false;

const TITLES = { gagnee: "Tu as gagné", perdue: "Tu as perdu", nulle: "Partie nulle", annulee: "Partie annulée" };

export default async function RevoirPartie({ params }: PageProps<"/mes-parties/[id]">) {
  const { id } = await params;
  if (!GAME_ID.test(id)) notFound();
  const session = await getSession();
  if (!session) redirect("/");

  let game;
  try {
    game = await getPastGame(id);
  } catch {
    return (
      <main className={styles.page}>
        <p className={styles.note}>Lichess ne répond pas. Réessaie dans un moment.</p>
        <Link className={styles.back} href="/mes-parties">
          ← Mes parties
        </Link>
      </main>
    );
  }
  // Seulement ses propres parties.
  if (!game || (game.white.id !== session.id && game.black.id !== session.id)) notFound();
  const color = game.white.id === session.id ? "white" : "black";
  const opponent = color === "white" ? game.black : game.white;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          {TITLES[outcomeFor(game, session.id)]} contre {opponent.name}
        </h1>
        <Link className={styles.back} href="/mes-parties">
          ← Mes parties
        </Link>
      </header>
      <Revue
        initialFen={game.initialFen}
        moves={game.moves}
        color={color}
        names={{ white: game.white.name, black: game.black.name }}
      />
    </main>
  );
}
