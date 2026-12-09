import { formatTypeLabel } from "@emergenciascr/lib/spelling/incident-text";

import { buildCacheControlHeader } from "../../core/http";
import { defineRoute } from "../../core/route";
import { listIncidentTypes } from "../../lib/incident-types";
import { problemResponseDefinition } from "../../schemas/shared";
import { typesListResponse } from "../../schemas/v1/types";

export const typesRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/v1/types",
    operationId: "listIncidentTypes",
    summary: "List incident types",
    description: "Retrieve every incident type with its hierarchy metadata.",
    tags: ["Types"],
    responses: {
      200: {
        description: "List of incident types",
        schema: typesListResponse
      },
      500: problemResponseDefinition("Unexpected server error")
    },
    cacheControl: buildCacheControlHeader(3600),
    async handler(context) {
      const types = await listIncidentTypes();

      return context.json({
        data: types.map((type) => ({
          ...type,
          name: formatTypeLabel(type.name)
        })),
        meta: { total: types.length }
      });
    }
  })
];
