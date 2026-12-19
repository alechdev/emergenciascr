import { asc } from "@emergenciascr/db/operators";
import {
  getIncidentByIdV1,
  getIncidentsV1,
  type IncidentV1BoundingBox,
  type IncidentV1Detail,
  type IncidentV1DispatchedStation,
  type IncidentV1DispatchedVehicle,
  type IncidentV1ListItem,
  type IncidentV1SortDirection,
  type IncidentV1SortField,
  type IncidentV1Type
} from "@emergenciascr/db/queries/incidents-v1";
import { incidentTypes, stations } from "@emergenciascr/db/schema";
import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import { resolveIncidentCoordinates } from "@emergenciascr/lib/incidents/coordinates";
import { toIsoStringOrNull } from "@emergenciascr/lib/incidents/formatters";
import {
  formatAddress,
  formatCantonName,
  formatDistrictName,
  formatIncidentDetails,
  formatProvinceName,
  formatStationName,
  formatTypeLabel,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";

/**
 * Read-only incident search layer for the news-matching agent.
 *
 * Wraps the same queries the public API uses (`getIncidentsV1`, `getIncidentByIdV1`) against a
 * `Database` passed in, with no rate limits and a few extras the public API doesn't expose
 * (nearby/radius search, compact agent-facing field formatting, station and type lookups).
 * All functions are strictly read-only. Tool definitions live in `../tools/`.
 */
import type { Database } from "@emergenciascr/db/client";

const EARTH_RADIUS_METERS = 6_371_000;
export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 50;
const NEARBY_CANDIDATE_LIMIT = 100;

export const INCIDENT_SEARCH_SORTS = [
  "reportedAt",
  "-reportedAt",
  "updatedAt",
  "-updatedAt",
  "id",
  "-id"
] as const;
export type IncidentSearchSort = (typeof INCIDENT_SEARCH_SORTS)[number];

const SORT_MAP: Record<
  IncidentSearchSort,
  { sortField: IncidentV1SortField; sortDirection: IncidentV1SortDirection }
> = {
  reportedAt: { sortField: "reportedAt", sortDirection: "asc" },
  "-reportedAt": { sortField: "reportedAt", sortDirection: "desc" },
  updatedAt: { sortField: "updatedAt", sortDirection: "asc" },
  "-updatedAt": { sortField: "updatedAt", sortDirection: "desc" },
  id: { sortField: "id", sortDirection: "asc" },
  "-id": { sortField: "id", sortDirection: "desc" }
};

export interface IncidentSearchBoundingBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface IncidentSearchNear {
  latitude: number;
  longitude: number;
  radiusKm?: number;
}

export interface IncidentSearchInput {
  q?: string;
  from?: string;
  to?: string;
  status?: "open" | "closed";
  stationIds?: number[];
  typeCodes?: string[];
  bbox?: IncidentSearchBoundingBox;
  near?: IncidentSearchNear;
  ids?: number[];
  limit?: number;
  sort?: IncidentSearchSort;
  cursor?: string;
}

export interface IncidentTypeRef {
  code: string;
  name: string;
}

export interface IncidentSummaryForAgent {
  id: number;
  consecutive: string;
  reportedAt: string;
  reportedAtCostaRica: string;
  closedAt: string | null;
  isOpen: boolean;
  title: string;
  details: string | null;
  address: string | null;
  location: {
    province: string | null;
    canton: string | null;
    district: string | null;
  };
  classification: {
    reported: {
      category: IncidentTypeRef | null;
      specific: IncidentTypeRef | null;
    };
    dispatched: {
      category: IncidentTypeRef | null;
      specific: IncidentTypeRef | null;
    };
  };
  responsibleStation: { id: number; key: string; name: string } | null;
  coordinates: { latitude: number; longitude: number; isApproximate: boolean } | null;
  dispatchSummary: { stationsCount: number; vehiclesCount: number };
  distanceMeters?: number;
}

export interface IncidentDetailForAgent extends IncidentSummaryForAgent {
  milestones: {
    controlledAt: string | null;
    fireUnderControlAt: string | null;
    lossesStoppedAt: string | null;
    allClearAt: string | null;
  };
  dispatchedStations: Array<{
    id: number;
    key: string;
    name: string;
    isResponsible: boolean;
    isOnFoot: boolean;
    vehicles: Array<{
      dispatchId: number;
      vehicleId: number | null;
      unitNumber: string | null;
      plate: string | null;
      type: string | null;
      isOnFoot: boolean;
      dispatchedAt: string | null;
      arrivedAt: string | null;
      departedAt: string | null;
      returnedToBaseAt: string | null;
    }>;
  }>;
}

export interface IncidentSearchResult {
  count: number;
  hasMore: boolean;
  nextCursor: string | null;
  incidents: IncidentSummaryForAgent[];
}

export interface StationForAgent {
  id: number;
  key: string;
  name: string;
  latitude: number;
  longitude: number;
  isOperative: boolean | null;
}

export interface IncidentTypeForAgent {
  code: string;
  name: string;
  parentCode: string | null;
  level: number;
}

export interface IncidentTypeSearchResult {
  total: number;
  count: number;
  types: IncidentTypeForAgent[];
}

const COSTA_RICA_DATE_TIME_FORMAT = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
} as const;

function formatCostaRicaDateTime(value: Date): string {
  // sv-SE formats as YYYY-MM-DD HH:mm:ss.
  return formatCostaRicaDate(value, COSTA_RICA_DATE_TIME_FORMAT, "sv-SE");
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function toTypeRef(type: IncidentV1Type | null): IncidentTypeRef | null {
  if (!type) return null;
  return { code: type.code, name: formatTypeLabel(type.name ?? type.code) };
}

function mapCoordinates(row: IncidentV1ListItem): IncidentSummaryForAgent["coordinates"] {
  const coordinates = resolveIncidentCoordinates({
    incidentId: row.id,
    latitude: row.latitude,
    longitude: row.longitude,
    coordinatesSource: row.coordinatesSource ?? null,
    fallbackLatitude: row.responsibleStation?.latitude,
    fallbackLongitude: row.responsibleStation?.longitude
  });
  if (!coordinates.hasStoredCoordinates && !coordinates.isTemporaryCoordinates) return null;
  return {
    latitude: round6(coordinates.latitude),
    longitude: round6(coordinates.longitude),
    isApproximate: coordinates.isTemporaryCoordinates
  };
}

export function mapIncidentSummary(row: IncidentV1ListItem): IncidentSummaryForAgent {
  const location = {
    province: row.provinceName ? formatProvinceName(row.provinceName) : null,
    canton: row.cantonName ? formatCantonName(row.cantonName) : null,
    district: row.districtName ? formatDistrictName(row.districtName, row.cantonName) : null
  };
  const details = row.importantDetails ? formatIncidentDetails(row.importantDetails) : null;

  return {
    id: row.id,
    consecutive: row.EEConsecutive,
    reportedAt: row.incidentTimestamp.toISOString(),
    reportedAtCostaRica: formatCostaRicaDateTime(row.incidentTimestamp),
    closedAt: toIsoStringOrNull(row.closedAt),
    isOpen: row.isOpen,
    title: getIncidentHeadline(
      row.importantDetails,
      row.specificActualType?.name,
      row.actualType?.name,
      {
        districtName: row.districtName,
        cantonName: row.cantonName,
        provinceName: row.provinceName
      }
    ),
    details,
    address: row.address ? formatAddress(row.address) : null,
    location,
    classification: {
      reported: {
        category: toTypeRef(row.actualType),
        specific: toTypeRef(row.specificActualType)
      },
      dispatched: {
        category: toTypeRef(row.dispatchType),
        specific: toTypeRef(row.specificDispatchType)
      }
    },
    responsibleStation: row.responsibleStation
      ? {
          id: row.responsibleStation.id,
          key: row.responsibleStation.stationKey,
          name: formatStationName(row.responsibleStation.name)
        }
      : null,
    coordinates: mapCoordinates(row),
    dispatchSummary: {
      stationsCount: row.stationsCount,
      vehiclesCount: row.vehiclesCount
    }
  };
}

function mapDispatchedVehicleForAgent(vehicle: IncidentV1DispatchedVehicle) {
  return {
    dispatchId: vehicle.id,
    vehicleId: vehicle.vehicleId,
    unitNumber: vehicle.vehicle?.internalNumber || vehicle.vehicleInternalNumber || null,
    plate: vehicle.vehicle?.plate || null,
    type: vehicle.vehicle?.descriptionType || null,
    isOnFoot: vehicle.attentionOnFoot ?? false,
    dispatchedAt: toIsoStringOrNull(vehicle.dispatchedTime),
    arrivedAt: toIsoStringOrNull(vehicle.arrivalTime),
    departedAt: toIsoStringOrNull(vehicle.departureTime),
    returnedToBaseAt: toIsoStringOrNull(vehicle.baseReturnTime)
  };
}

function mapDispatchedStationsForAgent(
  incident: IncidentV1Detail
): IncidentDetailForAgent["dispatchedStations"] {
  const byStation = new Map<number, IncidentDetailForAgent["dispatchedStations"][number]>();

  const ensureStation = (
    station: { id: number; key: string; name: string },
    extras?: { isResponsible?: boolean; isOnFoot?: boolean }
  ) => {
    let entry = byStation.get(station.id);
    if (!entry) {
      entry = {
        id: station.id,
        key: station.key,
        name: formatStationName(station.name),
        isResponsible: extras?.isResponsible ?? false,
        isOnFoot: extras?.isOnFoot ?? false,
        vehicles: []
      };
      byStation.set(station.id, entry);
    } else {
      entry.isResponsible ||= extras?.isResponsible ?? false;
      entry.isOnFoot ||= extras?.isOnFoot ?? false;
    }
    return entry;
  };

  for (const dispatched of incident.dispatchedStations as IncidentV1DispatchedStation[]) {
    ensureStation(
      {
        id: dispatched.station.id,
        key: dispatched.station.stationKey,
        name: dispatched.station.name
      },
      {
        isResponsible: dispatched.serviceTypeId === 1,
        isOnFoot: dispatched.attentionOnFoot
      }
    );
  }

  for (const vehicle of incident.dispatchedVehicles) {
    const stationId = vehicle.stationId ?? vehicle.station?.id;
    if (stationId === undefined) continue;
    const stationName = vehicle.station?.name ?? "Estación desconocida";
    const entry = ensureStation(
      {
        id: stationId,
        key: vehicle.station?.stationKey ?? "",
        name: stationName
      },
      { isOnFoot: vehicle.attentionOnFoot ?? false }
    );
    entry.vehicles.push(mapDispatchedVehicleForAgent(vehicle));
  }

  const responsibleId =
    incident.dispatchedStations.find((station) => station.serviceTypeId === 1)?.station.id ??
    incident.responsibleStation?.id ??
    null;
  if (
    responsibleId !== null &&
    !Array.from(byStation.values()).some((station) => station.isResponsible)
  ) {
    const fallback = byStation.get(responsibleId);
    if (fallback) fallback.isResponsible = true;
  }

  return Array.from(byStation.values());
}

export function mapIncidentDetail(incident: IncidentV1Detail): IncidentDetailForAgent {
  return {
    ...mapIncidentSummary(incident),
    milestones: {
      controlledAt: toIsoStringOrNull(incident.controlledAt),
      fireUnderControlAt: toIsoStringOrNull(incident.fireUnderControlAt),
      lossesStoppedAt: toIsoStringOrNull(incident.lossesStoppedAt),
      allClearAt: toIsoStringOrNull(incident.allClearAt)
    },
    dispatchedStations: mapDispatchedStationsForAgent(incident)
  };
}

/**
 * Parses an ISO 8601 date-time. Timestamps without an explicit offset (or a bare date) are
 * read as Costa Rica local time (UTC-6), which is what an agent reading a Spanish article
 * will naturally provide.
 */
export function parseIncidentDateTime(input: string, label: string): Date {
  const value = input.trim();
  let date: Date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date = new Date(`${value}T00:00:00-06:00`);
  } else {
    const normalized = value.replace(" ", "T");
    const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(normalized);
    date = new Date(hasZone ? normalized : `${normalized}-06:00`);
  }
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${label}: ${input}`);
  }
  return date;
}

function decodeCursor(value: string): { sortValue: string | number; id: number } {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as {
      v?: unknown;
      id?: unknown;
    };
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.id === "number" &&
      Number.isInteger(parsed.id) &&
      parsed.id > 0 &&
      (typeof parsed.v === "string" || typeof parsed.v === "number")
    ) {
      return { sortValue: parsed.v, id: parsed.id };
    }
  } catch {
    // Fall through to the friendly error below.
  }
  throw new Error("Invalid cursor");
}

function encodeCursor(cursor: { sortValue: string | number; id: number }): string {
  return Buffer.from(JSON.stringify({ v: cursor.sortValue, id: cursor.id })).toString("base64url");
}

export function haversineDistanceMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = toRadians(latitudeB - latitudeA);
  const lonDelta = toRadians(longitudeB - longitudeA);
  const a =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) * Math.cos(toRadians(latitudeB)) * Math.sin(lonDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function boundingBoxAround(
  latitude: number,
  longitude: number,
  radiusKm: number
): IncidentSearchBoundingBox {
  const latDelta = radiusKm / 111.32;
  const lonDelta = radiusKm / (111.32 * Math.max(Math.cos((latitude * Math.PI) / 180), 0.01));
  return {
    west: longitude - lonDelta,
    south: latitude - latDelta,
    east: longitude + lonDelta,
    north: latitude + latDelta
  };
}

function intersectBoundingBoxes(
  a: IncidentSearchBoundingBox,
  b: IncidentSearchBoundingBox
): IncidentSearchBoundingBox {
  return {
    west: Math.max(a.west, b.west),
    south: Math.max(a.south, b.south),
    east: Math.min(a.east, b.east),
    north: Math.min(a.north, b.north)
  };
}

/**
 * Searches incidents without rate limits. Same filters as `GET /api/v1/incidents`, plus `near`
 * (radius around a coordinate, nearest first). Throws on invalid input.
 */
export async function searchIncidents(
  input: IncidentSearchInput,
  database: Database
): Promise<IncidentSearchResult> {
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? DEFAULT_SEARCH_LIMIT), 1),
    MAX_SEARCH_LIMIT
  );
  const sort = SORT_MAP[input.sort ?? "-reportedAt"];
  const from = input.from ? parseIncidentDateTime(input.from, "from") : null;
  const to = input.to ? parseIncidentDateTime(input.to, "to") : null;
  if (from && to && from.getTime() > to.getTime()) {
    throw new Error("`from` must be earlier than or equal to `to`");
  }

  const near = input.near;
  if (near) {
    const radiusKm = near.radiusKm ?? 2;
    const nearBox = boundingBoxAround(near.latitude, near.longitude, radiusKm);
    const bbox = input.bbox ? intersectBoundingBoxes(nearBox, input.bbox) : nearBox;
    const candidates = await getIncidentsV1(
      {
        limit: NEARBY_CANDIDATE_LIMIT,
        sortField: "reportedAt",
        sortDirection: "desc",
        q: input.q ?? null,
        from,
        to,
        stations: input.stationIds ?? null,
        ids: input.ids ?? null,
        types: input.typeCodes ?? null,
        status: input.status ?? null,
        bbox
      },
      database
    );
    const radiusMeters = radiusKm * 1000;
    const nearby = candidates.data
      .map((row) => {
        const summary = mapIncidentSummary(row);
        if (!summary.coordinates) return null;
        const distanceMeters = haversineDistanceMeters(
          near.latitude,
          near.longitude,
          summary.coordinates.latitude,
          summary.coordinates.longitude
        );
        if (distanceMeters > radiusMeters) return null;
        return { ...summary, distanceMeters: Math.round(distanceMeters) };
      })
      .filter((row): row is IncidentSummaryForAgent & { distanceMeters: number } => row !== null)
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
    return {
      count: Math.min(nearby.length, limit),
      hasMore: nearby.length > limit || candidates.meta.hasMore,
      nextCursor: null,
      incidents: nearby.slice(0, limit)
    };
  }

  const cursor = input.cursor ? decodeCursor(input.cursor) : null;
  if (input.cursor && !cursor) throw new Error("Invalid cursor for this sort order");

  const result = await getIncidentsV1(
    {
      limit,
      sortField: sort.sortField,
      sortDirection: sort.sortDirection,
      cursor,
      q: input.q ?? null,
      from,
      to,
      stations: input.stationIds ?? null,
      ids: input.ids ?? null,
      types: input.typeCodes ?? null,
      status: input.status ?? null,
      bbox: input.bbox ?? null
    },
    database
  );

  return {
    count: result.data.length,
    hasMore: result.meta.hasMore,
    nextCursor: result.meta.nextCursor ? encodeCursor(result.meta.nextCursor) : null,
    incidents: result.data.map(mapIncidentSummary)
  };
}

export async function getIncidentDetails(
  id: number,
  database: Database
): Promise<IncidentDetailForAgent | null> {
  const incident = await getIncidentByIdV1(id, database);
  if (!incident) return null;
  return mapIncidentDetail(incident);
}

export async function listStations(
  input: { query?: string },
  database: Database
): Promise<StationForAgent[]> {
  const rows = await database
    .select({
      id: stations.id,
      key: stations.stationKey,
      name: stations.name,
      latitude: stations.latitude,
      longitude: stations.longitude,
      isOperative: stations.isOperative
    })
    .from(stations)
    .orderBy(asc(stations.name));
  const query = input.query?.trim().toLocaleLowerCase("es");
  return rows
    .filter((row) => {
      if (!query) return true;
      return (
        row.name.toLocaleLowerCase("es").includes(query) ||
        row.key.toLocaleLowerCase("es").includes(query)
      );
    })
    .map((row) => ({
      id: row.id,
      key: row.key,
      name: formatStationName(row.name),
      latitude: round6(Number(row.latitude)),
      longitude: round6(Number(row.longitude)),
      isOperative: row.isOperative ?? null
    }));
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

export async function searchIncidentTypes(
  input: { query?: string; parentCode?: string; limit?: number },
  database: Database
): Promise<IncidentTypeSearchResult> {
  const rows = await database
    .select({
      id: incidentTypes.id,
      code: incidentTypes.incidentCode,
      name: incidentTypes.name,
      parentId: incidentTypes.parentId
    })
    .from(incidentTypes)
    .orderBy(asc(incidentTypes.incidentCode));

  const codeById = new Map<number, string>();
  for (const row of rows) codeById.set(row.id, row.code);

  const all: IncidentTypeForAgent[] = rows.map((row) => ({
    code: row.code,
    name: formatTypeLabel(row.name),
    parentCode: row.parentId ? (codeById.get(row.parentId) ?? null) : null,
    level: row.code.split(".").length
  }));

  const query = input.query ? normalizeText(input.query.trim()) : null;
  const parentCode = input.parentCode?.trim() || null;
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 60), 1), 200);

  const filtered = all.filter((type) => {
    if (parentCode && type.code !== parentCode && !type.code.startsWith(`${parentCode}.`)) {
      return false;
    }
    if (query) {
      return (
        normalizeText(type.code).includes(query) ||
        normalizeText(type.name).includes(query) ||
        (type.parentCode ? normalizeText(type.parentCode).includes(query) : false)
      );
    }
    if (!parentCode) return type.level <= 2;
    return true;
  });

  return {
    total: filtered.length,
    count: Math.min(filtered.length, limit),
    types: filtered.slice(0, limit)
  };
}
