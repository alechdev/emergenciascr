import { generateText, type LanguageModel } from "ai";
import { randomUUID } from "node:crypto";

import { AI_USER_AGENT } from "@/lib/ai/model";

import { loadIncidentStoryInstructions } from "./lib/instructions";
import {
  IncidentStoryOutputSchema,
  type IncidentStoryOutput,
  parseIncidentStoryOutput
} from "./lib/output";
import {
  type IncidentStoryInput,
  buildIncidentStoryPrompt,
  hashIncidentStoryInput
} from "./lib/prompt";

export type { IncidentStoryInput, IncidentStoryOutput };
export {
  IncidentStoryOutputSchema,
  buildIncidentStoryPrompt,
  hashIncidentStoryInput,
  parseIncidentStoryOutput
};

export const INCIDENT_STORY_USER_AGENT = AI_USER_AGENT;
const DEFAULT_STORY_TIMEOUT_MS = 60_000;

export interface RunIncidentStoryParams {
  model: LanguageModel;
  input: IncidentStoryInput;
  abortSignal?: AbortSignal;
}

export interface IncidentStoryResult {
  output: IncidentStoryOutput | null;
  rawText: string;
  durationMs: number;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
  error?: string;
}

/**
 * Synthesizes an original Spanish journalistic summary combining SIGAE operational data
 * with one or more linked news articles. Single structured-output LLM call.
 */
export async function generateIncidentStory(
  params: RunIncidentStoryParams
): Promise<IncidentStoryResult> {
  const startedAt = performance.now();
  const system = loadIncidentStoryInstructions();
  const prompt = buildIncidentStoryPrompt(params.input);
  const abortSignal = params.abortSignal
    ? AbortSignal.any([params.abortSignal, AbortSignal.timeout(DEFAULT_STORY_TIMEOUT_MS)])
    : AbortSignal.timeout(DEFAULT_STORY_TIMEOUT_MS);

  const result = await generateText({
    model: params.model,
    system,
    prompt,
    temperature: 0.2,
    headers: {
      "User-Agent": INCIDENT_STORY_USER_AGENT,
      "x-session-affinity": randomUUID()
    },
    experimental_telemetry: {
      isEnabled: true,
      functionId: "incident-story"
    },
    abortSignal
  });

  const durationMs = Math.round(performance.now() - startedAt);
  const usage = {
    inputTokens: result.usage?.inputTokens ?? null,
    outputTokens: result.usage?.outputTokens ?? null,
    totalTokens: result.usage?.totalTokens ?? null
  };

  const output = parseIncidentStoryOutput(result.text);
  if (!output) {
    return {
      output: null,
      rawText: result.text,
      durationMs,
      usage,
      error: "Model returned no valid structured incident story"
    };
  }

  return {
    output,
    rawText: result.text,
    durationMs,
    usage
  };
}
