import getIncidentTool from "./get_incident";
import listStationsTool from "./list_stations";
import searchIncidentTypesTool from "./search_incident_types";
import searchIncidentsTool from "./search_incidents";

import type { IncidentToolContext } from "../lib/tool-context";
/**
 * Tool registry for the incident-matching agent.
 *
 * Each file in this directory defines one tool named after its path
 * (`search_incidents.ts` -> `search_incidents`). The queue-spawned runner imports this
 * registry explicitly instead of scanning the filesystem.
 */
import type { Database } from "@emergenciascr/db/client";
import type { ToolSet } from "ai";

export function createIncidentSearchTools(database: Database): ToolSet {
  const context: IncidentToolContext = { database };
  return {
    search_incidents: searchIncidentsTool(context),
    get_incident: getIncidentTool(context),
    list_stations: listStationsTool(context),
    search_incident_types: searchIncidentTypesTool(context)
  };
}
