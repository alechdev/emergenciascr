import { and, desc, eq, gte } from "@emergenciascr/db/operators";
import { incidentNewsArticles, incidentStories, newsArticles } from "@emergenciascr/db/schema";
import { SpanStatusCode, type Tracer, trace } from "@opentelemetry/api";

import logger from "@/lib/logger";
import { newsStoryResults, newsStoryTokens } from "@/lib/metrics";
import { getIncidentDetails } from "@/news/agent/lib/incident-search";
import { type StoryRewriteGateInput, type StoryRewriteGateResult } from "@/news/story/rewrite-gate";
import {
  type IncidentStoryInput,
  type IncidentStoryResult,
  type RunIncidentStoryParams,
  generateIncidentStory,
  hashIncidentStoryInput
} from "@/news/story/story";
import { NEWS_OUTLET_LABELS } from "@/news/types";

import type { Database } from "@emergenciascr/db/client";
import type { LanguageModel } from "ai";
import type winston from "winston";

export const DEFAULT_STORY_MIN_CONFIDENCE = 0.85;

export interface IncidentStoryDeps {
  db: Database;
  model: LanguageModel;
  modelName: string;
  minConfidence?: number;
  now?: () => Date;
  generateStory?: (params: RunIncidentStoryParams) => Promise<IncidentStoryResult>;
  evaluateRewriteGate?: (input: StoryRewriteGateInput) => Promise<StoryRewriteGateResult>;
  tracer?: Tracer;
  log?: winston.Logger;
}

export interface SynthesizeIncidentStoryOutcome {
  incidentId: number;
  status: "published" | "failed" | "skipped";
  sourceArticleCount: number;
  reason?: string;
}

export async function synthesizeIncidentStory(
  deps: IncidentStoryDeps,
  params: { incidentId: number; isLastAttempt?: boolean; signal?: AbortSignal }
): Promise<SynthesizeIncidentStoryOutcome> {
  const isLastAttempt = params.isLastAttempt ?? true;
  const log = (deps.log ?? logger).child({
    incidentId: params.incidentId,
    service: "incident-story"
  });
  const tracer = deps.tracer ?? trace.getTracer("sync-v2");
  const now = (deps.now ?? (() => new Date()))();
  const minConfidence = deps.minConfidence ?? DEFAULT_STORY_MIN_CONFIDENCE;
  const runStory = deps.generateStory ?? generateIncidentStory;

  return tracer.startActiveSpan(
    "sync.news.synthesize_story",
    { attributes: { "incident.id": params.incidentId, "ai.model": deps.modelName } },
    async (span): Promise<SynthesizeIncidentStoryOutcome> => {
      try {
        const linked = await deps.db
          .select({
            articleId: newsArticles.id,
            outlet: newsArticles.outlet,
            title: newsArticles.title,
            canonicalUrl: newsArticles.canonicalUrl,
            publishedAt: newsArticles.publishedAt,
            contentText: newsArticles.contentText,
            contentHash: newsArticles.contentHash,
            confidence: incidentNewsArticles.confidence
          })
          .from(incidentNewsArticles)
          .innerJoin(newsArticles, eq(incidentNewsArticles.articleId, newsArticles.id))
          .where(
            and(
              eq(incidentNewsArticles.incidentId, params.incidentId),
              gte(incidentNewsArticles.confidence, minConfidence)
            )
          )
          .orderBy(desc(incidentNewsArticles.confidence), desc(newsArticles.publishedAt));

        if (linked.length === 0) {
          return {
            incidentId: params.incidentId,
            status: "skipped",
            sourceArticleCount: 0,
            reason: "no_high_confidence_articles"
          };
        }

        const incident = await getIncidentDetails(params.incidentId, deps.db);
        if (!incident) {
          return {
            incidentId: params.incidentId,
            status: "skipped",
            sourceArticleCount: linked.length,
            reason: "incident_not_found"
          };
        }

        const locationParts = [
          incident.location.district,
          incident.location.canton,
          incident.location.province
        ].filter(Boolean);

        const dispatchedStations = incident.dispatchedStations.map((s) => s.name);
        const dispatchedVehicles = incident.dispatchedStations.flatMap((station) =>
          station.vehicles.map((v) => ({
            internalNumber: v.unitNumber ?? `Unidad #${v.vehicleId}`,
            type: v.type ?? "Unidad",
            stationName: station.name,
            dispatchedAt: v.dispatchedAt,
            arrivedAt: v.arrivedAt,
            departedAt: v.departedAt
          }))
        );

        const storyInput: IncidentStoryInput = {
          incident: {
            incidentId: incident.id,
            consecutive: incident.consecutive,
            title: incident.title,
            isOpen: incident.isOpen,
            reportedAt: incident.reportedAt,
            closedAt: incident.closedAt,
            address: incident.address ?? "",
            location: locationParts.length > 0 ? locationParts.join(", ") : null,
            importantDetails: incident.details,
            responsibleStation: incident.responsibleStation?.name ?? null,
            dispatchedStations,
            dispatchedVehicles
          },
          articles: linked.map((row) => ({
            articleId: row.articleId,
            outletName: NEWS_OUTLET_LABELS[row.outlet],
            title: row.title,
            url: row.canonicalUrl,
            publishedAt: row.publishedAt.toISOString(),
            contentText: row.contentText,
            contentHash: row.contentHash
          }))
        };

        const inputHash = hashIncidentStoryInput(storyInput);

        const [existing] = await deps.db
          .select({
            status: incidentStories.status,
            inputHash: incidentStories.inputHash,
            headline: incidentStories.headline,
            summary: incidentStories.summary,
            bodyMarkdown: incidentStories.bodyMarkdown,
            sourceArticleIds: incidentStories.sourceArticleIds
          })
          .from(incidentStories)
          .where(eq(incidentStories.incidentId, params.incidentId))
          .limit(1);

        if (existing?.status === "published" && existing.inputHash === inputHash) {
          return {
            incidentId: params.incidentId,
            status: "skipped",
            sourceArticleCount: linked.length,
            reason: "unchanged"
          };
        }

        const sourceArticleIds = linked.map((r) => r.articleId);

        if (existing?.status === "published" && deps.evaluateRewriteGate) {
          const previousIds = new Set(existing.sourceArticleIds ?? []);
          const newArticles = storyInput.articles.filter((a) => !previousIds.has(a.articleId));
          try {
            const gate = await deps.evaluateRewriteGate({
              existingStory: {
                headline: existing.headline,
                summary: existing.summary,
                bodyMarkdown: existing.bodyMarkdown
              },
              incident: storyInput.incident,
              newArticles,
              totalArticleCount: storyInput.articles.length
            });

            if (!gate.shouldRewrite) {
              await deps.db
                .update(incidentStories)
                .set({
                  sourceArticleIds,
                  inputHash,
                  updatedAt: now
                })
                .where(eq(incidentStories.incidentId, params.incidentId));

              newsStoryResults.add(1, { status: "gated" });
              log.info("kept published incident story stable (rewrite gated)", {
                probability: gate.probability,
                newArticleCount: newArticles.length,
                sourceArticleCount: linked.length
              });
              return {
                incidentId: params.incidentId,
                status: "skipped",
                sourceArticleCount: linked.length,
                reason: "rewrite_gated"
              };
            }
          } catch (gateError) {
            if (!isLastAttempt) {
              throw gateError;
            }
            log.warn("story rewrite gate failed on final attempt, keeping published story stable", {
              error: gateError instanceof Error ? gateError.message : String(gateError),
              newArticleCount: newArticles.length
            });
            return {
              incidentId: params.incidentId,
              status: "skipped",
              sourceArticleCount: linked.length,
              reason: "rewrite_gate_error"
            };
          }
        }

        let result: IncidentStoryResult;
        try {
          result = await runStory({
            model: deps.model,
            input: storyInput,
            abortSignal: params.signal
          });
        } catch (storyError) {
          if (!isLastAttempt) {
            throw storyError;
          }
          const message = storyError instanceof Error ? storyError.message : String(storyError);
          result = {
            output: null,
            rawText: "",
            durationMs: 0,
            usage: { inputTokens: null, outputTokens: null, totalTokens: null },
            error: message
          };
        }

        if ((!result.output || result.error) && !isLastAttempt) {
          throw new Error(result.error ?? "Story generation returned no output");
        }

        if (result.usage.inputTokens) {
          newsStoryTokens.add(result.usage.inputTokens, {
            model: deps.modelName,
            type: "input"
          });
        }
        if (result.usage.outputTokens) {
          newsStoryTokens.add(result.usage.outputTokens, {
            model: deps.modelName,
            type: "output"
          });
        }

        if (!result.output || result.error) {
          const errorMessage = result.error ?? "Story generation returned no output";
          // Preserve an already-published story if a later regeneration fails.
          if (existing?.status !== "published") {
            await deps.db
              .insert(incidentStories)
              .values({
                incidentId: params.incidentId,
                status: "failed",
                headline: incident.title,
                summary: "",
                bodyMarkdown: "",
                sourceArticleIds,
                inputHash,
                model: deps.modelName,
                inputTokens: result.usage.inputTokens,
                outputTokens: result.usage.outputTokens,
                totalTokens: result.usage.totalTokens,
                durationMs: result.durationMs,
                error: errorMessage,
                createdAt: now,
                updatedAt: now
              })
              .onConflictDoUpdate({
                target: incidentStories.incidentId,
                set: {
                  status: "failed",
                  sourceArticleIds,
                  inputHash,
                  model: deps.modelName,
                  inputTokens: result.usage.inputTokens,
                  outputTokens: result.usage.outputTokens,
                  totalTokens: result.usage.totalTokens,
                  durationMs: result.durationMs,
                  error: errorMessage,
                  updatedAt: now
                }
              });
          }

          newsStoryResults.add(1, { status: "failed" });
          log.warn("failed to synthesize incident story", {
            sourceArticleCount: linked.length,
            error: errorMessage
          });
          return {
            incidentId: params.incidentId,
            status: "failed",
            sourceArticleCount: linked.length,
            reason: errorMessage
          };
        }

        await deps.db
          .insert(incidentStories)
          .values({
            incidentId: params.incidentId,
            status: "published",
            headline: result.output.headline,
            summary: result.output.summary,
            bodyMarkdown: result.output.bodyMarkdown,
            sourceArticleIds,
            inputHash,
            model: deps.modelName,
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            totalTokens: result.usage.totalTokens,
            durationMs: result.durationMs,
            error: null,
            createdAt: now,
            updatedAt: now
          })
          .onConflictDoUpdate({
            target: incidentStories.incidentId,
            set: {
              status: "published",
              headline: result.output.headline,
              summary: result.output.summary,
              bodyMarkdown: result.output.bodyMarkdown,
              sourceArticleIds,
              inputHash,
              model: deps.modelName,
              inputTokens: result.usage.inputTokens,
              outputTokens: result.usage.outputTokens,
              totalTokens: result.usage.totalTokens,
              durationMs: result.durationMs,
              error: null,
              updatedAt: now
            }
          });

        newsStoryResults.add(1, { status: "published" });
        span.setAttributes({
          "news.story_status": "published",
          "news.source_articles": linked.length
        });

        log.info("synthesized incident story", {
          sourceArticleCount: linked.length,
          bodyChars: result.output.bodyMarkdown.length,
          durationMs: result.durationMs
        });

        return {
          incidentId: params.incidentId,
          status: "published",
          sourceArticleCount: linked.length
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
