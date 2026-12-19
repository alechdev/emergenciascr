CREATE TABLE "incident_news_articles" (
	"incidentId" integer NOT NULL,
	"articleId" bigint NOT NULL,
	"confidence" double precision NOT NULL,
	"reason" text NOT NULL,
	"matchRunId" bigint,
	"matchedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incident_news_articles_incidentId_articleId_pk" PRIMARY KEY("incidentId","articleId")
);
--> statement-breakpoint
CREATE TABLE "incident_stories" (
	"incidentId" integer PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"headline" text NOT NULL,
	"summary" text NOT NULL,
	"bodyMarkdown" text DEFAULT '' NOT NULL,
	"sourceArticleIds" bigint[] DEFAULT '{}' NOT NULL,
	"inputHash" text NOT NULL,
	"model" text NOT NULL,
	"inputTokens" integer,
	"outputTokens" integer,
	"totalTokens" integer,
	"durationMs" integer NOT NULL,
	"error" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_articles" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"outlet" text NOT NULL,
	"externalId" text,
	"canonicalUrl" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text,
	"contentText" text NOT NULL,
	"contentHash" text NOT NULL,
	"section" text,
	"author" text,
	"imageUrl" text,
	"publishedAt" timestamp with time zone NOT NULL,
	"modifiedAt" timestamp with time zone,
	"fetchedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"keywordHits" text[] DEFAULT '{}' NOT NULL,
	"status" text NOT NULL,
	"gateProbability" double precision,
	"gateCategory" text,
	"gateModel" text,
	"gateCheckedAt" timestamp with time zone,
	"matchAttempts" integer DEFAULT 0 NOT NULL,
	"lastMatchAttemptAt" timestamp with time zone,
	"lastError" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "news_articles_canonicalUrl_unique" UNIQUE("canonicalUrl")
);
--> statement-breakpoint
CREATE TABLE "news_match_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"articleId" bigint NOT NULL,
	"status" text NOT NULL,
	"model" text NOT NULL,
	"contentHash" text NOT NULL,
	"matchedIncidentIds" integer[] DEFAULT '{}' NOT NULL,
	"matches" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"error" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stepCount" integer DEFAULT 0 NOT NULL,
	"toolCalls" integer DEFAULT 0 NOT NULL,
	"inputTokens" integer,
	"outputTokens" integer,
	"totalTokens" integer,
	"durationMs" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_outlet_cursors" (
	"outlet" text PRIMARY KEY NOT NULL,
	"lastPublishedAt" timestamp with time zone,
	"lastPolledAt" timestamp with time zone,
	"lastSuccessAt" timestamp with time zone,
	"consecutiveFailures" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"articlesIngested" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_news_articles" ADD CONSTRAINT "incident_news_articles_articleId_news_articles_id_fk" FOREIGN KEY ("articleId") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_news_articles" ADD CONSTRAINT "incident_news_articles_matchRunId_news_match_runs_id_fk" FOREIGN KEY ("matchRunId") REFERENCES "public"."news_match_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "news_match_runs" ADD CONSTRAINT "news_match_runs_articleId_news_articles_id_fk" FOREIGN KEY ("articleId") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_news_articles_incident_idx" ON "incident_news_articles" USING btree ("incidentId");--> statement-breakpoint
CREATE INDEX "incident_news_articles_article_idx" ON "incident_news_articles" USING btree ("articleId");--> statement-breakpoint
CREATE INDEX "incident_stories_status_updated_idx" ON "incident_stories" USING btree ("status","updatedAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "news_articles_outlet_published_idx" ON "news_articles" USING btree ("outlet","publishedAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "news_articles_status_updated_idx" ON "news_articles" USING btree ("status","updatedAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "news_articles_published_idx" ON "news_articles" USING btree ("publishedAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "news_match_runs_article_created_idx" ON "news_match_runs" USING btree ("articleId","createdAt" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "news_match_runs_status_created_idx" ON "news_match_runs" USING btree ("status","createdAt" DESC NULLS LAST);