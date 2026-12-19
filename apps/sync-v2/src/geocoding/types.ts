import { z } from "zod";

import { AI_USER_AGENT } from "@/lib/ai/model";

export const GEOCODING_USER_AGENT = AI_USER_AGENT;

export const GEOCODING_PRECISIONS = ["landmark", "street", "area", "station"] as const;
export type GeocodingPrecision = (typeof GEOCODING_PRECISIONS)[number];

export const GEOCODING_SOURCES = ["photon", "google", "station"] as const;
export type GeocodingSource = (typeof GEOCODING_SOURCES)[number];

export const GeocodingAgentOutputSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  precision: z.enum(GEOCODING_PRECISIONS),
  source: z.enum(GEOCODING_SOURCES),
  matchedLabel: z.string(),
  reasoning: z.string()
});

export type GeocodingAgentOutput = z.infer<typeof GeocodingAgentOutputSchema>;

export interface GeocodingInput {
  incidentId: number;
  address: string;
  importantDetails: string;
  province: string | null;
  canton: string | null;
  district: string | null;
  stationName: string | null;
  stationLatitude: number;
  stationLongitude: number;
}

export interface GeocodingStepTrace {
  stepNumber: number;
  finishReason: string;
  text: string;
  reasoningText?: string;
  toolCalls: Array<{
    toolCallId: string;
    toolName: string;
    input: unknown;
  }>;
  toolResults: Array<{
    toolCallId: string;
    toolName: string;
    output: unknown;
  }>;
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}

export interface GeocodingAgentResult {
  output: GeocodingAgentOutput;
  steps: GeocodingStepTrace[];
  stepCount: number;
  photonCalls: number;
  googleCalls: number;
  offsetCalls: number;
  usage: {
    inputTokens: number | null;
    cachedInputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
  durationMs: number;
}

export interface PhotonHit {
  name: string | null;
  osmKey: string | null;
  osmValue: string | null;
  street: string | null;
  district: string | null;
  city: string | null;
  lat: number;
  lon: number;
  distanceFromStationMeters: number;
}

export interface GooglePlaceResult {
  found: boolean;
  disabled?: boolean;
  reason?: string;
  lat?: number;
  lon?: number;
  formattedAddress?: string | null;
  distanceFromStationMeters?: number;
}
