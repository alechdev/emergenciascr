/** Path-derived tool name: `search_incident_types`. */
import { tool, type Tool } from "ai";
import { z } from "zod";

import { searchIncidentTypes } from "../lib/incident-search";
import { toolErrorMessage } from "../lib/tool-error";

import type { IncidentToolContext } from "../lib/tool-context";

export const searchIncidentTypesInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Optional case- and accent-insensitive substring on the type code or name."),
  parentCode: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Return this category and its descendants, e.g. '7' for transport emergencies."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .default(60)
    .optional()
    .describe("Max types (default 60, max 200).")
});

export default function searchIncidentTypesTool({ database }: IncidentToolContext): Tool {
  return tool({
    description:
      "List or search incident type codes (category and specific, with hierarchy). Without " +
      "filters returns the top two levels (categories and subcategories). Use parentCode to " +
      "get all descendants of a category, or query to search by code/name. Use codes with " +
      "search_incidents.typeCodes.",
    inputSchema: searchIncidentTypesInputSchema,
    execute: async (input) => {
      try {
        return await searchIncidentTypes(input, database);
      } catch (error) {
        return { error: toolErrorMessage(error) };
      }
    }
  });
}
