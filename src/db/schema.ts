// Schéma de la base. Règle 2 du CLAUDE.md : uniquement des identifiants Lichess,
// des noms de groupes et des réglages. Jamais de prénom, d'email, d'âge ni de partie.
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { CLOCKS } from "../lib/rules";

export const staffRole = pgEnum("staff_role", ["teacher", "co_teacher"]);
export const ruleScope = pgEnum("rule_scope", ["group", "school"]);
export const eventKind = pgEnum("event_kind", ["round", "swiss"]);
export const eventStatus = pgEnum("event_status", [
  "planned",
  "running",
  "finished",
  "cancelled",
]);

/** Cadences proposées, en minutes. Toutes passent par la Board API (rapide ou classique). */
export const ALLOWED_CLOCKS = CLOCKS;

// Id Lichess = pseudo en minuscules (2 à 30 caractères, lettres, chiffres, _ et -).
const lichessIdCheck = (name: string, column: AnyPgColumn) =>
  check(name, sql`${column} ~ '^[a-z0-9][a-z0-9_-]{1,29}$'`);

export const schools = pgTable("schools", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  lichessTeamId: text("lichess_team_id").notNull().unique(),
  // Les horaires de jeu sont en heure locale de l'école, pas en UTC.
  timezone: text("timezone").notNull().default("Europe/Paris"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staff = pgTable(
  "staff",
  {
    lichessId: text("lichess_id").notNull(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    role: staffRole("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.lichessId, t.schoolId] }),
    lichessIdCheck("staff_lichess_id_format", t.lichessId),
  ],
);

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slotLabel: text("slot_label"),
  },
  (t) => [unique("groups_school_name").on(t.schoolId, t.name)],
);

export const members = pgTable(
  "members",
  {
    lichessId: text("lichess_id").notNull(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    paused: boolean("paused").notNull().default(false),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.lichessId] }),
    index("members_lichess_id").on(t.lichessId),
    lichessIdCheck("members_lichess_id_format", t.lichessId),
  ],
);

// Une règle par groupe (scope 'group') et au plus une règle d'école (scope 'school').
// Horaires nuls = pas de limite horaire.
export const groupRules = pgTable(
  "group_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .unique("group_rules_group")
      .references(() => groups.id, { onDelete: "cascade" }),
    scope: ruleScope("scope").notNull(),
    clocks: integer("clocks")
      .array()
      .notNull()
      .default(sql`'{10,15,30}'`),
    playFrom: time("play_from"),
    playUntil: time("play_until"),
    weekend: boolean("weekend").notNull().default(false),
    // « Qui peut-on défier ? » : false = seulement son groupe, true = toute l'école
    // (tous les élèves dont un groupe est lui aussi ouvert à l'école).
    openToSchool: boolean("open_to_school").notNull().default(false),
  },
  (t) => [
    check(
      "group_rules_scope_matches_group",
      sql`(${t.scope} = 'group') = (${t.groupId} is not null)`,
    ),
    check(
      "group_rules_clocks_allowed",
      sql`cardinality(${t.clocks}) > 0 and ${t.clocks} <@ '{${sql.raw(ALLOWED_CLOCKS.join(","))}}'::int[]`,
    ),
    check(
      "group_rules_hours",
      sql`(${t.playFrom} is null and ${t.playUntil} is null) or (${t.playFrom} is not null and ${t.playUntil} is not null and ${t.playFrom} < ${t.playUntil})`,
    ),
    uniqueIndex("group_rules_one_per_school")
      .on(t.schoolId)
      .where(sql`${t.scope} = 'school'`),
  ],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => schools.id, { onDelete: "cascade" }),
    kind: eventKind("kind").notNull(),
    // Id du bulk pairing ou du tournoi suisse côté Lichess, connu une fois créé.
    lichessId: text("lichess_id"),
    status: eventStatus("status").notNull().default("planned"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("events_kind_lichess_id").on(t.kind, t.lichessId),
    index("events_school_id").on(t.schoolId),
  ],
);
