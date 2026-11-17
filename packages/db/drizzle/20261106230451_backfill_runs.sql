CREATE TABLE "backfill_days" (
	"id" serial PRIMARY KEY NOT NULL,
	"runId" integer NOT NULL,
	"day" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"completedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "backfill_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"runId" integer NOT NULL,
	"incidentId" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"completedAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "backfill_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"fromDate" date NOT NULL,
	"toDate" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"startedAt" timestamp with time zone,
	"finishedAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "backfill_days" ADD CONSTRAINT "backfill_days_runId_backfill_runs_id_fk" FOREIGN KEY ("runId") REFERENCES "public"."backfill_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backfill_items" ADD CONSTRAINT "backfill_items_runId_backfill_runs_id_fk" FOREIGN KEY ("runId") REFERENCES "public"."backfill_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "backfill_days_run_day_idx" ON "backfill_days" USING btree ("runId","day");--> statement-breakpoint
CREATE INDEX "backfill_days_status_idx" ON "backfill_days" USING btree ("status","runId");--> statement-breakpoint
CREATE UNIQUE INDEX "backfill_items_run_incident_idx" ON "backfill_items" USING btree ("runId","incidentId");--> statement-breakpoint
CREATE INDEX "backfill_items_status_idx" ON "backfill_items" USING btree ("status","runId");