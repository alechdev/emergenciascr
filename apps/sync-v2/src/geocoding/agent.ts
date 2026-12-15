import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { type LanguageModel, Output, generateText, stepCountIs } from "ai";
import { randomUUID } from "node:crypto";

import { GEOCODING_SYSTEM_PROMPT, buildGeocodingUserPrompt } from "./prompt";
import { type GeocodingToolsConfig, createGeocodingTools } from "./tools";
import {
  GEOCODING_USER_AGENT,
  type GeocodingAgentOutput,
  GeocodingAgentOutputSchema,
  type GeocodingAgentResult,
  type GeocodingInput,
  type GeocodingStepTrace
} from "./types";

/** Generous step ceiling so free Photon / offset calls are never cut off prematurely. */
export const DEFAULT_MAX_STEPS = 10;

export interface OpenAIConfig {
  baseURL: string;
  apiKey: string;
  model: string;
}

export function createOpenAIModel(config: OpenAIConfig): LanguageModel {
  const provider = createOpenAICompatible({
    name: "openai",
    baseURL: config.baseURL,
    apiKey: config.apiKey,
    headers: { "User-Agent": GEOCODING_USER_AGENT },
    supportsStructuredOutputs: true
  });
  return provider(config.model);
}

export interface RunGeocodingAgentParams {
  model: LanguageModel;
  input: GeocodingInput;
  toolsConfig: Omit<GeocodingToolsConfig, "stationLatitude" | "stationLongitude">;
  maxSteps?: number;
  reasoning?: "low" | "medium" | "high" | "max";
  abortSignal?: AbortSignal;
}

/**
 * Runs the tool-calling geocoding agent (`maxSteps: 5` by default) and returns both the
 * validated structured output and the full step-by-step trace for DB persistence.
 */
export async function runGeocodingAgent(
  params: RunGeocodingAgentParams
): Promise<GeocodingAgentResult> {
  const startedAt = performance.now();
  const maxSteps = params.maxSteps ?? DEFAULT_MAX_STEPS;
  const reasoning = params.reasoning ?? "high";
  const sessionId = randomUUID();
  const headers = {
    "User-Agent": GEOCODING_USER_AGENT,
    "x-session-affinity": sessionId
  };

  const { tools, counters } = createGeocodingTools({
    ...params.toolsConfig,
    stationLatitude: params.input.stationLatitude,
    stationLongitude: params.input.stationLongitude
  });

  const userPrompt = buildGeocodingUserPrompt(params.input);

  const result = await generateText({
    model: params.model,
    system: GEOCODING_SYSTEM_PROMPT,
    prompt: userPrompt,
    tools,
    stopWhen: stepCountIs(maxSteps),
    reasoning,
    temperature: 0,
    headers,
    experimental_telemetry: {
      isEnabled: true,
      functionId: "incident-geocode"
    },
    abortSignal: params.abortSignal
  });

  const steps: GeocodingStepTrace[] = result.steps.map((step, index) => toStepTrace(step, index));

  let totalInputTokens = result.totalUsage?.inputTokens ?? null;
  let totalCachedInputTokens = result.totalUsage?.inputTokenDetails?.cacheReadTokens ?? null;
  let totalOutputTokens = result.totalUsage?.outputTokens ?? null;
  let totalTokens = result.totalUsage?.totalTokens ?? null;

  let parsed = tryParseAgentOutput(result.text);

  // If the model spent all tool steps without emitting a final JSON text turn (or returned
  // non-JSON text), run a tool-free finalization turn using structured Output.object (falling
  // back to plain JSON text extraction if the upstream endpoint rejects json_schema).
  if (!parsed) {
    const finalizeMessages = [
      { role: "user" as const, content: userPrompt },
      ...result.response.messages,
      {
        role: "user" as const,
        content:
          "You have finished gathering tool results. Now output ONLY the final JSON object with latitude, longitude, precision, source, matchedLabel, and reasoning. Do not call any tools or include markdown fences."
      }
    ];

    try {
      const structured = await generateText({
        model: params.model,
        system: GEOCODING_SYSTEM_PROMPT,
        messages: finalizeMessages,
        output: Output.object({ schema: GeocodingAgentOutputSchema }),
        reasoning,
        temperature: 0,
        headers,
        experimental_telemetry: {
          isEnabled: true,
          functionId: "incident-geocode-finalize"
        },
        abortSignal: params.abortSignal
      });

      for (const step of structured.steps) {
        steps.push(toStepTrace(step, steps.length));
      }

      totalInputTokens = sumTokens(totalInputTokens, structured.totalUsage?.inputTokens);
      totalCachedInputTokens = sumTokens(
        totalCachedInputTokens,
        structured.totalUsage?.inputTokenDetails?.cacheReadTokens
      );
      totalOutputTokens = sumTokens(totalOutputTokens, structured.totalUsage?.outputTokens);
      totalTokens = sumTokens(totalTokens, structured.totalUsage?.totalTokens);

      parsed = structured.output ?? tryParseAgentOutput(structured.text);
    } catch {
      const plain = await generateText({
        model: params.model,
        system: GEOCODING_SYSTEM_PROMPT,
        messages: finalizeMessages,
        reasoning,
        temperature: 0,
        headers,
        experimental_telemetry: {
          isEnabled: true,
          functionId: "incident-geocode-finalize"
        },
        abortSignal: params.abortSignal
      });

      for (const step of plain.steps) {
        steps.push(toStepTrace(step, steps.length));
      }

      totalInputTokens = sumTokens(totalInputTokens, plain.totalUsage?.inputTokens);
      totalCachedInputTokens = sumTokens(
        totalCachedInputTokens,
        plain.totalUsage?.inputTokenDetails?.cacheReadTokens
      );
      totalOutputTokens = sumTokens(totalOutputTokens, plain.totalUsage?.outputTokens);
      totalTokens = sumTokens(totalTokens, plain.totalUsage?.totalTokens);

      parsed = tryParseAgentOutput(plain.text);
    }
  }

  const durationMs = Math.round(performance.now() - startedAt);

  if (!parsed) {
    throw new Error(
      `Geocoding agent did not produce valid JSON output after ${steps.length} steps.`
    );
  }

  return {
    output: parsed,
    steps,
    stepCount: steps.length,
    photonCalls: counters.photonCalls,
    googleCalls: counters.googleCalls,
    offsetCalls: counters.offsetCalls,
    usage: {
      inputTokens: totalInputTokens,
      cachedInputTokens: totalCachedInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens
    },
    durationMs
  };
}

export function tryParseAgentOutput(rawText: string): GeocodingAgentOutput | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const candidates: string[] = [trimmed];

  // Strip optional markdown code fences (```json ... ```)
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.push(fenced[1].trim());
  }

  // Fallback: extract outermost JSON object if the model added surrounding prose
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const json = JSON.parse(candidate) as unknown;
      const parsed = GeocodingAgentOutputSchema.safeParse(json);
      if (parsed.success) return parsed.data;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

interface RawStepLike {
  finishReason: string;
  text: string;
  reasoningText?: string;
  toolCalls: ReadonlyArray<{
    toolCallId: string;
    toolName: string;
    input?: unknown;
  }>;
  toolResults: ReadonlyArray<{
    toolCallId: string;
    toolName: string;
    output?: unknown;
  }>;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

function toStepTrace(step: RawStepLike, index: number): GeocodingStepTrace {
  return {
    stepNumber: index + 1,
    finishReason: step.finishReason,
    text: step.text,
    ...(step.reasoningText ? { reasoningText: step.reasoningText } : {}),
    toolCalls: step.toolCalls.map((call) => ({
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: call.input ?? null
    })),
    toolResults: step.toolResults.map((res) => ({
      toolCallId: res.toolCallId,
      toolName: res.toolName,
      output: res.output ?? null
    })),
    usage: {
      ...(step.usage?.inputTokens !== undefined ? { inputTokens: step.usage.inputTokens } : {}),
      ...(step.usage?.outputTokens !== undefined ? { outputTokens: step.usage.outputTokens } : {}),
      ...(step.usage?.totalTokens !== undefined ? { totalTokens: step.usage.totalTokens } : {})
    }
  };
}

function sumTokens(a: number | null, b: number | undefined): number | null {
  if (a === null && b === undefined) return null;
  return (a ?? 0) + (b ?? 0);
}
