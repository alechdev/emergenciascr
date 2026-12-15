import { getIncidentById, getIncidents } from "@emergenciascr/db/queries/incidents";
import {
  getFirstValidCoordinatePair,
  resolveIncidentCoordinates,
  toCoordinateNumber
} from "@emergenciascr/lib/incidents/coordinates";
import {
  getDispatchedVehicleLabel,
  getIncidentTitle,
  toIsoStringOrNull
} from "@emergenciascr/lib/incidents/formatters";
import { buildIncidentSlug } from "@emergenciascr/lib/slug";
import {
  formatAddress,
  formatCantonName,
  formatDistrictName,
  formatIncidentDetails,
  formatStationName,
  formatTypeLabel,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";

import { buildCacheControlHeader, numberFromQueryValue, problemResponse } from "../../core/http";
import { defineRoute } from "../../core/route";
import {
  legacyIncidentDetailSchema,
  legacyIncidentParams,
  legacyIncidentsListQuery,
  legacyIncidentsListResponse
} from "../../schemas/legacy";
import { problemResponseDefinition } from "../../schemas/shared";
import { deprecationHeaders } from "./deprecation";

const ONE_MINUTE_SECONDS = 60;
const THREE_HOURS_SECONDS = 3 * 60 * 60;

type IncidentDetail = NonNullable<Awaited<ReturnType<typeof getIncidentById>>>;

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

function buildIncidentType(
  code: string | null,
  name: string | null | undefined
): { code: string; name: string } | null {
  if (!code || !name) return null;

  return {
    code,
    name: formatTypeLabel(name)
  };
}

function buildDispatchedStations(incident: IncidentDetail) {
  const responsibleStationId =
    incident.dispatchedStations.find((station) => station.serviceTypeId === 1)?.station.id ??
    incident.responsibleStation ??
    null;
  const stationMap = new Map<
    number,
    {
      id: number;
      name: string;
      stationKey: string;
      isOperative: boolean;
      isResponsible: boolean;
      vehicles: Array<{
        id: number;
        internalNumber: string;
        plate: string;
        type: string;
        dispatchedTime: string | null;
        arrivalTime: string | null;
        departureTime: string | null;
        baseReturnTime: string | null;
      }>;
    }
  >();

  for (const dispatched of incident.dispatchedStations) {
    const stationId = dispatched.station.id;
    const isResponsible = dispatched.serviceTypeId === 1;
    const existing = stationMap.get(stationId);

    if (existing) {
      if (isResponsible) existing.isResponsible = true;
      continue;
    }

    stationMap.set(stationId, {
      id: stationId,
      name: dispatched.station.name,
      stationKey: dispatched.station.stationKey,
      isOperative: dispatched.station.isOperative ?? false,
      isResponsible,
      vehicles: []
    });
  }

  for (const vehicle of incident.dispatchedVehicles) {
    const stationId = vehicle.stationId ?? vehicle.station?.id;

    if (!stationId) continue;

    let station = stationMap.get(stationId);

    if (!station) {
      station = {
        id: stationId,
        name: vehicle.station?.name ?? "Estación desconocida",
        stationKey: "",
        isOperative: vehicle.station?.isOperative ?? false,
        isResponsible: false,
        vehicles: []
      };
      stationMap.set(stationId, station);
    }

    station.vehicles.push({
      id: vehicle.id,
      internalNumber: getDispatchedVehicleLabel(vehicle),
      plate: vehicle.vehicle?.plate ?? "N/A",
      type: vehicle.vehicle?.descriptionType ?? "N/A",
      dispatchedTime: toIsoStringOrNull(vehicle.dispatchedTime),
      arrivalTime: toIsoStringOrNull(vehicle.arrivalTime),
      departureTime: toIsoStringOrNull(vehicle.departureTime),
      baseReturnTime: toIsoStringOrNull(vehicle.baseReturnTime)
    });
  }

  if (
    !Array.from(stationMap.values()).some((station) => station.isResponsible) &&
    responsibleStationId
  ) {
    const fallback = stationMap.get(responsibleStationId);
    if (fallback) fallback.isResponsible = true;
  }

  return Array.from(stationMap.values()).map((station) => ({
    name: station.name,
    stationKey: station.stationKey,
    isResponsible: station.isResponsible,
    vehicles: station.vehicles
  }));
}

export const legacyIncidentsRoutes = [
  defineRoute({
    method: "GET",
    path: "/api/incidents",
    operationId: "listIncidentsLegacy",
    summary: "List all incidents",
    description: "Deprecated unversioned route. Use /api/v1/incidents instead.",
    tags: ["Legacy"],
    hidden: true,
    query: legacyIncidentsListQuery,
    headers: deprecationHeaders("/api/v1/incidents"),
    responses: {
      200: {
        description: "List of incidents",
        schema: legacyIncidentsListResponse
      }
    },
    cacheControl: buildCacheControlHeader(ONE_MINUTE_SECONDS),
    async handler(context) {
      const { pageSize, cursor, sort, start, end, ...filter } = context.query;
      const bounds = filter.bounds ?? parseBounds(context.url.searchParams);

      const { data, meta } = await getIncidents({
        pageSize: pageSize ?? 25,
        cursor: cursor ?? null,
        sort: sort ?? [],
        start: start ? new Date(start) : null,
        end: end ? new Date(end) : null,
        ...filter,
        bounds
      });

      return context.json({
        meta,
        data: data.map((incident) => {
          const location = {
            districtName: incident.districtName,
            cantonName: incident.cantonName,
            provinceName: incident.provinceName
          };
          const rawTitle = getIncidentTitle(
            incident.importantDetails,
            incident.specificIncidentType,
            incident.incidentType,
            location
          );
          const fallbackCoordinates = getFirstValidCoordinatePair([
            {
              latitude: toCoordinateNumber(incident.responsibleStationLatitude),
              longitude: toCoordinateNumber(incident.responsibleStationLongitude)
            }
          ]);
          const coordinates = resolveIncidentCoordinates({
            incidentId: incident.id,
            latitude: incident.latitude,
            longitude: incident.longitude,
            coordinatesSource: incident.coordinatesSource,
            fallbackLatitude: fallbackCoordinates?.latitude,
            fallbackLongitude: fallbackCoordinates?.longitude
          });

          return {
            id: incident.id,
            slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
            title: getIncidentHeadline(
              incident.importantDetails,
              incident.specificIncidentType,
              incident.incidentType,
              location
            ),
            isOpen: incident.isOpen,
            EEConsecutive: incident.EEConsecutive,
            address: formatAddress(incident.address),
            incidentTimestamp: incident.incidentTimestamp,
            modifiedAt: incident.modifiedAt,
            closedAt: toIsoStringOrNull(incident.closedAt),
            closedAtSource: incident.closedAtSource,
            importantDetails: formatIncidentDetails(incident.importantDetails),
            latitude: coordinates.latitude,
            longitude: coordinates.longitude,
            isTemporaryCoordinates: coordinates.isTemporaryCoordinates,
            dispatchType: buildIncidentType(
              incident.dispatchIncidentCode,
              incident.dispatchIncidentType
            ),
            specificDispatchType: buildIncidentType(
              incident.specificDispatchIncidentCode,
              incident.specificDispatchIncidentType
            ),
            actualType: buildIncidentType(incident.incidentTypeCode, incident.incidentType),
            specificActualType: buildIncidentType(
              incident.specificIncidentTypeCode,
              incident.specificIncidentType
            ),
            responsibleStationName: incident.responsibleStation
              ? formatStationName(incident.responsibleStation)
              : null,
            districtName: incident.districtName
              ? formatDistrictName(incident.districtName, incident.cantonName)
              : null,
            dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
            dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0,
            totalDispatched: incident.totalDispatched ?? 0
          };
        })
      });
    }
  }),
  defineRoute({
    method: "GET",
    path: "/api/incidents/:id",
    operationId: "getIncidentByIdLegacy",
    summary: "Retrieve an incident",
    description: "Deprecated unversioned route. Use /api/v1/incidents instead.",
    tags: ["Legacy"],
    hidden: true,
    params: legacyIncidentParams,
    headers: deprecationHeaders("/api/v1/incidents"),
    responses: {
      200: {
        description: "Incident details",
        schema: legacyIncidentDetailSchema
      },
      404: problemResponseDefinition("Incident not found")
    },
    async handler(context) {
      const incident = await getIncidentById({ id: context.params.id });

      if (!incident) {
        return problemResponse(context, {
          status: 404,
          detail: `Incident ${context.params.id} was not found.`
        });
      }

      const dispatchedStations = buildDispatchedStations(incident);
      const location = {
        districtName: incident.district?.name ?? null,
        cantonName: incident.canton?.name ?? null,
        provinceName: incident.province?.name ?? null
      };
      const rawTitle = getIncidentTitle(
        incident.importantDetails,
        incident.specificIncidentType?.name,
        incident.incidentType?.name,
        location
      );
      const fallbackCoordinates = getFirstValidCoordinatePair([
        {
          latitude: toCoordinateNumber(incident.station?.latitude),
          longitude: toCoordinateNumber(incident.station?.longitude)
        }
      ]);
      const coordinates = resolveIncidentCoordinates({
        incidentId: incident.id,
        latitude: incident.latitude,
        longitude: incident.longitude,
        coordinatesSource: incident.coordinatesSource,
        fallbackLatitude: fallbackCoordinates?.latitude,
        fallbackLongitude: fallbackCoordinates?.longitude
      });
      const ttlSeconds =
        incident.isOpen || incident.coordinatesClearedUpstream || coordinates.isTemporaryCoordinates
          ? ONE_MINUTE_SECONDS
          : THREE_HOURS_SECONDS;

      return context.json(
        {
          id: incident.id,
          slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
          title: getIncidentHeadline(
            incident.importantDetails,
            incident.specificIncidentType?.name,
            incident.incidentType?.name,
            location
          ),
          isOpen: incident.isOpen,
          EEConsecutive: incident.EEConsecutive,
          address: formatAddress(incident.address),
          incidentTimestamp: incident.incidentTimestamp,
          modifiedAt: incident.modifiedAt,
          closedAt: toIsoStringOrNull(incident.closedAt),
          closedAtSource: incident.closedAtSource,
          importantDetails: formatIncidentDetails(incident.importantDetails),
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
          isTemporaryCoordinates: coordinates.isTemporaryCoordinates,
          cantonName: incident.canton?.name ? formatCantonName(incident.canton.name) : null,
          dispatchType: buildIncidentType(
            incident.dispatchIncidentCode,
            incident.dispatchIncidentType?.name
          ),
          specificDispatchType: buildIncidentType(
            incident.specificDispatchIncidentCode,
            incident.specificDispatchIncidentType?.name
          ),
          actualType: buildIncidentType(incident.incidentCode, incident.incidentType?.name),
          specificActualType: buildIncidentType(
            incident.specificIncidentCode,
            incident.specificIncidentType?.name
          ),
          dispatchedStations
        },
        { headers: { "Cache-Control": buildCacheControlHeader(ttlSeconds) } }
      );
    }
  })
];
