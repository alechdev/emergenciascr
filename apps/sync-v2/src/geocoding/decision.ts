import { SpanStatusCode, trace } from "@opentelemetry/api";

import { GEOCODING_USER_AGENT, type GeocodingInput } from "./types";

import type { FetchLike } from "./tools";

const DECISION_TIMEOUT_MS = 8_000;
export const DEFAULT_DECISION_THRESHOLD = 0.5;

export const REGEOCODE_DECISION_INSTRUCTIONS =
  "Does the updated address or details provide meaningfully new or corrected geographic location " +
  "information (such as a new landmark, street, barrio, or significantly different distance/direction) " +
  "that could produce more accurate map coordinates than the previous geocode? Answer false for mere " +
  "spelling/abbreviation tweaks, house color descriptions, or non-location incident notes.";

export interface RegeocodeDecisionInput {
  previousAddress: string;
  previousImportantDetails: string;
  previousMatchedLabel: string | null;
  previousPrecision: string | null;
  previousStatus: string;
  nextInput: Pick<GeocodingInput, "address" | "importantDetails">;
}

export interface RegeocodeDecisionResult {
  shouldRegeocode: boolean;
  probability: number;
  model: string;
  durationMs: number;
  promptTokens: number | null;
}

export interface RunRegeocodeDecisionParams {
  baseURL: string;
  apiKey: string;
  model: string;
  input: RegeocodeDecisionInput;
  threshold?: number;
  fetchFn?: FetchLike;
}

export function buildRegeocodeDecisionState(input: RegeocodeDecisionInput): string {
  const prevSummary =
    input.previousStatus === "fallback"
      ? "fell back to station (precision: station)"
      : input.previousMatchedLabel
        ? `matched "${input.previousMatchedLabel}" (precision: ${input.previousPrecision ?? "unknown"})`
        : `status: ${input.previousStatus} (precision: ${input.previousPrecision ?? "unknown"})`;

  return [
    `Previous geocode: ${prevSummary}`,
    `OLD address: ${input.previousAddress}`,
    `NEW address: ${input.nextInput.address}`,
    `OLD details: ${input.previousImportantDetails || "(none)"}`,
    `NEW details: ${input.nextInput.importantDetails || "(none)"}`
  ].join("\n");
}

interface DecisionApiResponse {
  answers?: Array<{
    type?: string;
    probability?: number;
    confidence?: number;
    value?: boolean;
  }>;
  usage?: {
    prompt_tokens?: number;
  };
}

/**
 * Calls the OpenAI-compatible `/decisions` endpoint with a single `predicate` question to
 * decide whether an address/details update adds meaningfully new location information.
 */
export async function shouldRegeocodeWithDecisionModel(
  params: RunRegeocodeDecisionParams
): Promise<RegeocodeDecisionResult> {
  const tracer = trace.getTracer("sync-v2");
  const threshold = params.threshold ?? DEFAULT_DECISION_THRESHOLD;
  const fetchFn = params.fetchFn ?? fetch;

  return tracer.startActiveSpan(
    "sync.geocode.decision",
    {
      attributes: {
        "decision.model": params.model,
        "decision.threshold": threshold
      }
    },
    async (span): Promise<RegeocodeDecisionResult> => {
      const startedAt = performance.now();
      try {
        const url = `${params.baseURL.replace(/\/+$/, "")}/decisions`;
        const state = buildRegeocodeDecisionState(params.input);

        const response = await fetchFn(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${params.apiKey}`,
            "User-Agent": GEOCODING_USER_AGENT
          },
          body: JSON.stringify({
            model: params.model,
            input: state,
            questions: [
              {
                id: "regeocode",
                type: "predicate",
                instructions: REGEOCODE_DECISION_INSTRUCTIONS
              }
            ]
          }),
          signal: AbortSignal.timeout(DECISION_TIMEOUT_MS)
        });

        if (!response.ok) {
          throw new Error(`Decision endpoint failed with status ${response.status}`);
        }

        const data = (await response.json()) as DecisionApiResponse;
        const answer = data.answers?.[0];
        const probability =
          typeof answer?.probability === "number"
            ? answer.probability
            : typeof answer?.confidence === "number" && typeof answer?.value === "boolean"
              ? answer.value
                ? answer.confidence
                : 1 - answer.confidence
              : null;

        if (probability === null || !Number.isFinite(probability)) {
          throw new Error("Decision endpoint returned no valid probability");
        }

        const durationMs = Math.round(performance.now() - startedAt);
        const promptTokens =
          typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null;
        const shouldRegeocode = probability >= threshold;

        span.setAttributes({
          "decision.probability": probability,
          "decision.should_regeocode": shouldRegeocode,
          ...(promptTokens !== null ? { "decision.prompt_tokens": promptTokens } : {})
        });

        return {
          shouldRegeocode,
          probability,
          model: params.model,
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
