CREATE TABLE "event_groups" (
	"event_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	CONSTRAINT "event_groups_event_id_group_id_pk" PRIMARY KEY("event_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "event_pairings" (
	"event_id" uuid NOT NULL,
	"board" integer NOT NULL,
	"white" text NOT NULL,
	"black" text,
	"game_id" text,
	CONSTRAINT "event_pairings_event_id_board_pk" PRIMARY KEY("event_id","board"),
	CONSTRAINT "event_pairings_white_format" CHECK ("event_pairings"."white" ~ '^[a-z0-9][a-z0-9_-]{1,29}$'),
	CONSTRAINT "event_pairings_black_format" CHECK ("event_pairings"."black" ~ '^[a-z0-9][a-z0-9_-]{1,29}$'),
	CONSTRAINT "event_pairings_game_id_format" CHECK ("event_pairings"."game_id" ~ '^[A-Za-z0-9]{8}$')
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "clock_minutes" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_groups" ADD CONSTRAINT "event_groups_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_groups" ADD CONSTRAINT "event_groups_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_pairings" ADD CONSTRAINT "event_pairings_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_pairings_white" ON "event_pairings" USING btree ("white");--> statement-breakpoint
CREATE INDEX "event_pairings_black" ON "event_pairings" USING btree ("black");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_clock_allowed" CHECK ("events"."clock_minutes" in (10,15,30));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_swiss_has_id" CHECK (("events"."kind" = 'swiss') = ("events"."lichess_id" is not null));