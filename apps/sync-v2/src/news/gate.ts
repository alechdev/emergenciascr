import { SpanStatusCode, trace } from "@opentelemetry/api";

import { AI_USER_AGENT } from "@/lib/ai/model";

import { NEWS_OUTLET_LABELS, type FetchLike } from "./types";

import type { NewsOutlet } from "@emergenciascr/db/schema";

const GATE_TIMEOUT_MS = 12_000;
const MAX_CONTENT_CHARS = 12_000;

/**
 * Conservative reject threshold: only articles with `p(incident) < 0.15` are auto-rejected.
 * Everything above (including borderline cases) escalates to the incident-matching agent.
 */
export const DEFAULT_NEWS_GATE_REJECT_THRESHOLD = 0.15;

export const NEWS_GATE_QUESTIONS = {
  is_incident_report: {
    type: "noul",
    instructions:
      "Does this news article report on one or more specific, real-world incidents or emergencies in Costa Rica that were attended by the Cuerpo de Bomberos de Costa Rica (Costa Rican firefighters) — such as fires, rescues, traffic accidents, hazardous-material incidents, or similar?",
    criteria: {
      true: "The article's main subject is a concrete, specific incident or emergency attended by Bomberos de Costa Rica (for example a fire at a specific place, a rescue, a traffic accident where Bomberos responded, a gas leak, etc.), whether it happened recently or in the past.",
      false:
        "The article's main subject is not a specific incident attended by Bomberos: it is institutional or political news (contracts, purchases, budgets, investigations), aggregate statistics or yearly balances, prevention advice or public alerts, opinion or analysis, an incident attended only by Cruz Roja, Policía de Tránsito, OIJ, or other agencies without Bomberos involvement, an accident merely involving a Bomberos vehicle or station rather than an emergency attended by Bomberos, an event outside Costa Rica, or it only mentions Bomberos or incidents in passing."
    }
  },
  category: {
    type: "choice",
    instructions: "Which category best describes the main subject of this article?",
    criteria: {
      incident_report:
        "A report about one or more specific, real-world incidents or emergencies attended by Bomberos de Costa Rica (fires, rescues, accidents, hazardous materials, etc.).",
      politics_or_institutional:
        "Institutional, political, contractual, budget, procurement, or legal news about the Cuerpo de Bomberos or related authorities.",
      statistics_or_balance:
        "Aggregate statistics, yearly or monthly balances, or trend reports about incidents or the work of Bomberos, without focusing on one specific incident.",
      prevention_or_advice:
        "Prevention campaigns, safety recommendations, public alerts, or advice to the public.",
      opinion_or_analysis: "Opinion columns, editorials, analysis, or non-news commentary.",
      other:
        "Anything else (including Cruz Roja-only or Tránsito-only accidents without Bomberos, international incidents, sports, entertainment, etc.)."
    }
  }
} as const;

export interface NewsGateInput {
  outlet: NewsOutlet;
  title: string;
  publishedAt: Date;
  contentText: string;
  section?: string | null;
}

export interface NewsGateResult {
  pass: boolean;
  probability: number;
  confidence: number | null;
  category: string | null;
  categoryProbabilities: Record<string, number> | null;
  model: string;
  durationMs: number;
  promptTokens: number | null;
}

export interface RunNewsGateParams {
  baseURL: string;
  apiKey: string;
  model: string;
  input: NewsGateInput;
  rejectThreshold?: number;
  fetchFn?: FetchLike;
}

interface DecisionAnswer {
  kind?: string;
  value?: number | string;
  confidence?: number;
  probabilities?: Record<string, number>;
}

interface DecisionResponse {
  model?: string;
  answers?: Record<string, DecisionAnswer>;
  usage?: { prompt_tokens?: number };
  error?: { message?: string } | string;
}

/**
 * Formats the article as clearly delimited untrusted text for the decision model.
 */
export function buildNewsGateState(input: NewsGateInput): string {
  const outletLabel = NEWS_OUTLET_LABELS[input.outlet];
  const body = (
    input.contentText.length > MAX_CONTENT_CHARS
      ? `${input.contentText.slice(0, MAX_CONTENT_CHARS)}\n[...]`
      : input.contentText
  ).replace(/<\/article_body>/gi, "&lt;/article_body&gt;");

  return [
    `Outlet: ${outletLabel}`,
    `Published: ${input.publishedAt.toISOString()}`,
    ...(input.section ? [`Section: ${input.section}`] : []),
    `Title: ${input.title}`,
    "",
    "<article_body>",
    body,
    "</article_body>"
  ].join("\n");
}

/**
 * Evaluates a keyword-matched article using an OpenAI-compatible `/decisions` endpoint.
 * Returns `pass: true` when `p(incident) >= rejectThreshold`.
 */
export async function evaluateNewsGate(params: RunNewsGateParams): Promise<NewsGateResult> {
  const tracer = trace.getTracer("sync-v2");
  const rejectThreshold = params.rejectThreshold ?? DEFAULT_NEWS_GATE_REJECT_THRESHOLD;
  const fetchFn = params.fetchFn ?? fetch;

  return tracer.startActiveSpan(
    "sync.news.gate",
    {
      attributes: {
        "decision.model": params.model,
        "decision.threshold": rejectThreshold,
        "news.outlet": params.input.outlet
      }
    },
    async (span): Promise<NewsGateResult> => {
      const startedAt = performance.now();
      try {
        const url = `${params.baseURL.replace(/\/+$/, "")}/decisions`;
        const state = buildNewsGateState(params.input);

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
            questions: NEWS_GATE_QUESTIONS
          }),
          signal: AbortSignal.timeout(GATE_TIMEOUT_MS)
        });

        if (!response.ok) {
          throw new Error(`News gate decision endpoint failed with status ${response.status}`);
        }

        const data = (await response.json()) as DecisionResponse;
        if (data.error) {
          const msg = typeof data.error === "string" ? data.error : data.error.message;
          throw new Error(`News gate decision error: ${msg ?? "unknown"}`);
        }

        const noul = data.answers?.is_incident_report;
        const probability = typeof noul?.value === "number" ? noul.value : null;
        if (probability === null || !Number.isFinite(probability)) {
          throw new Error("News gate decision endpoint returned no valid probability");
        }

        const confidence = typeof noul?.confidence === "number" ? noul.confidence : null;
        const choice = data.answers?.category;
        const category = typeof choice?.value === "string" ? choice.value : null;
        const categoryProbabilities =
          choice?.probabilities && typeof choice.probabilities === "object"
            ? choice.probabilities
            : null;

        const durationMs = Math.round(performance.now() - startedAt);
        const promptTokens =
          typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null;
        const pass = probability >= rejectThreshold;
        const returnedModel = data.model ?? params.model;

        span.setAttributes({
          "decision.returned_model": returnedModel,
          "decision.probability": probability,
          "decision.pass": pass,
          ...(category ? { "decision.category": category } : {}),
          ...(promptTokens !== null ? { "decision.prompt_tokens": promptTokens } : {})
        });

        return {
          pass,
          probability,
          confidence,
          category,
          categoryProbabilities,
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
