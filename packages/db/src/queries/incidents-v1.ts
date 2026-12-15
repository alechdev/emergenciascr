import { type Database, db } from "@emergenciascr/db/index";
import {
  cantons,
  type ClosedAtSource,
  type CoordinatesSource,
  dispatchedStations,
  dispatchedVehicles,
  districts,
  incidents,
  incidentTypes,
  provinces,
  stations,
  vehicles
} from "@emergenciascr/db/schema";
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { SQL } from "drizzle-orm";

const dispatchTypes = alias(incidentTypes, "dispatch_types");
const specificDispatchTypes = alias(incidentTypes, "specific_dispatch_types");
const actualTypes = alias(incidentTypes, "actual_types");
const specificActualTypes = alias(incidentTypes, "specific_actual_types");

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

export type IncidentV1SortField = "reportedAt" | "updatedAt" | "id";
export type IncidentV1SortDirection = "asc" | "desc";
export type IncidentV1Status = "open" | "closed";

export type IncidentV1Cursor = {
  sortValue: string | number;
  id: number;
};

export type IncidentV1BoundingBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type GetIncidentsV1Params = {
  limit?: number;
  sortField?: IncidentV1SortField;
  sortDirection?: IncidentV1SortDirection;
  cursor?: IncidentV1Cursor | null;
  q?: string | null;
  from?: Date | null;
  to?: Date | null;
  stations?: number[] | null;
  ids?: number[] | null;
  types?: string[] | null;
  status?: IncidentV1Status | null;
  bbox?: IncidentV1BoundingBox | null;
};

export type IncidentV1Type = {
  code: string;
  name: string | null;
};

export type IncidentV1Station = {
  id: number;
  stationKey: string;
  name: string;
  latitude: number;
  longitude: number;
};

export type IncidentV1ListItem = {
  id: number;
  isOpen: boolean;
  EEConsecutive: string;
  address: string;
  incidentTimestamp: Date;
  closedAt: Date | null;
  closedAtSource: ClosedAtSource | null;
  modifiedAt: Date;
  importantDetails: string;
  latitude: number;
  longitude: number;
  coordinatesSource?: CoordinatesSource | null;
  coordinatesClearedUpstream: boolean;
  provinceName: string | null;
  cantonName: string | null;
  districtName: string | null;
  responsibleStation: IncidentV1Station | null;
  dispatchType: IncidentV1Type | null;
  specificDispatchType: IncidentV1Type | null;
  actualType: IncidentV1Type | null;
  specificActualType: IncidentV1Type | null;
  stationsCount: number;
  vehiclesCount: number;
};

export type IncidentV1DispatchedStation = {
  station: { id: number; stationKey: string; name: string };
  serviceTypeId: number | null;
  attentionOnFoot: boolean;
};

export type IncidentV1DispatchedVehicle = {
  id: number;
  vehicleId: number | null;
  stationId: number;
  vehicleInternalNumber: string | null;
  attentionOnFoot: boolean | null;
  dispatchedTime: Date | null;
  arrivalTime: Date | null;
  departureTime: Date | null;
  baseReturnTime: Date | null;
  vehicle: { plate: string; descriptionType: string; internalNumber: string } | null;
  station: { id: number; stationKey: string; name: string } | null;
};

export type IncidentV1Detail = IncidentV1ListItem & {
  controlledAt: Date | null;
  fireUnderControlAt: Date | null;
  lossesStoppedAt: Date | null;
  allClearAt: Date | null;
  dispatchedStations: IncidentV1DispatchedStation[];
  dispatchedVehicles: IncidentV1DispatchedVehicle[];
};

export type GetIncidentsV1Result = {
  data: IncidentV1ListItem[];
  meta: {
    hasMore: boolean;
    nextCursor: IncidentV1Cursor | null;
  };
};

type IncidentV1BaseRow = {
  id: number;
  isOpen: boolean;
  EEConsecutive: string;
  address: string;
  incidentTimestamp: Date;
  closedAt: Date | null;
  closedAtSource: ClosedAtSource | null;
  controlledAt: Date | null;
  fireUnderControlAt: Date | null;
  lossesStoppedAt: Date | null;
  allClearAt: Date | null;
  modifiedAt: Date;
  importantDetails: string;
  latitude: number;
  longitude: number;
  coordinatesSource?: CoordinatesSource | null;
  coordinatesClearedUpstream: boolean;
  provinceName: string | null;
  cantonName: string | null;
  districtName: string | null;
  responsibleStationId: number | null;
  responsibleStationKey: string | null;
  responsibleStationName: string | null;
  responsibleStationLatitude: number | null;
  responsibleStationLongitude: number | null;
  dispatchTypeCode: string | null;
  dispatchTypeName: string | null;
  specificDispatchTypeCode: string | null;
  specificDispatchTypeName: string | null;
  actualTypeCode: string | null;
  actualTypeName: string | null;
  specificActualTypeCode: string | null;
  specificActualTypeName: string | null;
};

type IncidentV1Counts = {
  stationsCount: number;
  vehiclesCount: number;
};

const incidentV1Selection = {
  id: incidents.id,
  isOpen: incidents.isOpen,
  EEConsecutive: incidents.EEConsecutive,
  address: incidents.address,
  incidentTimestamp: incidents.incidentTimestamp,
  closedAt: incidents.closedAt,
  closedAtSource: incidents.closedAtSource,
  controlledAt: incidents.controlledAt,
  fireUnderControlAt: incidents.fireUnderControlAt,
  lossesStoppedAt: incidents.lossesStoppedAt,
  allClearAt: incidents.allClearAt,
  modifiedAt: incidents.modifiedAt,
  importantDetails: incidents.importantDetails,
  latitude: sql<number>`${incidents.latitude}::double precision`.as("incident_latitude"),
  longitude: sql<number>`${incidents.longitude}::double precision`.as("incident_longitude"),
  coordinatesSource: incidents.coordinatesSource,
  coordinatesClearedUpstream: incidents.coordinatesClearedUpstream,
  provinceName: provinces.name,
  cantonName: cantons.name,
  districtName: districts.name,
  responsibleStationId: stations.id,
  responsibleStationKey: stations.stationKey,
  responsibleStationName: stations.name,
  responsibleStationLatitude: sql<number>`${stations.latitude}::double precision`.as(
    "responsible_station_latitude"
  ),
  responsibleStationLongitude: sql<number>`${stations.longitude}::double precision`.as(
    "responsible_station_longitude"
  ),
  dispatchTypeCode: incidents.dispatchIncidentCode,
  dispatchTypeName: dispatchTypes.name,
  specificDispatchTypeCode: incidents.specificDispatchIncidentCode,
  specificDispatchTypeName: specificDispatchTypes.name,
  actualTypeCode: incidents.incidentCode,
  actualTypeName: actualTypes.name,
  specificActualTypeCode: incidents.specificIncidentCode,
  specificActualTypeName: specificActualTypes.name
};

function baseIncidentV1Query(database: Database) {
  return database
    .select(incidentV1Selection)
    .from(incidents)
    .leftJoin(stations, eq(incidents.responsibleStation, stations.id))
    .leftJoin(dispatchTypes, eq(incidents.dispatchIncidentCode, dispatchTypes.incidentCode))
    .leftJoin(
      specificDispatchTypes,
      eq(incidents.specificDispatchIncidentCode, specificDispatchTypes.incidentCode)
    )
    .leftJoin(actualTypes, eq(incidents.incidentCode, actualTypes.incidentCode))
    .leftJoin(
      specificActualTypes,
      eq(incidents.specificIncidentCode, specificActualTypes.incidentCode)
    )
    .leftJoin(districts, eq(incidents.districtId, districts.id))
    .leftJoin(cantons, eq(incidents.cantonId, cantons.id))
    .leftJoin(provinces, eq(incidents.provinceId, provinces.id));
}

function effectiveLatitude() {
  return sql<number>`
    CASE
      WHEN ${incidents.latitude}::double precision = 0
        OR ${incidents.longitude}::double precision = 0
        THEN COALESCE(${stations.latitude}::double precision, 0)
      ELSE ${incidents.latitude}::double precision
    END
  `;
}

function effectiveLongitude() {
  return sql<number>`
    CASE
      WHEN ${incidents.latitude}::double precision = 0
        OR ${incidents.longitude}::double precision = 0
        THEN COALESCE(${stations.longitude}::double precision, 0)
      ELSE ${incidents.longitude}::double precision
    END
  `;
}

function buildIncidentV1Conditions(params: GetIncidentsV1Params, database: Database): SQL[] {
  const { q, from, to, stations: stationIds, ids, types, status, bbox } = params;
  const conditions: SQL[] = [];

  if (ids && ids.length > 0) {
    conditions.push(inArray(incidents.id, ids));
  }

  if (stationIds && stationIds.length > 0) {
    const dispatchedToStation = database
      .select({ incidentId: dispatchedStations.incidentId })
      .from(dispatchedStations)
      .where(inArray(dispatchedStations.stationId, stationIds));

    const stationCondition = or(
      inArray(incidents.responsibleStation, stationIds),
      inArray(incidents.id, dispatchedToStation)
    );
    if (stationCondition) conditions.push(stationCondition);
  }

  if (types && types.length > 0) {
    const typeCondition = or(
      inArray(incidents.incidentCode, types),
      inArray(incidents.specificIncidentCode, types)
    );
    if (typeCondition) conditions.push(typeCondition);
  }

  if (status === "open") {
    conditions.push(eq(incidents.isOpen, true));
  } else if (status === "closed") {
    conditions.push(eq(incidents.isOpen, false));
  }

  if (from) {
    conditions.push(gte(incidents.incidentTimestamp, from));
  }

  if (to) {
    conditions.push(lte(incidents.incidentTimestamp, to));
  }

  if (q) {
    const searchCondition = or(
      ilike(incidents.importantDetails, `%${q}%`),
      ilike(incidents.EEConsecutive, `%${q}%`),
      ilike(incidents.address, `%${q}%`)
    );
    if (searchCondition) conditions.push(searchCondition);
  }

  if (bbox) {
    const latitude = effectiveLatitude();
    const longitude = effectiveLongitude();
    conditions.push(sql`
      ${latitude} >= ${bbox.south}
      AND ${latitude} <= ${bbox.north}
      AND ${longitude} >= ${bbox.west}
      AND ${longitude} <= ${bbox.east}
    `);
  }

  return conditions;
}

function sortColumn(sortField: IncidentV1SortField) {
  switch (sortField) {
    case "updatedAt":
      return incidents.modifiedAt;
    case "id":
      return incidents.id;
    default:
      return incidents.incidentTimestamp;
  }
}

function parseCursorId(cursor: IncidentV1Cursor): number {
  if (!Number.isInteger(cursor.id)) {
    throw new Error(`Invalid cursor id: ${String(cursor.id)}`);
  }
  return cursor.id;
}

function parseCursorDate(cursor: IncidentV1Cursor): Date {
  const value = new Date(cursor.sortValue);
  if (Number.isNaN(value.getTime())) {
    throw new Error(`Invalid cursor sortValue: ${String(cursor.sortValue)}`);
  }
  return value;
}

function dateCursorCondition(
  column: typeof incidents.incidentTimestamp | typeof incidents.modifiedAt,
  sortValue: Date,
  cursorId: number,
  isAscending: boolean
): SQL {
  const condition = isAscending
    ? or(gt(column, sortValue), and(eq(column, sortValue), gt(incidents.id, cursorId)))
    : or(lt(column, sortValue), and(eq(column, sortValue), lt(incidents.id, cursorId)));

  if (!condition) {
    throw new Error("A cursor condition needs at least one comparison");
  }
  return condition;
}

function cursorCondition(
  sortField: IncidentV1SortField,
  sortDirection: IncidentV1SortDirection,
  cursor: IncidentV1Cursor
): SQL {
  const cursorId = parseCursorId(cursor);
  const isAscending = sortDirection === "asc";

  if (sortField === "id") {
    return isAscending ? gt(incidents.id, cursorId) : lt(incidents.id, cursorId);
  }

  return dateCursorCondition(
    sortField === "updatedAt" ? incidents.modifiedAt : incidents.incidentTimestamp,
    parseCursorDate(cursor),
    cursorId,
    isAscending
  );
}

async function getIncidentCounts(
  incidentIds: number[],
  database: Database
): Promise<Map<number, IncidentV1Counts>> {
  if (incidentIds.length === 0) return new Map();

  const stationCounts = database
    .select({
      incidentId: dispatchedStations.incidentId,
      count: sql<number>`count(*)::int`.as("stations_count")
    })
    .from(dispatchedStations)
    .where(inArray(dispatchedStations.incidentId, incidentIds))
    .groupBy(dispatchedStations.incidentId)
    .as("station_counts");

  const vehicleCounts = database
    .select({
      incidentId: dispatchedVehicles.incidentId,
      count: sql<number>`count(*)::int`.as("vehicles_count")
    })
    .from(dispatchedVehicles)
    .where(inArray(dispatchedVehicles.incidentId, incidentIds))
    .groupBy(dispatchedVehicles.incidentId)
    .as("vehicle_counts");

  const rows = await database
    .select({
      incidentId: incidents.id,
      stationsCount: sql<number>`COALESCE(${stationCounts.count}, 0)`.as("stations_count"),
      vehiclesCount: sql<number>`COALESCE(${vehicleCounts.count}, 0)`.as("vehicles_count")
    })
    .from(incidents)
    .leftJoin(stationCounts, eq(incidents.id, stationCounts.incidentId))
    .leftJoin(vehicleCounts, eq(incidents.id, vehicleCounts.incidentId))
    .where(inArray(incidents.id, incidentIds));

  return new Map(
    rows.map((row) => [
      row.incidentId,
      { stationsCount: row.stationsCount, vehiclesCount: row.vehiclesCount }
    ])
  );
}

function toIncidentType(code: string | null, name: string | null): IncidentV1Type | null {
  return code ? { code, name } : null;
}

function toResponsibleStation(row: IncidentV1BaseRow): IncidentV1Station | null {
  if (
    row.responsibleStationId === null ||
    row.responsibleStationKey === null ||
    row.responsibleStationName === null ||
    row.responsibleStationLatitude === null ||
    row.responsibleStationLongitude === null
  ) {
    return null;
  }

  return {
    id: row.responsibleStationId,
    stationKey: row.responsibleStationKey,
    name: row.responsibleStationName,
    latitude: row.responsibleStationLatitude,
    longitude: row.responsibleStationLongitude
  };
}

function toListItem(
  row: IncidentV1BaseRow,
  counts: IncidentV1Counts | undefined
): IncidentV1ListItem {
  return {
    id: row.id,
    isOpen: row.isOpen,
    EEConsecutive: row.EEConsecutive,
    address: row.address,
    incidentTimestamp: row.incidentTimestamp,
    closedAt: row.closedAt,
    closedAtSource: row.closedAtSource,
    modifiedAt: row.modifiedAt,
    importantDetails: row.importantDetails,
    latitude: row.latitude,
    longitude: row.longitude,
    coordinatesSource: row.coordinatesSource,
    coordinatesClearedUpstream: row.coordinatesClearedUpstream,
    provinceName: row.provinceName,
    cantonName: row.cantonName,
    districtName: row.districtName,
    responsibleStation: toResponsibleStation(row),
    dispatchType: toIncidentType(row.dispatchTypeCode, row.dispatchTypeName),
    specificDispatchType: toIncidentType(
      row.specificDispatchTypeCode,
      row.specificDispatchTypeName
    ),
    actualType: toIncidentType(row.actualTypeCode, row.actualTypeName),
    specificActualType: toIncidentType(row.specificActualTypeCode, row.specificActualTypeName),
    stationsCount: counts?.stationsCount ?? 0,
    vehiclesCount: counts?.vehiclesCount ?? 0
  };
}

function toNextCursor(row: IncidentV1BaseRow, sortField: IncidentV1SortField): IncidentV1Cursor {
  if (sortField === "id") {
    return { sortValue: row.id, id: row.id };
  }

  const sortValue = sortField === "updatedAt" ? row.modifiedAt : row.incidentTimestamp;
  return { sortValue: sortValue.toISOString(), id: row.id };
}

export async function getIncidentsV1(
  params: GetIncidentsV1Params = {},
  database: Database = db
): Promise<GetIncidentsV1Result> {
  const sortField = params.sortField ?? "reportedAt";
  const sortDirection = params.sortDirection ?? "desc";
  const limit = Math.min(Math.max(Math.trunc(params.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const conditions = buildIncidentV1Conditions(params, database);

  if (params.cursor) {
    conditions.push(cursorCondition(sortField, sortDirection, params.cursor));
  }

  const order = sortDirection === "asc" ? asc : desc;
  const column = sortColumn(sortField);

  const rows = await baseIncidentV1Query(database)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(order(column), order(incidents.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const counts = await getIncidentCounts(
    pageRows.map((row) => row.id),
    database
  );

  const lastRow = pageRows.at(-1);

  return {
    data: pageRows.map((row) => toListItem(row, counts.get(row.id))),
    meta: {
      hasMore,
      nextCursor: hasMore && lastRow ? toNextCursor(lastRow, sortField) : null
    }
  };
}

export async function getIncidentByIdV1(
  id: number,
  database: Database = db
): Promise<IncidentV1Detail | null> {
  const [row, counts, dispatchedStationRows, dispatchedVehicleRows] = await Promise.all([
    baseIncidentV1Query(database)
      .where(eq(incidents.id, id))
      .limit(1)
      .then((rows) => rows[0]),
    getIncidentCounts([id], database).then((map) => map.get(id)),
    database
      .select({
        serviceTypeId: dispatchedStations.serviceTypeId,
        attentionOnFoot: dispatchedStations.attentionOnFoot,
        stationId: stations.id,
        stationKey: stations.stationKey,
        stationName: stations.name
      })
      .from(dispatchedStations)
      .innerJoin(stations, eq(dispatchedStations.stationId, stations.id))
      .where(eq(dispatchedStations.incidentId, id))
      .orderBy(asc(dispatchedStations.id)),
    database
      .select({
        id: dispatchedVehicles.id,
        vehicleId: dispatchedVehicles.vehicleId,
        stationId: dispatchedVehicles.stationId,
        vehicleInternalNumber: dispatchedVehicles.vehicleInternalNumber,
        attentionOnFoot: dispatchedVehicles.attentionOnFoot,
        dispatchedTime: dispatchedVehicles.dispatchedTime,
        arrivalTime: dispatchedVehicles.arrivalTime,
        departureTime: dispatchedVehicles.departureTime,
        baseReturnTime: dispatchedVehicles.baseReturnTime,
        vehiclePlate: vehicles.plate,
        vehicleDescriptionType: vehicles.descriptionType,
        vehicleNumber: vehicles.internalNumber,
        stationKey: stations.stationKey,
        stationName: stations.name
      })
      .from(dispatchedVehicles)
      .leftJoin(vehicles, eq(dispatchedVehicles.vehicleId, vehicles.id))
      .innerJoin(stations, eq(dispatchedVehicles.stationId, stations.id))
      .where(eq(dispatchedVehicles.incidentId, id))
      .orderBy(asc(dispatchedVehicles.id))
  ]);

  if (!row) return null;

  return {
    ...toListItem(row, counts),
    controlledAt: row.controlledAt,
    fireUnderControlAt: row.fireUnderControlAt,
    lossesStoppedAt: row.lossesStoppedAt,
    allClearAt: row.allClearAt,
    dispatchedStations: dispatchedStationRows.map((dispatchedStation) => ({
      station: {
        id: dispatchedStation.stationId,
        stationKey: dispatchedStation.stationKey,
        name: dispatchedStation.stationName
      },
      serviceTypeId: dispatchedStation.serviceTypeId,
      attentionOnFoot: dispatchedStation.attentionOnFoot
    })),
    dispatchedVehicles: dispatchedVehicleRows.map((dispatchedVehicle) => ({
      id: dispatchedVehicle.id,
      vehicleId: dispatchedVehicle.vehicleId,
      stationId: dispatchedVehicle.stationId,
      vehicleInternalNumber: dispatchedVehicle.vehicleInternalNumber,
      attentionOnFoot: dispatchedVehicle.attentionOnFoot,
      dispatchedTime: dispatchedVehicle.dispatchedTime,
      arrivalTime: dispatchedVehicle.arrivalTime,
      departureTime: dispatchedVehicle.departureTime,
      baseReturnTime: dispatchedVehicle.baseReturnTime,
      vehicle:
        dispatchedVehicle.vehiclePlate === null ||
        dispatchedVehicle.vehicleDescriptionType === null ||
        dispatchedVehicle.vehicleNumber === null
          ? null
          : {
              plate: dispatchedVehicle.vehiclePlate,
              descriptionType: dispatchedVehicle.vehicleDescriptionType,
              internalNumber: dispatchedVehicle.vehicleNumber
            },
      station: {
        id: dispatchedVehicle.stationId,
        stationKey: dispatchedVehicle.stationKey,
        name: dispatchedVehicle.stationName
      }
    }))
  };
}
