import { getStationByName, getStationsList } from "@emergenciascr/db/queries/stations";
import { formatAddress, formatStationName } from "@emergenciascr/lib/spelling/incident-text";

import { numberFromQueryValue, problemResponse } from "../../core/http";
import { defineRoute } from "../../core/route";
import {
  legacyStationByNameResponse,
  legacyStationParams,
  legacyStationsListQuery,
  legacyStationsListResponse
} from "../../schemas/legacy";
import { problemResponseDefinition } from "../../schemas/shared";
import { deprecationHeaders } from "./deprecation";

function parseBounds(searchParams: URLSearchParams) {
  const north = numberFromQueryValue(
    searchParams.get("bounds[north]") ?? searchParams.get("northBound")
  );
  const south = numberFromQueryValue(
    searchParams.get("bounds[south]") ?? searchParams.get("southBound")
  );
  const east = numberFromQueryValue(
    searchParams.get("bounds[east]") ?? searchParams.get("eastBound")
  );
  const west = numberFromQueryValue(
    searchParams.get("bounds[west]") ?? searchParams.get("westBound")
  );

  if (north === undefined || south === undefined || east === undefined || west === undefined) {
    return undefined;
  }

  return { north, south, east, west };
}

type StationRow = {
  id: number;
  name: string;
  stationKey: string;
  radioChannel: string | null;
  latitude: string;
  longitude: string;
  address: string | null;
  phoneNumber: string | null;
  fax: string | null;
  email: string | null;
  isOperative: boolean | null;
};

function formatStation(station: StationRow) {
  return {
    ...station,
    displayName: formatStationName(station.name),
    address: station.address ? formatAddress(station.address) : null
  };
}

export const legacyStationsRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/stations",
    operationId: "listStationsLegacy",
    summary: "List stations",
    description: "Deprecated unversioned route. Use /api/v1/stations instead.",
    tags: ["Legacy"],
    hidden: true,
    query: legacyStationsListQuery,
    headers: deprecationHeaders("/api/v1/stations"),
    responses: {
      200: {
        description: "List of stations",
        schema: legacyStationsListResponse
      }
    },
    async handler(context) {
      const { limit, page, q, operative, sort } = context.query;
      const bounds = context.query.bounds ?? parseBounds(context.url.searchParams);
      const { data, meta } = await getStationsList({
        limit,
        page,
        sort: sort ?? [],
        q,
        operative,
        bounds
      });

      return context.json({
        data: data.map(formatStation),
        meta
      });
    }
  }),
  defineRoute({
    method: "GET",
    path: "/api/stations/:name",
    operationId: "getStationByNameLegacy",
    summary: "Retrieve station",
    description: "Deprecated unversioned route. Use /api/v1/stations instead.",
    tags: ["Legacy"],
    hidden: true,
    params: legacyStationParams,
    headers: deprecationHeaders("/api/v1/stations"),
    responses: {
      200: {
        description: "Station details",
        schema: legacyStationByNameResponse
      },
      404: problemResponseDefinition("Station not found")
    },
    async handler(context) {
      const station = await getStationByName({ name: context.params.name.trim() });

      if (!station) {
        return problemResponse(context, {
          status: 404,
          detail: `Station ${context.params.name} was not found.`
        });
      }

      return context.json({ station: formatStation(station) });
    }
  })
];
