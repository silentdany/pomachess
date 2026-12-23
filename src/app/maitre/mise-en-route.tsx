import Link from "next/link";

import { Icon } from "@/components/icon";
import { isClassTeam } from "@/lib/lichess-class";

import styles from "./mise-en-route.module.css";

// Liste de mise en route du tableau de bord : chaque étape se coche toute seule d'après
// l'état réel (club, groupes, élèves placés). Elle disparaît quand l'école est prête.

type Step = { title: string; text: string; done: boolean; href?: string; external?: boolean; cta?: string };

export function MiseEnRoute({
  teamId,
  hasMembers,
  hasGroups,
  hasPlaced,
}: {
  teamId: string;
  hasMembers: boolean;
  hasGroups: boolean;
  hasPlaced: boolean;
}) {
  const steps: Step[] = [
    {
      title: "Comptes élèves",
      text: "Dans Lichess Classes. Laissez les messages entre élèves décochés.",
      done: hasMembers,
      href: "https://lichess.org/class",
      external: true,
      cta: "Lichess Classes",
    },
    {
      title: isClassTeam(teamId) ? "Élèves dans l'équipe" : "Élèves dans le club",
      text: isClassTeam(teamId)
        ? "Ils y entrent tout seuls, avec la classe."
        : "Chacun demande à rejoindre le club. Vous acceptez ici.",
      done: hasMembers,
      href: `https://lichess.org/team/${teamId}`,
      external: true,
      cta: "Page de l'équipe",
    },
    { title: "Un groupe", text: "Une classe, un créneau ou un niveau.", done: hasGroups, href: "#groupes", cta: "Créer" },
    { title: "Élèves placés", text: "Ajoutez-les depuis la page du groupe.", done: hasPlaced },
  ];
  const count = steps.filter((s) => s.done).length;
  if (count === steps.length) return null;

  return (
    <section className={`spine-row ${styles.box}`} aria-labelledby="mise-en-route">
      <div className={styles.head}>
        <h2 id="mise-en-route" className="spine-title">
          Mise en route
        </h2>
        <span className={styles.count}>
          {count} sur {steps.length}
        </span>
        <div className={styles.meter} aria-hidden>
          <span style={{ width: `${(count / steps.length) * 100}%` }} />
        </div>
      </div>
      <ol className={styles.steps}>
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? `${styles.step} ${styles.done}` : styles.step}>
            <span className={styles.mark} aria-hidden>
              {s.done ? <Icon name="check" size={18} /> : i + 1}
            </span>
            <span className={styles.stepTitle}>
              {s.title}
              <span className="sr-only">{s.done ? " (fait)" : " (à faire)"}</span>
            </span>
            <span className={styles.stepText}>{s.text}</span>
            {!s.done &&
              s.href &&
              (s.external ? (
                <a href={s.href} target="_blank" rel="noreferrer" className={styles.link}>
                  {s.cta} <Icon name="external" size={14} />
                </a>
              ) : (
                <a href={s.href} className={styles.link}>
                  {s.cta} <Icon name="chevron-right" size={14} />
                </a>
              ))}
          </li>
        ))}
      </ol>
      <p className={styles.foot}>
        <Icon name="printer" size={16} />
        Pour les familles, un mot tout prêt à imprimer :{" "}
        <Link href="/maitre/familles">Mot aux familles</Link>
      </p>
    </section>
  );
}
