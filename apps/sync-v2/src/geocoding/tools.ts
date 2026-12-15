import { SpanStatusCode, trace } from "@opentelemetry/api";
import { type ToolSet, tool } from "ai";
import { z } from "zod";

import { applyOffset, haversineDistanceMeters } from "./geo";
import { GEOCODING_USER_AGENT, type GooglePlaceResult, type PhotonHit } from "./types";

import type { DailyQuotaLimiter } from "./quota";

const HTTP_TIMEOUT_MS = 8_000;
const GOOGLE_SEARCH_TEXT_URL = "https://places.googleapis.com/v1/places:searchText";
const GOOGLE_PLACE_DETAILS_BASE_URL = "https://places.googleapis.com/v1/places";

export type FetchLike = typeof fetch;

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    osm_key?: string;
    osm_value?: string;
    street?: string;
    district?: string;
    city?: string;
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

export async function searchPhoton(params: {
  baseUrl: string;
  query: string;
  nearLat: number;
  nearLon: number;
  stationLatitude: number;
  stationLongitude: number;
  fetchFn?: FetchLike;
}): Promise<PhotonHit[]> {
  const fetchFn = params.fetchFn ?? fetch;
  const trimmedBase = params.baseUrl.replace(/\/+$/, "");
  const url = new URL(`${trimmedBase}/api`);
  url.searchParams.set("q", params.query);
  url.searchParams.set("lat", String(params.nearLat));
  url.searchParams.set("lon", String(params.nearLon));
  url.searchParams.set("limit", "5");

  const response = await fetchFn(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": GEOCODING_USER_AGENT
    },
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new Error(`Photon request failed with status ${response.status}`);
  }

  const data = (await response.json()) as PhotonResponse;
  const features = data.features ?? [];

  const hits: PhotonHit[] = [];
  for (const feature of features) {
    const coords = feature.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const props = feature.properties ?? {};
    hits.push({
      name: props.name ?? null,
      osmKey: props.osm_key ?? null,
      osmValue: props.osm_value ?? null,
      street: props.street ?? null,
      district: props.district ?? null,
      city: props.city ?? null,
      lat,
      lon,
      distanceFromStationMeters: Math.round(
        haversineDistanceMeters(lat, lon, params.stationLatitude, params.stationLongitude)
      )
    });
  }
  return hits;
}

interface GoogleSearchTextResponse {
  places?: Array<{ id?: string }>;
}

interface GooglePlaceDetailsResponse {
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
}

/**
 * Strict 2-step Essentials-only Google Places API (New) lookup:
 * 1. `places:searchText` with `X-Goog-FieldMask: places.id` (IDs Only SKU — unlimited, $0).
 * 2. `places/<id>` for the top candidate ONLY with `X-Goog-FieldMask: location,formattedAddress`
 *    (Place Details Essentials SKU — 10,000 free/mo).
 *
 * NEVER add `displayName`, `rating`, `businessStatus`, etc. to the field mask, as that
 * upgrades billing from Essentials to Pro/Enterprise.
 */
export async function searchGooglePlace(params: {
  apiKey?: string;
  query: string;
  nearLat: number;
  nearLon: number;
  stationLatitude: number;
  stationLongitude: number;
  quota?: DailyQuotaLimiter;
  fetchFn?: FetchLike;
}): Promise<GooglePlaceResult> {
  if (!params.apiKey) {
    return {
      found: false,
      disabled: true,
      reason: "Google Places fallback is disabled (GOOGLE_MAPS_API_KEY not configured)."
    };
  }

  if (params.quota) {
    const check = await params.quota.tryConsume();
    if (!check.allowed) {
      return {
        found: false,
        disabled: true,
        reason: `Daily Google Places quota reached (${check.count}/${check.limit}).`
      };
    }
  }

  const fetchFn = params.fetchFn ?? fetch;

  const searchResponse = await fetchFn(GOOGLE_SEARCH_TEXT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": GEOCODING_USER_AGENT,
      "X-Goog-Api-Key": params.apiKey,
      "X-Goog-FieldMask": "places.id"
    },
    body: JSON.stringify({
      textQuery: params.query,
      regionCode: "CR",
      maxResultCount: 3,
      locationBias: {
        circle: {
          center: { latitude: params.nearLat, longitude: params.nearLon },
          radius: 20000
        }
      }
    }),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS)
  });

  if (!searchResponse.ok) {
    throw new Error(`Google Places searchText failed with status ${searchResponse.status}`);
  }

  const searchData = (await searchResponse.json()) as GoogleSearchTextResponse;
  const placeId = searchData.places?.[0]?.id;
  if (!placeId) {
    return { found: false };
  }

  const detailsUrl = `${GOOGLE_PLACE_DETAILS_BASE_URL}/${encodeURIComponent(placeId)}`;
  const detailsResponse = await fetchFn(detailsUrl, {
    method: "GET",
    headers: {
      "User-Agent": GEOCODING_USER_AGENT,
      "X-Goog-Api-Key": params.apiKey,
      "X-Goog-FieldMask": "location,formattedAddress"
    },
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS)
  });

  if (!detailsResponse.ok) {
    throw new Error(`Google Places details failed with status ${detailsResponse.status}`);
  }

  const details = (await detailsResponse.json()) as GooglePlaceDetailsResponse;
  const lat = details.location?.latitude;
  const lon = details.location?.longitude;
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { found: false };
  }

  return {
    found: true,
    lat,
    lon,
    formattedAddress: details.formattedAddress ?? null,
    distanceFromStationMeters: Math.round(
      haversineDistanceMeters(lat, lon, params.stationLatitude, params.stationLongitude)
    )
  };
}

export const DEFAULT_MAX_GOOGLE_CALLS_PER_INCIDENT = 2;

export interface GeocodingToolsConfig {
  photonBaseUrl: string;
  googleMapsApiKey?: string;
  googleQuota?: DailyQuotaLimiter;
  /** Max Google Places calls allowed for a single incident (default 2). Photon & offset are unlimited. */
  maxGoogleCallsPerIncident?: number;
  stationLatitude: number;
  stationLongitude: number;
  fetchFn?: FetchLike;
}

export interface GeocodingToolCounters {
  photonCalls: number;
  googleCalls: number;
  offsetCalls: number;
}

export function createGeocodingTools(config: GeocodingToolsConfig): {
  tools: ToolSet;
  counters: GeocodingToolCounters;
} {
  const tracer = trace.getTracer("sync-v2");
  const maxGoogleCalls = config.maxGoogleCallsPerIncident ?? DEFAULT_MAX_GOOGLE_CALLS_PER_INCIDENT;
  const counters: GeocodingToolCounters = {
    photonCalls: 0,
    googleCalls: 0,
    offsetCalls: 0
  };

  const tools = {
    search_photon: tool({
      description:
        "Primary free & unlimited Costa Rica geocoder (Photon / OpenStreetMap). " +
        "Always try this first, biased near the responsible fire station. " +
        "Strictly verify returned names because Photon does eager partial-word matching.",
      inputSchema: z.object({
        query: z.string().min(1).describe("Place, landmark, street, barrio, or district name"),
        nearLat: z.number().describe("Bias latitude (typically the responsible station latitude)"),
        nearLon: z.number().describe("Bias longitude (typically the responsible station longitude)")
      }),
      execute: async ({ query, nearLat, nearLon }) =>
        tracer.startActiveSpan(
          "sync.geocode.tool.photon",
          {
            attributes: {
              "tool.name": "search_photon",
              "tool.query": query,
              "tool.near_lat": nearLat,
              "tool.near_lon": nearLon
            }
          },
          async (span) => {
            counters.photonCalls += 1;
            try {
              const hits = await searchPhoton({
                baseUrl: config.photonBaseUrl,
                query,
                nearLat,
                nearLon,
                stationLatitude: config.stationLatitude,
                stationLongitude: config.stationLongitude,
                fetchFn: config.fetchFn
              });
              span.setAttributes({
                "tool.hits_count": hits.length,
                ...(hits[0]?.name ? { "tool.top_hit": hits[0].name } : {})
              });
              return { hits };
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              span.setStatus({ code: SpanStatusCode.ERROR, message });
              return { hits: [], error: message };
            } finally {
              span.end();
            }
          }
        )
    }),

    search_google_place: tool({
      description:
        `Fallback geocoder using Google Places API (limited to at most ${maxGoogleCalls} calls per incident and a daily quota). ` +
        "ONLY call when search_photon fails to find a specific, real commercial business or " +
        "named landmark likely to be on Google Maps. Never call for vague addresses, defunct " +
        "landmarks ('antigua...'), or references to the fire station itself.",
      inputSchema: z.object({
        query: z
          .string()
          .min(1)
          .describe("Specific business or landmark name plus canton/district context"),
        nearLat: z.number().describe("Bias latitude"),
        nearLon: z.number().describe("Bias longitude")
      }),
      execute: async ({ query, nearLat, nearLon }) =>
        tracer.startActiveSpan(
          "sync.geocode.tool.google",
          {
            attributes: {
              "tool.name": "search_google_place",
              "tool.query": query,
              "tool.near_lat": nearLat,
              "tool.near_lon": nearLon
            }
          },
          async (span) => {
            try {
              if (counters.googleCalls >= maxGoogleCalls) {
                const reason = `Per-incident Google Places limit reached (${counters.googleCalls}/${maxGoogleCalls}). Use Photon results or fall back to the station.`;
                span.setAttributes({ "tool.disabled": true, "tool.reason": reason });
                return { found: false, disabled: true, reason };
              }
              const result = await searchGooglePlace({
                apiKey: config.googleMapsApiKey,
                query,
                nearLat,
                nearLon,
                stationLatitude: config.stationLatitude,
                stationLongitude: config.stationLongitude,
                quota: config.googleQuota,
                fetchFn: config.fetchFn
              });
              if (!result.disabled) {
                counters.googleCalls += 1;
              }
              span.setAttributes({
                "tool.found": result.found,
                "tool.disabled": Boolean(result.disabled),
                ...(result.formattedAddress
                  ? { "tool.formatted_address": result.formattedAddress }
                  : {}),
                ...(result.distanceFromStationMeters !== undefined
                  ? { "tool.distance_meters": result.distanceFromStationMeters }
                  : {}),
                ...(result.reason ? { "tool.reason": result.reason } : {})
              });
              return result;
            } catch (error) {
              counters.googleCalls += 1;
              const message = error instanceof Error ? error.message : String(error);
              span.setStatus({ code: SpanStatusCode.ERROR, message });
              return { found: false, error: message };
            } finally {
              span.end();
            }
          }
        )
    }),

    apply_offset: tool({
      description:
        "Deterministic coordinate offset helper. Always use this tool for Costa Rican cardinal " +
        "offsets (e.g. '200 m oeste y 100 m norte de X'). Use negative values for south " +
        "(negative northMeters) and west (negative eastMeters). For diagonals (NE/NW/SE/SW), " +
        "multiply distance by 0.7071 for each axis.",
      inputSchema: z.object({
        lat: z.number().describe("Anchor latitude"),
        lon: z.number().describe("Anchor longitude"),
        northMeters: z.number().describe("Meters north (positive) or south (negative); 0 if none"),
        eastMeters: z.number().describe("Meters east (positive) or west (negative); 0 if none")
      }),
      execute: async ({ lat, lon, northMeters, eastMeters }) =>
        tracer.startActiveSpan(
          "sync.geocode.tool.offset",
          {
            attributes: {
              "tool.name": "apply_offset",
              "tool.north_meters": northMeters,
              "tool.east_meters": eastMeters
            }
          },
          (span) => {
            counters.offsetCalls += 1;
            try {
              return applyOffset(lat, lon, northMeters, eastMeters);
            } finally {
              span.end();
            }
          }
        )
    })
  };

  return { tools, counters };
}
