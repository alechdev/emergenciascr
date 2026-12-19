import { desc, eq, inArray } from "@emergenciascr/db/operators";
import {
  type NewsMatchRunStatus,
  incidentNewsArticles,
  incidents,
  newsArticles,
  newsMatchRuns
} from "@emergenciascr/db/schema";
import { SpanStatusCode, type Tracer, trace } from "@opentelemetry/api";

import logger from "@/lib/logger";
import { newsMatchResults, newsMatchTokens } from "@/lib/metrics";
import {
  type IncidentMatchAgentResult,
  type RunIncidentMatchAgentParams,
  runIncidentMatchAgent
} from "@/news/agent/agent";
import { NEWS_OUTLET_LABELS } from "@/news/types";
import { DEFAULT_STORY_MIN_CONFIDENCE } from "@/services/incidentStory.service";

import type { IncidentStoryScheduler } from "@/queues/incidentStory.queue";
import type { Database } from "@emergenciascr/db/client";
import type { LanguageModel } from "ai";
import type winston from "winston";

export interface NewsMatchDeps {
  db: Database;
  model: LanguageModel;
  modelName: string;
  storyScheduler?: IncidentStoryScheduler;
  storyMinConfidence?: number;
  maxSteps?: number;
  now?: () => Date;
  runAgent?: (params: RunIncidentMatchAgentParams) => Promise<IncidentMatchAgentResult>;
  tracer?: Tracer;
  log?: winston.Logger;
}

export interface MatchNewsArticleOutcome {
  articleId: number;
  status: NewsMatchRunStatus | "skipped";
  matchedIncidentIds: number[];
  reason?: string;
}

export async function matchNewsArticle(
  deps: NewsMatchDeps,
  params: { articleId: number; isLastAttempt?: boolean; signal?: AbortSignal }
): Promise<MatchNewsArticleOutcome> {
  const isLastAttempt = params.isLastAttempt ?? true;
  const log = (deps.log ?? logger).child({
    articleId: params.articleId,
    service: "news-match"
  });
  const tracer = deps.tracer ?? trace.getTracer("sync-v2");
  const now = (deps.now ?? (() => new Date()))();
  const runAgent = deps.runAgent ?? runIncidentMatchAgent;

  return tracer.startActiveSpan(
    "sync.news.match_article",
    { attributes: { "news.article_id": params.articleId, "ai.model": deps.modelName } },
    async (span): Promise<MatchNewsArticleOutcome> => {
      try {
        const [article] = await deps.db
          .select()
          .from(newsArticles)
          .where(eq(newsArticles.id, params.articleId))
          .limit(1);

        if (!article) {
          return {
            articleId: params.articleId,
            status: "skipped",
            matchedIncidentIds: [],
            reason: "not_found"
          };
        }

        span.setAttribute("news.outlet", article.outlet);

        // Idempotency: if already matched for the current content hash, skip.
        if (article.status === "matched") {
          const [lastRun] = await deps.db
            .select({ contentHash: newsMatchRuns.contentHash })
            .from(newsMatchRuns)
            .where(eq(newsMatchRuns.articleId, article.id))
            .orderBy(desc(newsMatchRuns.createdAt))
            .limit(1);

          if (lastRun?.contentHash === article.contentHash) {
            return {
              articleId: article.id,
              status: "skipped",
              matchedIncidentIds: [],
              reason: "already_matched"
            };
          }
        }

        let agentResult: IncidentMatchAgentResult;
        try {
          agentResult = await runAgent({
            database: deps.db,
            model: deps.model,
            maxSteps: deps.maxSteps,
            abortSignal: params.signal,
            article: {
              outletName: NEWS_OUTLET_LABELS[article.outlet],
              title: article.title,
              publishedAt: article.publishedAt.toISOString(),
              content: article.contentText,
              url: article.canonicalUrl
            }
          });
        } catch (runError) {
          if (!isLastAttempt) {
            throw runError;
          }
          const message = runError instanceof Error ? runError.message : String(runError);
          agentResult = {
            output: null,
            rawText: "",
            steps: [],
            toolCallCount: 0,
            durationMs: 0,
            usage: { inputTokens: null, outputTokens: null, totalTokens: null },
            error: message
          };
        }

        if (agentResult.error && !isLastAttempt) {
          throw new Error(`News match agent failed: ${agentResult.error}`);
        }

        if (agentResult.usage.inputTokens) {
          newsMatchTokens.add(agentResult.usage.inputTokens, {
            model: deps.modelName,
            type: "input"
          });
        }
        if (agentResult.usage.outputTokens) {
          newsMatchTokens.add(agentResult.usage.outputTokens, {
            model: deps.modelName,
            type: "output"
          });
        }

        const rawMatches = agentResult.output?.matches ?? [];
        const candidateIds = [...new Set(rawMatches.map((m) => m.incidentId))];
        let existingIds = new Set<number>();
        if (candidateIds.length > 0) {
          const rows = await deps.db
            .select({ id: incidents.id })
            .from(incidents)
            .where(inArray(incidents.id, candidateIds));
          existingIds = new Set(rows.map((r) => r.id));
        }

        const matches = rawMatches.filter((m) => existingIds.has(m.incidentId));
        const matchedIncidentIds = [...new Set(matches.map((m) => m.incidentId))];
        const runStatus: NewsMatchRunStatus = agentResult.error
          ? "failed"
          : matchedIncidentIds.length > 0
            ? "matched"
            : "unmatched";

        const [runRow] = await deps.db
          .insert(newsMatchRuns)
          .values({
            articleId: article.id,
            status: runStatus,
            model: deps.modelName,
            contentHash: article.contentHash,
            matchedIncidentIds,
            matches,
            notes: agentResult.output?.notes ?? null,
            error: agentResult.error ?? null,
            steps: agentResult.steps,
            stepCount: agentResult.steps.length,
            toolCalls: agentResult.toolCallCount,
            inputTokens: agentResult.usage.inputTokens,
            outputTokens: agentResult.usage.outputTokens,
            totalTokens: agentResult.usage.totalTokens,
            durationMs: agentResult.durationMs,
            createdAt: now
          })
          .returning({ id: newsMatchRuns.id });

        if (runStatus === "matched" && matches.length > 0) {
          const minConfidence = deps.storyMinConfidence ?? DEFAULT_STORY_MIN_CONFIDENCE;
          for (const match of matches) {
            await deps.db
              .insert(incidentNewsArticles)
              .values({
                incidentId: match.incidentId,
                articleId: article.id,
                confidence: match.confidence,
                reason: match.reason,
                matchRunId: runRow?.id ?? null,
                matchedAt: now
              })
              .onConflictDoUpdate({
                target: [incidentNewsArticles.incidentId, incidentNewsArticles.articleId],
                set: {
                  confidence: match.confidence,
                  reason: match.reason,
                  matchRunId: runRow?.id ?? null,
                  matchedAt: now
                }
              });

            if (deps.storyScheduler && match.confidence >= minConfidence) {
              await deps.storyScheduler.schedule(match.incidentId);
            }
          }
        }

        await deps.db
          .update(newsArticles)
          .set({
            status: runStatus,
            matchAttempts: article.matchAttempts + 1,
            lastMatchAttemptAt: now,
            lastError: agentResult.error ?? null,
            updatedAt: now
          })
          .where(eq(newsArticles.id, article.id));

        newsMatchResults.add(1, { outlet: article.outlet, status: runStatus });
        span.setAttributes({
          "news.match_status": runStatus,
          "news.match_count": matchedIncidentIds.length
        });

        log.info("completed news incident matching", {
          outlet: article.outlet,
          status: runStatus,
          matchedIncidentIds,
          durationMs: agentResult.durationMs,
          steps: agentResult.steps.length,
          error: agentResult.error
        });

        return {
          articleId: article.id,
          status: runStatus,
          matchedIncidentIds
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        span.setStatus({ code: SpanStatusCode.ERROR, message });
        throw error;
      } finally {
        span.end();
      }
    }
  );
}
