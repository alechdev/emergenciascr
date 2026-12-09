import {
  getIncidentByIdV1,
  getIncidentsV1,
  type IncidentV1Cursor,
  type IncidentV1SortDirection,
  type IncidentV1SortField
} from "@emergenciascr/db/queries/incidents-v1";

import { buildCacheControlHeader, problemResponse } from "../../core/http";
import { defineRoute } from "../../core/route";
import { encodeIncidentCursor, type IncidentCursor } from "../../lib/cursor";
import { mapIncidentDetail, mapIncidentSummary } from "../../lib/incidents-v1";
import { problemResponseDefinition } from "../../schemas/shared";
import {
  incidentDetailSchema,
  incidentParams,
  incidentsListQuery,
  incidentsListResponse,
  type IncidentSort
} from "../../schemas/v1/incidents";

const OPEN_INCIDENT_MAX_AGE_SECONDS = 60;
const CLOSED_INCIDENT_MAX_AGE_SECONDS = 3 * 60 * 60;
const LIST_CACHE_CONTROL = buildCacheControlHeader(OPEN_INCIDENT_MAX_AGE_SECONDS);

const incidentSorts = {
  reportedAt: { sortField: "reportedAt", sortDirection: "asc" },
  "-reportedAt": { sortField: "reportedAt", sortDirection: "desc" },
  updatedAt: { sortField: "updatedAt", sortDirection: "asc" },
  "-updatedAt": { sortField: "updatedAt", sortDirection: "desc" },
  id: { sortField: "id", sortDirection: "asc" },
  "-id": { sortField: "id", sortDirection: "desc" }
} as const satisfies Record<
  IncidentSort,
  { sortField: IncidentV1SortField; sortDirection: IncidentV1SortDirection }
>;

function toDatabaseCursor(
  cursor: IncidentCursor,
  sortField: IncidentV1SortField
): IncidentV1Cursor | null {
  if (sortField === "id") {
    return typeof cursor.v === "number" ? { sortValue: cursor.v, id: cursor.id } : null;
  }

  if (typeof cursor.v !== "string" || Number.isNaN(new Date(cursor.v).getTime())) {
    return null;
  }

  return { sortValue: cursor.v, id: cursor.id };
}

export const incidentsRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/v1/incidents",
    operationId: "listIncidents",
    summary: "List incidents",
    description:
      "Retrieve incidents with cursor pagination, filters, full-text search and bounding-box filtering.",
    tags: ["Incidents"],
    query: incidentsListQuery,
    responses: {
      200: {
        description: "Paginated list of incidents",
        schema: incidentsListResponse
      },
      400: problemResponseDefinition("Invalid query parameters"),
      500: problemResponseDefinition("Unexpected server error")
    },
    cacheControl: LIST_CACHE_CONTROL,
    async handler(context) {
      const { limit, cursor, sort, q, from, to, stations, ids, types, status, bbox } =
        context.query;
      const { sortField, sortDirection } = incidentSorts[sort];
      const databaseCursor = cursor ? toDatabaseCursor(cursor, sortField) : null;

      if (cursor && !databaseCursor) {
        return problemResponse(context, {
          status: 400,
          detail: "The cursor is not valid for the requested sort order.",
          errors: [
            {
              field: "cursor",
              code: "invalid_cursor",
              message: "The cursor value does not match the selected sort field."
            }
          ]
        });
      }

      const result = await getIncidentsV1({
        limit,
        sortField,
        sortDirection,
        cursor: databaseCursor,
        q: q ?? null,
        from: from ? new Date(from) : null,
        to: to ? new Date(to) : null,
        stations: stations ?? null,
        ids: ids ?? null,
        types: types ?? null,
        status: status ?? null,
        bbox: bbox ?? null
      });

      return context.json({
        data: result.data.map(mapIncidentSummary),
        meta: {
          limit,
          nextCursor: result.meta.nextCursor ? encodeIncidentCursor(result.meta.nextCursor) : null,
          hasMore: result.meta.hasMore
        }
      });
    }
  }),
  defineRoute({
    method: "GET",
    path: "/api/v1/incidents/:id",
    operationId: "getIncidentById",
    summary: "Retrieve an incident",
    description:
      "Retrieve one incident with its milestones and the stations and vehicles dispatched to it.",
    tags: ["Incidents"],
    params: incidentParams,
    responses: {
      200: {
        description: "Incident details",
        schema: incidentDetailSchema
      },
      400: problemResponseDefinition("Invalid incident identifier"),
      404: problemResponseDefinition("Incident not found"),
      500: problemResponseDefinition("Unexpected server error")
    },
    async handler(context) {
      const incident = await getIncidentByIdV1(context.params.id);

      if (!incident) {
        return problemResponse(context, {
          status: 404,
          detail: `Incident ${context.params.id} was not found.`
        });
      }

      const maxAge = incident.isOpen
        ? OPEN_INCIDENT_MAX_AGE_SECONDS
        : CLOSED_INCIDENT_MAX_AGE_SECONDS;

      return context.json(mapIncidentDetail(incident), {
        headers: {
          "Cache-Control": buildCacheControlHeader(maxAge)
        }
      });
    }
  })
];
