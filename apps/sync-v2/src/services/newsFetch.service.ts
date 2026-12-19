import { and, eq, gte, isNull, lt, or, sql } from "@emergenciascr/db/operators";
import {
  NEWS_OUTLETS,
  type NewsArticleStatus,
  type NewsOutlet,
  incidentNewsArticles,
  newsArticles,
  newsOutletCursors
} from "@emergenciascr/db/schema";
import { SpanStatusCode, type Tracer, trace } from "@opentelemetry/api";

import logger from "@/lib/logger";
import { newsArticlesFetched } from "@/lib/metrics";
import { hashArticleContent } from "@/news/html";
import { getOutletAdapter } from "@/news/outlets";
import { prefilterArticle } from "@/news/prefilter";
import { DEFAULT_STORY_MIN_CONFIDENCE } from "@/services/incidentStory.service";

import type { FetchLike, NewsOutletAdapter } from "@/news/types";
import type { IncidentStoryScheduler } from "@/queues/incidentStory.queue";
import type { NewsGateScheduler } from "@/queues/newsGate.queue";
import type { NewsMatchScheduler } from "@/queues/newsMatch.queue";
import type { Database } from "@emergenciascr/db/client";
import type winston from "winston";

/** Initial lookback when an outlet has never been polled before. */
const INITIAL_LOOKBACK_MS = 24 * 60 * 60 * 1000;
/**
 * Overlap window subtracted from `lastPublishedAt` so multi-feed lag, same-second timestamps,
 * and breaking-news content edits are never missed (DB dedupes by canonicalUrl + contentHash).
 */
const WATERMARK_OVERLAP_MS = 30 * 60 * 1000;
/** Re-check unmatched articles published within this window in case SIGAE data arrived late. */
const REMATCH_WINDOW_MS = 12 * 60 * 60 * 1000;
/** Minimum gap between rematch attempts on the same article. */
const REMATCH_COOLDOWN_MS = 25 * 60 * 1000;
const MAX_MATCH_ATTEMPTS = 3;

export interface NewsFetchDeps {
  db: Database;
  gateScheduler?: NewsGateScheduler;
  matchScheduler?: NewsMatchScheduler;
  storyScheduler?: IncidentStoryScheduler;
  storyMinConfidence?: number;
  getAdapter?: (outlet: NewsOutlet) => NewsOutletAdapter;
  fetchFn?: FetchLike;
  now?: () => Date;
  tracer?: Tracer;
  log?: winston.Logger;
}

export interface OutletFetchSummary {
  outlet: NewsOutlet;
  fetched: number;
  inserted: number;
  updated: number;
  shortlisted: number;
  rejected: number;
  error?: string;
}

export interface NewsRematchSummary {
  candidates: number;
  scheduled: number;
}

export async function fetchOutletNews(
  deps: NewsFetchDeps,
  outlet: NewsOutlet,
  signal?: AbortSignal
): Promise<OutletFetchSummary> {
  const log = (deps.log ?? logger).child({ outlet, service: "news-fetch" });
  const tracer = deps.tracer ?? trace.getTracer("sync-v2");
  const now = (deps.now ?? (() => new Date()))();
  const adapter = (deps.getAdapter ?? getOutletAdapter)(outlet);

  return tracer.startActiveSpan(
    "sync.news.fetch_outlet",
    { attributes: { "news.outlet": outlet } },
    async (span): Promise<OutletFetchSummary> => {
      const [cursor] = await deps.db
        .select()
        .from(newsOutletCursors)
        .where(eq(newsOutletCursors.outlet, outlet))
        .limit(1);

      const since = cursor?.lastPublishedAt
        ? new Date(Math.max(0, cursor.lastPublishedAt.getTime() - WATERMARK_OVERLAP_MS))
        : new Date(now.getTime() - INITIAL_LOOKBACK_MS);

      try {
        const articles = await adapter.fetchLatest({
          since,
          fetchFn: deps.fetchFn,
          signal
        });

        let inserted = 0;
        let updated = 0;
        let shortlisted = 0;
        let rejected = 0;
        let newestPublishedAt = cursor?.lastPublishedAt ?? null;

        for (const article of articles) {
          // Clamp to `now` so a misconfigured future pubDate never wedges the outlet cursor.
          const clampedPublishedAt =
            article.publishedAt.getTime() > now.getTime() ? now : article.publishedAt;
          if (!newestPublishedAt || clampedPublishedAt.getTime() > newestPublishedAt.getTime()) {
            newestPublishedAt = clampedPublishedAt;
          }

          const contentHash = hashArticleContent(article.title, article.contentText);
          const prefilter = prefilterArticle({
            canonicalUrl: article.canonicalUrl,
            title: article.title,
            excerpt: article.excerpt,
            contentText: article.contentText
          });

          const [existing] = await deps.db
            .select({
              id: newsArticles.id,
              contentHash: newsArticles.contentHash,
              status: newsArticles.status
            })
            .from(newsArticles)
            .where(eq(newsArticles.canonicalUrl, article.canonicalUrl))
            .limit(1);

          if (existing) {
            if (existing.contentHash === contentHash) {
              continue;
            }

            // Content changed: update stored text and re-queue if not already matched.
            const nextStatus: NewsArticleStatus =
              existing.status === "matched"
                ? "matched"
                : !prefilter.passed
                  ? "prefilter_rejected"
                  : deps.gateScheduler
                    ? "pending_gate"
                    : "pending_match";

            await deps.db
              .update(newsArticles)
              .set({
                title: article.title,
                excerpt: article.excerpt,
                contentText: article.contentText,
                contentHash,
                section: article.section,
                author: article.author,
                imageUrl: article.imageUrl,
                modifiedAt: article.modifiedAt ?? now,
                fetchedAt: now,
                keywordHits: prefilter.keywordHits,
                status: nextStatus,
                updatedAt: now
              })
              .where(eq(newsArticles.id, existing.id));

            updated += 1;
            if (nextStatus === "pending_gate") {
              shortlisted += 1;
              await deps.gateScheduler?.schedule(existing.id);
            } else if (nextStatus === "pending_match") {
              shortlisted += 1;
              await deps.matchScheduler?.schedule(existing.id);
            } else if (nextStatus === "matched" && deps.storyScheduler) {
              const minConfidence = deps.storyMinConfidence ?? DEFAULT_STORY_MIN_CONFIDENCE;
              const linkedIncidents = await deps.db
                .select({ incidentId: incidentNewsArticles.incidentId })
                .from(incidentNewsArticles)
                .where(
                  and(
                    eq(incidentNewsArticles.articleId, existing.id),
                    gte(incidentNewsArticles.confidence, minConfidence)
                  )
                );
              for (const row of linkedIncidents) {
                await deps.storyScheduler.schedule(row.incidentId);
              }
            }
            continue;
          }

          const initialStatus: NewsArticleStatus = !prefilter.passed
            ? "prefilter_rejected"
            : deps.gateScheduler
              ? "pending_gate"
              : "pending_match";

          const [insertedRow] = await deps.db
            .insert(newsArticles)
            .values({
              outlet: article.outlet,
              externalId: article.externalId,
              canonicalUrl: article.canonicalUrl,
              title: article.title,
              excerpt: article.excerpt,
              contentText: article.contentText,
              contentHash,
              section: article.section,
              author: article.author,
              imageUrl: article.imageUrl,
              publishedAt: article.publishedAt,
              modifiedAt: article.modifiedAt,
              fetchedAt: now,
              keywordHits: prefilter.keywordHits,
              status: initialStatus,
              createdAt: now,
              updatedAt: now
            })
            .onConflictDoNothing({ target: newsArticles.canonicalUrl })
            .returning({ id: newsArticles.id });

          if (!insertedRow) continue;

          inserted += 1;
          if (prefilter.passed) {
            shortlisted += 1;
            newsArticlesFetched.add(1, { outlet, outcome: "shortlisted" });
            if (deps.gateScheduler) {
              await deps.gateScheduler.schedule(insertedRow.id);
            } else if (deps.matchScheduler) {
              await deps.matchScheduler.schedule(insertedRow.id);
            }
          } else {
            rejected += 1;
            newsArticlesFetched.add(1, { outlet, outcome: "prefilter_rejected" });
          }
        }

        await deps.db
          .insert(newsOutletCursors)
          .values({
            outlet,
            lastPublishedAt: newestPublishedAt,
            lastPolledAt: now,
            lastSuccessAt: now,
            consecutiveFailures: 0,
            lastError: null,
            articlesIngested: inserted
          })
          .onConflictDoUpdate({
            target: newsOutletCursors.outlet,
            set: {
              lastPublishedAt: newestPublishedAt,
              lastPolledAt: now,
              lastSuccessAt: now,
              consecutiveFailures: 0,
              lastError: null,
              articlesIngested: sql`${newsOutletCursors.articlesIngested} + ${inserted}`
            }
          });

        span.setAttributes({
          "news.fetched": articles.length,
          "news.inserted": inserted,
          "news.updated": updated,
          "news.shortlisted": shortlisted
        });

        log.info("fetched outlet news", {
          fetched: articles.length,
          inserted,
          updated,
          shortlisted,
          rejected
        });

        return { outlet, fetched: articles.length, inserted, updated, shortlisted, rejected };
      } catch (error) {
        if (signal?.aborted) {
          log.info("aborted outlet news fetch during shutdown");
          return {
            outlet,
            fetched: 0,
            inserted: 0,
            updated: 0,
            shortlisted: 0,
            rejected: 0,
            error: "aborted"
          };
        }

        const message = error instanceof Error ? error.message : String(error);
        span.setStatus({ code: SpanStatusCode.ERROR, message });
        log.warn("failed to fetch outlet news", { error });

        await deps.db
          .insert(newsOutletCursors)
          .values({
            outlet,
            lastPolledAt: now,
            consecutiveFailures: 1,
            lastError: message
          })
          .onConflictDoUpdate({
            target: newsOutletCursors.outlet,
            set: {
              lastPolledAt: now,
              consecutiveFailures: sql`${newsOutletCursors.consecutiveFailures} + 1`,
              lastError: message
            }
          });

        return {
          outlet,
          fetched: 0,
          inserted: 0,
          updated: 0,
          shortlisted: 0,
          rejected: 0,
          error: message
        };
      } finally {
        span.end();
      }
    }
  );
}

export async function fetchAllOutletsNews(
  deps: NewsFetchDeps,
  signal?: AbortSignal
): Promise<OutletFetchSummary[]> {
  const summaries: OutletFetchSummary[] = [];
  for (const outlet of NEWS_OUTLETS) {
    if (signal?.aborted) break;
    summaries.push(await fetchOutletNews(deps, outlet, signal));
  }
  return summaries;
}

/**
 * Re-queues recent unmatched articles (whose SIGAE incident may have arrived or been updated
 * after the article was first published) up to `MAX_MATCH_ATTEMPTS`.
 */
export async function scheduleNewsRematches(deps: NewsFetchDeps): Promise<NewsRematchSummary> {
  if (!deps.matchScheduler) {
    return { candidates: 0, scheduled: 0 };
  }

  const now = (deps.now ?? (() => new Date()))();
  const windowStart = new Date(now.getTime() - REMATCH_WINDOW_MS);
  const cooldownCutoff = new Date(now.getTime() - REMATCH_COOLDOWN_MS);

  const candidates = await deps.db
    .select({ id: newsArticles.id })
    .from(newsArticles)
    .where(
      and(
        eq(newsArticles.status, "unmatched"),
        gte(newsArticles.publishedAt, windowStart),
        lt(newsArticles.matchAttempts, MAX_MATCH_ATTEMPTS),
        or(
          isNull(newsArticles.lastMatchAttemptAt),
          lt(newsArticles.lastMatchAttemptAt, cooldownCutoff)
        )
      )
    )
    .limit(50);

  let scheduled = 0;
  for (const row of candidates) {
    if (await deps.matchScheduler.schedule(row.id)) {
      scheduled += 1;
    }
  }

  return { candidates: candidates.length, scheduled };
}
