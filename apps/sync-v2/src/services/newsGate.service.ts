import { eq } from "@emergenciascr/db/operators";
import { newsArticles } from "@emergenciascr/db/schema";
import { SpanStatusCode, type Tracer, trace } from "@opentelemetry/api";

import logger from "@/lib/logger";
import { newsGateResults } from "@/lib/metrics";

import type { NewsGateInput, NewsGateResult } from "@/news/gate";
import type { NewsMatchScheduler } from "@/queues/newsMatch.queue";
import type { Database } from "@emergenciascr/db/client";
import type winston from "winston";

export interface NewsGateDeps {
  db: Database;
  matchScheduler?: NewsMatchScheduler;
  evaluateGate?: (input: NewsGateInput) => Promise<NewsGateResult>;
  now?: () => Date;
  tracer?: Tracer;
  log?: winston.Logger;
}

export interface GateNewsArticleOutcome {
  articleId: number;
  outcome: "passed" | "rejected" | "fail_open" | "skipped";
  probability?: number;
  category?: string | null;
  reason?: string;
}

export async function gateNewsArticle(
  deps: NewsGateDeps,
  params: { articleId: number; isLastAttempt?: boolean }
): Promise<GateNewsArticleOutcome> {
  const log = (deps.log ?? logger).child({
    articleId: params.articleId,
    service: "news-gate"
  });
  const tracer = deps.tracer ?? trace.getTracer("sync-v2");
  const now = (deps.now ?? (() => new Date()))();

  return tracer.startActiveSpan(
    "sync.news.gate_article",
    { attributes: { "news.article_id": params.articleId } },
    async (span): Promise<GateNewsArticleOutcome> => {
      try {
        const [article] = await deps.db
          .select()
          .from(newsArticles)
          .where(eq(newsArticles.id, params.articleId))
          .limit(1);

        if (!article) {
          return { articleId: params.articleId, outcome: "skipped", reason: "not_found" };
        }

        if (article.status === "matched" || article.status === "gate_rejected") {
          return { articleId: params.articleId, outcome: "skipped", reason: article.status };
        }

        span.setAttribute("news.outlet", article.outlet);

        // No decision model configured: fail-open straight to the matching agent.
        if (!deps.evaluateGate) {
          await deps.db
            .update(newsArticles)
            .set({ status: "pending_match", updatedAt: now })
            .where(eq(newsArticles.id, article.id));
          await deps.matchScheduler?.schedule(article.id);
          newsGateResults.add(1, { outlet: article.outlet, decision: "fail_open" });
          return {
            articleId: article.id,
            outcome: "fail_open",
            reason: "no_decision_model"
          };
        }

        let result: NewsGateResult;
        try {
          result = await deps.evaluateGate({
            outlet: article.outlet,
            title: article.title,
            publishedAt: article.publishedAt,
            contentText: article.contentText,
            section: article.section
          });
        } catch (error) {
          newsGateResults.add(1, { outlet: article.outlet, decision: "error" });
          if (params.isLastAttempt) {
            // Fail-open on final retry so a decision-model outage never drops real incidents.
            const message = error instanceof Error ? error.message : String(error);
            log.warn("decision gate failed on last attempt; failing open to matcher", { error });
            await deps.db
              .update(newsArticles)
              .set({
                status: "pending_match",
                lastError: `gate_fail_open: ${message}`,
                updatedAt: now
              })
              .where(eq(newsArticles.id, article.id));
            await deps.matchScheduler?.schedule(article.id);
            newsGateResults.add(1, { outlet: article.outlet, decision: "fail_open" });
            return {
              articleId: article.id,
              outcome: "fail_open",
              reason: "gate_error"
            };
          }
          throw error;
        }

        const nextStatus = result.pass ? "pending_match" : "gate_rejected";
        await deps.db
          .update(newsArticles)
          .set({
            status: nextStatus,
            gateProbability: result.probability,
            gateCategory: result.category,
            gateModel: result.model,
            gateCheckedAt: now,
            lastError: null,
            updatedAt: now
          })
          .where(eq(newsArticles.id, article.id));

        if (result.pass) {
          await deps.matchScheduler?.schedule(article.id);
          newsGateResults.add(1, { outlet: article.outlet, decision: "pass" });
          log.info("article passed decision gate", {
            outlet: article.outlet,
            probability: result.probability,
            category: result.category
          });
          return {
            articleId: article.id,
            outcome: "passed",
            probability: result.probability,
            category: result.category
          };
        }

        newsGateResults.add(1, { outlet: article.outlet, decision: "reject" });
        log.info("article rejected by decision gate", {
          outlet: article.outlet,
          probability: result.probability,
          category: result.category
        });
        return {
          articleId: article.id,
          outcome: "rejected",
          probability: result.probability,
          category: result.category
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
