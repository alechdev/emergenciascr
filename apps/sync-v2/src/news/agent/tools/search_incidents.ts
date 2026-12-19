/** Path-derived tool name: `search_incidents`. */
import { tool, type Tool } from "ai";
import { z } from "zod";

import {
  DEFAULT_SEARCH_LIMIT,
  INCIDENT_SEARCH_SORTS,
  MAX_SEARCH_LIMIT,
  searchIncidents,
  type IncidentSearchInput
} from "../lib/incident-search";
import { toolErrorMessage } from "../lib/tool-error";

import type { IncidentToolContext } from "../lib/tool-context";

export const searchIncidentsInputSchema = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Case-insensitive single substring searched in the incident details, address, or consecutive code (e.g. 'ABEJAS', 'COLISION', 'AVALON', 'FUEGO'). SIGAE text is mostly uppercase without accents; prefer unaccented uppercase words."
    ),
  from: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Inclusive lower bound for the incident report time (reportedAt). ISO 8601, e.g. '2026-12-17T05:00:00-06:00'. Timestamps without an offset are read as Costa Rica time (UTC-6)."
    ),
  to: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Inclusive upper bound for the incident report time (reportedAt). ISO 8601 with -06:00 offset (Costa Rica)."
    ),
  status: z.enum(["open", "closed"]).optional().describe("Only open or only closed incidents."),
  stationIds: z
    .array(z.number().int().positive())
    .max(50)
    .optional()
    .describe("Only incidents where the station was responsible or dispatched. See list_stations."),
  typeCodes: z
    .array(z.string().min(1))
    .max(50)
    .optional()
    .describe(
      "Reported incident classification codes (category or specific), e.g. '7' or '7.1.1'. See search_incident_types."
    ),
  bbox: z
    .object({
      west: z.number(),
      south: z.number(),
      east: z.number(),
      north: z.number()
    })
    .optional()
    .describe("Bounding box on the incident coordinates (degrees)."),
  near: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      radiusKm: z.number().positive().max(50).default(2)
    })
    .optional()
    .describe(
      "Search incidents within radiusKm of a point, returned nearest first with distanceMeters. Cannot be paged with cursor."
    ),
  ids: z
    .array(z.number().int().positive())
    .max(100)
    .optional()
    .describe("Fetch specific incident IDs directly."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_SEARCH_LIMIT)
    .default(DEFAULT_SEARCH_LIMIT)
    .optional()
    .describe(`Max results (default ${DEFAULT_SEARCH_LIMIT}, max ${MAX_SEARCH_LIMIT}).`),
  sort: z
    .enum(INCIDENT_SEARCH_SORTS)
    .default("-reportedAt")
    .optional()
    .describe("Sort order (default '-reportedAt', newest first)."),
  cursor: z
    .string()
    .min(1)
    .optional()
    .describe("Pagination cursor from a previous search's nextCursor (same sort).")
});

export default function searchIncidentsTool({ database }: IncidentToolContext): Tool {
  return tool({
    description:
      "Search Bomberos de Costa Rica (SIGAE) incidents in the database. Read-only, no rate limit. " +
      "Returns compact incident summaries: id, consecutive, reportedAt (UTC + Costa Rica local), " +
      "title, details, address, location, classification, station, coordinates and dispatch counts. " +
      "Combine filters with AND. Prefer narrow reportedAt windows (e.g. +/- 30 min, widen to +/- 2 h) " +
      "since incidents are timestamped when reported (Costa Rica is UTC-6). Use `q` with a single " +
      "unaccented uppercase keyword for SIGAE's uppercase text. Use `near` for proximity searches. " +
      "If a result has hasMore=true, call again with cursor (same sort) or narrow the filters.",
    inputSchema: searchIncidentsInputSchema,
    execute: async (input) => {
      try {
        return await searchIncidents(input as IncidentSearchInput, database);
      } catch (error) {
        return { error: toolErrorMessage(error) };
      }
    }
  });
}
