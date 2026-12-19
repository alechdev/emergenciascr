import { SpanStatusCode, trace } from "@opentelemetry/api";

import { AI_USER_AGENT } from "@/lib/ai/model";

import type { FetchLike } from "../types";
import type { StoryIncidentContext, StorySourceArticle } from "./lib/prompt";

const REWRITE_GATE_TIMEOUT_MS = 12_000;
const MAX_NEW_ARTICLE_CHARS = 5_000;

/**
 * Threshold above which a published story is rewritten rather than kept stable.
 * Slightly above 0.5 so near-duplicate coverage appends its source link without
 * churning the published article prose.
 */
export const DEFAULT_STORY_REWRITE_THRESHOLD = 0.55;

export const STORY_REWRITE_QUESTIONS = {
  should_rewrite: {
    type: "noul",
    instructions:
      "Given an already-published news story about a Costa Rican Bomberos incident and newly arrived news coverage or updated SIGAE operational status, does the new information add material new facts that warrant rewriting the published story?",
    criteria: {
      true: "The new article(s) or updated SIGAE status add material new facts not already covered in the published story: a significant escalation in scale or damage (area burned, affected structures, evacuated buildings), victims/rescues/injuries/fatalities, a reported cause, substantive official quotes, containment/control milestones, major reinforcements, or the incident changing from open to closed.",
      false:
        "The new article(s) largely repeat facts already in the published story (another outlet covering the same preliminary report, a video/photo recap with no new substantive facts, or minor wording/count variations). Keeping the existing published text stable and simply adding the new article link to the sources carousel is better."
    }
  }
} as const;

export interface StoryRewriteGateInput {
  existingStory: {
    headline: string;
    summary: string;
    bodyMarkdown: string;
  };
  incident: StoryIncidentContext;
  newArticles: StorySourceArticle[];
  totalArticleCount: number;
}

export interface StoryRewriteGateResult {
  shouldRewrite: boolean;
  probability: number;
  confidence: number | null;
  model: string;
  durationMs: number;
  promptTokens: number | null;
}

export interface RunStoryRewriteGateParams {
  baseURL: string;
  apiKey: string;
  model: string;
  input: StoryRewriteGateInput;
  threshold?: number;
  fetchFn?: FetchLike;
}

interface DecisionAnswer {
  kind?: string;
  value?: number | string;
  confidence?: number;
}

interface DecisionResponse {
  model?: string;
  answers?: Record<string, DecisionAnswer>;
  usage?: { prompt_tokens?: number };
  error?: { message?: string } | string;
}

export function buildStoryRewriteGateState(input: StoryRewriteGateInput): string {
  const { existingStory, incident, newArticles, totalArticleCount } = input;
  const lines: string[] = [
    "## Current Published Story",
    `Headline: ${existingStory.headline}`,
    `Summary: ${existingStory.summary}`,
    "",
    "<published_body>",
    existingStory.bodyMarkdown.replace(/<\/published_body>/gi, "&lt;/published_body&gt;"),
    "</published_body>",
    "",
    "## Latest SIGAE Operational State",
    `- Status: ${incident.isOpen ? "Open (in progress)" : "Closed"}`,
    ...(incident.closedAt ? [`- Closed at: ${incident.closedAt}`] : []),
    `- Dispatched stations: ${incident.dispatchedStations.length}`,
    `- Dispatched units: ${incident.dispatchedVehicles.length}`,
    `- Total linked source articles: ${totalArticleCount}`,
    ...(incident.importantDetails ? [`- Operational notes: ${incident.importantDetails}`] : [])
  ];

  if (newArticles.length === 0) {
    lines.push("", "## New Coverage", "(No new articles — only SIGAE operational state changed.)");
  } else {
    lines.push("", `## Newly Linked Articles (${newArticles.length})`);
    for (let i = 0; i < newArticles.length; i += 1) {
      const article = newArticles[i];
      if (!article) continue;
      const body = (
        article.contentText.length > MAX_NEW_ARTICLE_CHARS
          ? `${article.contentText.slice(0, MAX_NEW_ARTICLE_CHARS)}\n[...]`
          : article.contentText
      ).replace(/<\/article_body>/gi, "&lt;/article_body&gt;");
      lines.push(
        "",
        `### New Source ${i + 1}: ${article.outletName}`,
        `- Title: ${article.title}`,
        `- Published: ${article.publishedAt}`,
        "<article_body>",
        body,
        "</article_body>"
      );
    }
  }

  return lines.join("\n");
}

/**
 * Evaluates whether newly linked articles or SIGAE updates justify rewriting an
 * already-published incident story via the `/decisions` endpoint.
 */
export async function evaluateStoryRewriteGate(
  params: RunStoryRewriteGateParams
): Promise<StoryRewriteGateResult> {
  const tracer = trace.getTracer("sync-v2");
  const threshold = params.threshold ?? DEFAULT_STORY_REWRITE_THRESHOLD;
  const fetchFn = params.fetchFn ?? fetch;

  return tracer.startActiveSpan(
    "sync.news.story_rewrite_gate",
    {
      attributes: {
        "decision.model": params.model,
        "decision.threshold": threshold,
        "incident.id": params.input.incident.incidentId,
        "news.new_articles": params.input.newArticles.length
      }
    },
    async (span): Promise<StoryRewriteGateResult> => {
      const startedAt = performance.now();
      try {
        const url = `${params.baseURL.replace(/\/+$/, "")}/decisions`;
        const state = buildStoryRewriteGateState(params.input);

        const response = await fetchFn(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${params.apiKey}`,
            "User-Agent": AI_USER_AGENT
          },
          body: JSON.stringify({
            model: params.model,
            state,
            questions: STORY_REWRITE_QUESTIONS
          }),
          signal: AbortSignal.timeout(REWRITE_GATE_TIMEOUT_MS)
        });

        if (!response.ok) {
          throw new Error(
            `Story rewrite gate decision endpoint failed with status ${response.status}`
          );
        }

        const data = (await response.json()) as DecisionResponse;
        if (data.error) {
          const msg = typeof data.error === "string" ? data.error : data.error.message;
          throw new Error(`Story rewrite gate decision error: ${msg ?? "unknown"}`);
        }

        const noul = data.answers?.should_rewrite;
        const probability = typeof noul?.value === "number" ? noul.value : null;
        if (probability === null || !Number.isFinite(probability)) {
          throw new Error("Story rewrite gate returned no valid probability");
        }

        const confidence = typeof noul?.confidence === "number" ? noul.confidence : null;
        const durationMs = Math.round(performance.now() - startedAt);
        const promptTokens =
          typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null;
        const shouldRewrite = probability >= threshold;
        const returnedModel = data.model ?? params.model;

        span.setAttributes({
          "decision.returned_model": returnedModel,
          "decision.probability": probability,
          "decision.should_rewrite": shouldRewrite,
          ...(promptTokens !== null ? { "decision.prompt_tokens": promptTokens } : {})
        });

        return {
          shouldRewrite,
          probability,
          confidence,
          model: returnedModel,
          durationMs,
          promptTokens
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
