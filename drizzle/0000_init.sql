CREATE TYPE "public"."event_kind" AS ENUM('round', 'swiss');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('planned', 'running', 'finished', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."rule_scope" AS ENUM('group', 'school');--> statement-breakpoint
CREATE TYPE "public"."staff_role" AS ENUM('teacher', 'co_teacher');--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"kind" "event_kind" NOT NULL,
	"lichess_id" text,
	"status" "event_status" DEFAULT 'planned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_kind_lichess_id" UNIQUE("kind","lichess_id")
);
--> statement-breakpoint
CREATE TABLE "group_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"group_id" uuid,
	"scope" "rule_scope" NOT NULL,
	"clocks" integer[] DEFAULT '{10,15,30}' NOT NULL,
	"play_from" time,
	"play_until" time,
	"weekend" boolean DEFAULT false NOT NULL,
	CONSTRAINT "group_rules_group" UNIQUE("group_id"),
	CONSTRAINT "group_rules_scope_matches_group" CHECK (("group_rules"."scope" = 'group') = ("group_rules"."group_id" is not null)),
	CONSTRAINT "group_rules_clocks_allowed" CHECK (cardinality("group_rules"."clocks") > 0 and "group_rules"."clocks" <@ '{10,15,30}'::int[]),
	CONSTRAINT "group_rules_hours" CHECK (("group_rules"."play_from" is null and "group_rules"."play_until" is null) or ("group_rules"."play_from" is not null and "group_rules"."play_until" is not null and "group_rules"."play_from" < "group_rules"."play_until"))
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slot_label" text,
	CONSTRAINT "groups_school_name" UNIQUE("school_id","name")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"lichess_id" text NOT NULL,
	"group_id" uuid NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_group_id_lichess_id_pk" PRIMARY KEY("group_id","lichess_id"),
	CONSTRAINT "members_lichess_id_format" CHECK ("members"."lichess_id" ~ '^[a-z0-9][a-z0-9_-]{1,29}$')
);
--> statement-breakpoint
CREATE TABLE "schools" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"lichess_team_id" text NOT NULL,
	"timezone" text DEFAULT 'Europe/Paris' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schools_lichess_team_id_unique" UNIQUE("lichess_team_id")
);
--> statement-breakpoint
CREATE TABLE "staff" (
	"lichess_id" text NOT NULL,
	"school_id" uuid NOT NULL,
	"role" "staff_role" NOT NULL,
	CONSTRAINT "staff_lichess_id_school_id_pk" PRIMARY KEY("lichess_id","school_id"),
	CONSTRAINT "staff_lichess_id_format" CHECK ("staff"."lichess_id" ~ '^[a-z0-9][a-z0-9_-]{1,29}$')
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_rules" ADD CONSTRAINT "group_rules_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_rules" ADD CONSTRAINT "group_rules_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_school_id" ON "events" USING btree ("school_id");--> statement-breakpoint
CREATE UNIQUE INDEX "group_rules_one_per_school" ON "group_rules" USING btree ("school_id") WHERE "group_rules"."scope" = 'school';--> statement-breakpoint
CREATE INDEX "members_lichess_id" ON "members" USING btree ("lichess_id");