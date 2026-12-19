/** Path-derived tool name: `list_stations`. */
import { tool, type Tool } from "ai";
import { z } from "zod";

import { listStations } from "../lib/incident-search";
import { toolErrorMessage } from "../lib/tool-error";

import type { IncidentToolContext } from "../lib/tool-context";

export const listStationsInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Optional case-insensitive substring to filter station names or station keys.")
});

export default function listStationsTool({ database }: IncidentToolContext): Tool {
  return tool({
    description:
      "List fire stations (id, key, name, coordinates, operative). Optionally filter by a " +
      "substring of the station name or key. Use it to resolve station names/IDs.",
    inputSchema: listStationsInputSchema,
    execute: async (input) => {
      try {
        return await listStations(input, database);
      } catch (error) {
        return { error: toolErrorMessage(error) };
      }
    }
  });
}
