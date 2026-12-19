import { generateText, stepCountIs, type LanguageModel } from "ai";
/**
 * Incident-matching agent: model configuration and tool-calling loop.
 *
 * Layout (non-interactive agent spawned by the sync queue):
 *
 *   agent.ts         this file: runtime config (model provider, limits) and run loop
 *   instructions.md  static system prompt (loaded by lib/instructions.ts)
 *   tools/<name>.ts  one typed executable tool per file, named by its path
 *   lib/             shared helpers: database queries, prompt, output parsing, tool context
 *
 * Evals live outside this directory at apps/sync-v2/eval/incident-match.
 */
import { randomUUID } from "node:crypto";

import { createOpenAICompatibleModel } from "@/lib/ai/model";

import { loadIncidentMatchInstructions } from "./lib/instructions";
import { parseIncidentMatchOutput, type IncidentMatchOutput } from "./lib/output";
import { buildIncidentMatchPrompt, type NewsArticleInput } from "./lib/prompt";
import { createIncidentSearchTools } from "./tools";

import type { Database } from "@emergenciascr/db/client";

export type { IncidentMatchOutput, NewsArticleInput };
export { IncidentMatchOutputSchema, parseIncidentMatchOutput } from "./lib/output";
export { buildIncidentMatchPrompt } from "./lib/prompt";

export const INCIDENT_MATCH_USER_AGENT =
  "emergenciascr-news-match/0.1 (+https://emergenciascr.com)";
export const DEFAULT_MATCH_MAX_STEPS = 12;
const DEFAULT_MATCH_TIMEOUT_MS = 120_000;

export interface IncidentMatchToolCallTrace {
  toolName: string;
  input: unknown;
}

export interface IncidentMatchStepTrace {
  stepNumber: number;
  finishReason: string;
  text: string;
  toolCalls: IncidentMatchToolCallTrace[];
  toolResultSummaries: Array<{ toolName: string; summary: unknown }>;
}

export interface IncidentMatchAgentResult {
  output: IncidentMatchOutput | null;
  rawText: string;
  steps: IncidentMatchStepTrace[];
  toolCallCount: number;
  durationMs: number;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
  error?: string;
}

/** Builds an OpenAI-compatible language model for the agent from the caller's gateway config. */
export function createNewsAgentModel(config: {
  baseURL: string;
  apiKey: string;
  model: string;
}): LanguageModel {
  return createOpenAICompatibleModel({
    ...config,
    userAgent: INCIDENT_MATCH_USER_AGENT
  });
}

function summarizeToolOutput(output: unknown): unknown {
  if (!output || typeof output !== "object") return output;
  if (Array.isArray(output)) return { kind: "array", length: output.length };
  const record = output as Record<string, unknown>;
  if (Array.isArray(record.incidents)) {
    const incidents = record.incidents as Array<Record<string, unknown>>;
    return {
      kind: "search",
      count: incidents.length,
      hasMore: record.hasMore ?? null,
      ids: incidents.map((incident) => incident.id)
    };
  }
  if (typeof record.error === "string") return { error: record.error };
  if (typeof record.id === "number") {
    return { kind: "incident", id: record.id, title: record.title ?? null };
  }
  if (Array.isArray(record.types)) {
    const types = record.types as Array<Record<string, unknown>>;
    return { kind: "types", count: types.length, total: record.total ?? types.length };
  }
  if (record.count !== undefined) return { kind: "stations", count: record.count };
  return { kind: typeof output };
}

export interface RunIncidentMatchAgentParams {
  model: LanguageModel;
  database: Database;
  article: NewsArticleInput;
  maxSteps?: number;
  abortSignal?: AbortSignal;
}

export async function runIncidentMatchAgent(
  params: RunIncidentMatchAgentParams
): Promise<IncidentMatchAgentResult> {
  const startedAt = performance.now();
  const maxSteps = params.maxSteps ?? DEFAULT_MATCH_MAX_STEPS;
  const instructions = loadIncidentMatchInstructions();
  const tools = createIncidentSearchTools(params.database);
  const prompt = buildIncidentMatchPrompt(params.article);
  const headers = {
    "User-Agent": INCIDENT_MATCH_USER_AGENT,
    "x-session-affinity": randomUUID()
  };
  const abortSignal = params.abortSignal
    ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(DEFAULT_MATCH_TIMEOUT_MS)])
    : AbortSignal.timeout(DEFAULT_MATCH_TIMEOUT_MS);

  const result = await generateText({
    model: params.model,
    system: instructions,
    prompt,
    tools,
    stopWhen: stepCountIs(maxSteps),
    temperature: 0,
    headers,
    experimental_telemetry: {
      isEnabled: true,
      functionId: "news-match"
    },
    abortSignal
  });

  const steps: IncidentMatchStepTrace[] = result.steps.map((step, index) => ({
    stepNumber: index + 1,
    finishReason: step.finishReason,
    text: step.text,
    toolCalls: step.toolCalls.map((call) => ({
      toolName: call.toolName,
      input: call.input ?? null
    })),
    toolResultSummaries: step.toolResults.map((toolResult) => ({
      toolName: toolResult.toolName,
      summary: summarizeToolOutput(toolResult.output)
    }))
  }));

  let rawText = result.text;
  let output = parseIncidentMatchOutput(rawText);
  let error: string | undefined;
  let totalUsage = result.usage;

  if (!output) {
    try {
      const finalizeMessages = [
        { role: "user" as const, content: prompt },
        ...result.responseMessages,
        {
          role: "user" as const,
          content:
            "You have finished using the tools. Now output ONLY the final JSON object with matches and notes, with no markdown fences or extra text."
        }
      ];
      const finalized = await generateText({
        model: params.model,
        system: instructions,
        messages: finalizeMessages,
        temperature: 0,
        headers,
        experimental_telemetry: {
          isEnabled: true,
          functionId: "news-match-finalize"
        },
        abortSignal
      });
      rawText = finalized.text;
      output = parseIncidentMatchOutput(rawText);
      totalUsage = {
        ...totalUsage,
        inputTokens: (totalUsage.inputTokens ?? 0) + (finalized.usage.inputTokens ?? 0),
        outputTokens: (totalUsage.outputTokens ?? 0) + (finalized.usage.outputTokens ?? 0),
        totalTokens: (totalUsage.totalTokens ?? 0) + (finalized.usage.totalTokens ?? 0)
      };
      if (!output) error = "unparseable_output";
    } catch (finalizeError) {
      error = finalizeError instanceof Error ? finalizeError.message : String(finalizeError);
    }
  }

  return {
    output,
    rawText,
    steps,
    toolCallCount: steps.reduce((total, step) => total + step.toolCalls.length, 0),
    durationMs: Math.round(performance.now() - startedAt),
    usage: {
      inputTokens: totalUsage.inputTokens ?? null,
      outputTokens: totalUsage.outputTokens ?? null,
      totalTokens: totalUsage.totalTokens ?? null
    },
    ...(error ? { error } : {})
  };
}
