import { getStationById, getStationsList } from "@emergenciascr/db/queries/stations";

import { buildCacheControlHeader, problemResponse } from "../../core/http";
import { defineRoute } from "../../core/route";
import { mapStation } from "../../lib/stations";
import { problemResponseDefinition } from "../../schemas/shared";
import {
  stationParams,
  stationsListQuery,
  stationsListResponse,
  stationSchema,
  type StationSort
} from "../../schemas/v1/stations";

const STATIONS_CACHE_CONTROL = buildCacheControlHeader(300);

const stationSorts = {
  key: ["stationKey", "asc"],
  "-key": ["stationKey", "desc"],
  name: ["name", "asc"],
  "-name": ["name", "desc"],
  id: ["id", "asc"],
  "-id": ["id", "desc"]
} as const satisfies Record<StationSort, readonly [string, string]>;

export const stationsRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/v1/stations",
    operationId: "listStations",
    summary: "List stations",
    description: "Retrieve stations with pagination, sorting, search and optional filters.",
    tags: ["Stations"],
    query: stationsListQuery,
    responses: {
      200: {
        description: "Paginated list of stations",
        schema: stationsListResponse
      },
      400: problemResponseDefinition("Invalid query parameters"),
      500: problemResponseDefinition("Unexpected server error")
    },
    cacheControl: STATIONS_CACHE_CONTROL,
    async handler(context) {
      const { limit, page, sort, q, key, isOperative, bbox } = context.query;
      const { data, meta } = await getStationsList({
        limit,
        page,
        sort: [...stationSorts[sort]],
        q: q ?? null,
        key: key ?? null,
        operative: isOperative ?? null,
        bbox: bbox ?? null
      });

      return context.json({
        data: data.map(mapStation),
        meta
      });
    }
  }),
  defineRoute({
    method: "GET",
    path: "/api/v1/stations/:id",
    operationId: "getStationById",
    summary: "Retrieve a station",
    description: "Retrieve one station by its identifier.",
    tags: ["Stations"],
    params: stationParams,
    responses: {
      200: {
        description: "Station details",
        schema: stationSchema
      },
      400: problemResponseDefinition("Invalid station identifier"),
      404: problemResponseDefinition("Station not found"),
      500: problemResponseDefinition("Unexpected server error")
    },
    cacheControl: STATIONS_CACHE_CONTROL,
    async handler(context) {
      const station = await getStationById({ id: context.params.id });

      if (!station) {
        return problemResponse(context, {
          status: 404,
          detail: `Station ${context.params.id} was not found.`
        });
      }

      return context.json(mapStation(station));
    }
  })
];
