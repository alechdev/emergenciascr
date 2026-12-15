CREATE TABLE "incident_geocoding_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"incidentId" integer NOT NULL,
	"status" text NOT NULL,
	"model" text NOT NULL,
	"addressHash" text NOT NULL,
	"input" jsonb NOT NULL,
	"latitude" numeric,
	"longitude" numeric,
	"source" text,
	"precision" text,
	"matchedLabel" text,
	"reasoning" text,
	"rejectionReason" text,
	"error" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stepCount" integer DEFAULT 0 NOT NULL,
	"photonCalls" integer DEFAULT 0 NOT NULL,
	"googleCalls" integer DEFAULT 0 NOT NULL,
	"offsetCalls" integer DEFAULT 0 NOT NULL,
	"inputTokens" integer,
	"outputTokens" integer,
	"totalTokens" integer,
	"durationMs" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "coordinatesSource" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "coordinatesPrecision" text;--> statement-breakpoint
CREATE INDEX "incident_geocoding_runs_incident_created_idx" ON "incident_geocoding_runs" USING btree ("incidentId","createdAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "incident_geocoding_runs_status_created_idx" ON "incident_geocoding_runs" USING btree ("status","createdAt" DESC NULLS LAST);