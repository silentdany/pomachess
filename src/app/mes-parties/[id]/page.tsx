import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { EleveShell } from "@/app/eleve-shell";
import { Icon } from "@/components/icon";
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
  const me = { id: session.id, name: session.username };

  let game;
  try {
    game = await getPastGame(id);
  } catch {
    return (
      <EleveShell active="parties" me={me}>
        <div className={styles.page}>
          <p className="notice notice-accent">
            <Icon name="info" />
            <span>Lichess ne répond pas. Réessaie dans un moment.</span>
          </p>
          <Link className="btn btn-outline" href="/mes-parties">
            <Icon name="arrow-left" /> Mes parties
          </Link>
        </div>
      </EleveShell>
    );
  }
  // Seulement ses propres parties.
  if (!game || (game.white.id !== session.id && game.black.id !== session.id)) notFound();
  const color = game.white.id === session.id ? "white" : "black";
  const opponent = color === "white" ? game.black : game.white;

  return (
    <EleveShell active="parties" me={me}>
      <div className={styles.page}>
        <header className={styles.reviewHeader}>
          <Link className="btn btn-ghost btn-icon" href="/mes-parties" aria-label="Mes parties" title="Mes parties">
            <Icon name="arrow-left" />
          </Link>
          <h1 className={styles.reviewTitle}>
            {TITLES[outcomeFor(game, session.id)]} contre {opponent.name}
          </h1>
        </header>
        <Revue
          initialFen={game.initialFen}
          moves={game.moves}
          color={color}
          players={{
            white: { id: game.white.id ?? game.white.name, name: game.white.name },
            black: { id: game.black.id ?? game.black.name, name: game.black.name },
          }}
        />
      </div>
    </EleveShell>
  );
}
