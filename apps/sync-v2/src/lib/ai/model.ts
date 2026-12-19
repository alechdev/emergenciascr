import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import type { LanguageModel } from "ai";

export const AI_USER_AGENT = "emergenciascr-sync/1.0 (+https://emergenciascr.com)";

export interface OpenAICompatibleModelConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  name?: string;
  userAgent?: string;
  supportsStructuredOutputs?: boolean;
}

/**
 * Creates an AI SDK `LanguageModel` backed by an OpenAI-compatible gateway.
 */
export function createOpenAICompatibleModel(config: OpenAICompatibleModelConfig): LanguageModel {
  const provider = createOpenAICompatible({
    name: config.name ?? "openai-compatible",
    baseURL: config.baseURL,
    apiKey: config.apiKey,
    headers: { "User-Agent": config.userAgent ?? AI_USER_AGENT },
    supportsStructuredOutputs: config.supportsStructuredOutputs ?? true
  });
  return provider(config.model);
}
