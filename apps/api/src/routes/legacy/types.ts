import { defineRoute } from "../../core/route";
import { listIncidentTypes } from "../../lib/incident-types";
import { legacyTypesListResponse } from "../../schemas/legacy";
import { deprecationHeaders } from "./deprecation";

export const legacyTypesRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/types",
    operationId: "listIncidentTypesLegacy",
    summary: "List incident types",
    description: "Deprecated unversioned route. Use /api/v1/types instead.",
    tags: ["Legacy"],
    hidden: true,
    headers: deprecationHeaders("/api/v1/types"),
    responses: {
      200: {
        description: "List of incident types",
        schema: legacyTypesListResponse
      }
    },
    async handler(context) {
      const types = await listIncidentTypes();

      return context.json({ items: types });
    }
  })
];
