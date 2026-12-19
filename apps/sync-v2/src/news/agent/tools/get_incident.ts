/** Path-derived tool name: `get_incident`. */
import { tool, type Tool } from "ai";
import { z } from "zod";

import { getIncidentDetails } from "../lib/incident-search";
import { toolErrorMessage } from "../lib/tool-error";

import type { IncidentToolContext } from "../lib/tool-context";

export const getIncidentInputSchema = z.object({
  id: z.number().int().positive().describe("Incident ID from search_incidents.")
});

export default function getIncidentTool({ database }: IncidentToolContext): Tool {
  return tool({
    description:
      "Get the full details of one incident by ID: all summary fields plus milestones " +
      "(controlled, fire under control, losses stopped, all clear), dispatched stations and " +
      "vehicles with unit numbers, plates and dispatch/arrival/departure/return times. " +
      "Use this to verify a candidate matches the article's facts.",
    inputSchema: getIncidentInputSchema,
    execute: async ({ id }) => {
      try {
        const incident = await getIncidentDetails(id, database);
        return incident ?? { error: `Incident ${id} not found` };
      } catch (error) {
        return { error: toolErrorMessage(error) };
      }
    }
  });
}
