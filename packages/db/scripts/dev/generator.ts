import { getCostaRicaYear } from "@emergenciascr/lib/costa-rica-time";

import {
  chance,
  clamp,
  logNormal,
  mulberry32,
  pickManyWeighted,
  pickWeighted,
  randomBetween,
  seedFrom,
  type Rng
} from "./random";

import type {
  dispatchedStations,
  dispatchedVehicles,
  incidents,
  incidentSyncState
} from "../../src/schema";
import type { ReferenceData } from "./reference";
import type {
  CantonSeed,
  DistrictSeed,
  IncidentTemplate,
  ProvinceSeed,
  StationSeed
} from "./types";

export type IncidentInsert = typeof incidents.$inferInsert;
export type DispatchedStationInsert = typeof dispatchedStations.$inferInsert;
export type DispatchedVehicleInsert = typeof dispatchedVehicles.$inferInsert;
export type IncidentSyncStateInsert = typeof incidentSyncState.$inferInsert;

export const FAKE_INCIDENT_ID_BASE = 2_000_000_000;
export const FAKE_DISPATCHED_VEHICLE_ID_BASE = 1_500_000_000;
export const FAKE_DISPATCHED_STATION_ID_BASE = 1_300_000_000;
export const FAKE_ID_LIMIT = 1_000_000;
export const SEED_LOCK_KEY = 2_026_111_701;

export function assertWithinFakeRange(id: number, base: number, label: string): number {
  if (id < base || id >= base + FAKE_ID_LIMIT) {
    throw new Error(
      `Fake ${label} id ${id} exceeded reserved range [${base}, ${base + FAKE_ID_LIMIT}).`
    );
  }
  return id;
}

/** Share of incidents by Costa Rica hour, from the real local database. */
const HOURLY_WEIGHTS = [
  1.72, 1.3, 1.02, 0.95, 1.05, 1.38, 2.17, 3.3, 4.67, 5.88, 6.79, 6.9, 6.28, 6.49, 6.04, 5.71, 5.54,
  5.67, 6.57, 5.68, 5.06, 4.17, 3.21, 2.46
];

/** Dry season is busier; values are relative to a 150-incident day. */
const MONTH_FACTORS = [1.2, 1.45, 1.7, 1.35, 0.98, 1.0, 0.94, 0.93, 0.83, 0.95, 1.05, 1.15];

const WEEKDAY_FACTORS = [0.96, 1.07, 1.01, 1.0, 0.98, 0.99, 1.0];

const ADDRESS_SUFFIXES = [
  "DE LA IGLESIA CATOLICA 200 METROS NORTE",
  "DE LA ESCUELA 150 METROS ESTE",
  "FRENTE A LA MUNICIPALIDAD",
  "DE LA CLINICA 300 METROS OESTE",
  "DEL SUPERMERCADO 100 METROS SUR",
  "CARRETERA PRINCIPAL FRENTE AL PARQUE",
  "DE LA PLAZA DE FUTBOL 250 METROS NORESTE",
  "CONTIGUO AL COLEGIO",
  "DE LA AGENCIA DEL ICE 200 METROS NORTE",
  "CALLE SIN NOMBRE FRENTE A LA CASA ESQUINERA",
  "DEL PUENTE 400 METROS OESTE",
  "DE LA ESTACION DE SERVICIO 150 METROS SUR",
  "BARRIO EL CARMEN CALLE PRINCIPAL",
  "DE LA FARMACIA 100 METROS NORTE",
  "FRENTE AL CENTRO EDUCATIVO",
  "DE LA IGLESIA 300 METROS SUR",
  "DEL CENTRO COMERCIAL 200 METROS ESTE",
  "DE LA CANCHA 150 METROS OESTE",
  "CALLE LOS ALMENDROS CASA 12",
  "DE LA ENTRADA DEL BARRIO 500 METROS NORTE"
];

export type IncidentProfile = {
  district: DistrictSeed;
  canton: CantonSeed;
  province: ProvinceSeed;
  station: StationSeed;
  template: IncidentTemplate;
  latitude: string;
  longitude: string;
  address: string;
};

export type DispatchStation = {
  stationId: number;
  serviceTypeId: number;
};

export type DispatchVehicle = {
  stationId: number;
  vehicleId: number | null;
  vehicleInternalNumber: string | null;
};

export type DispatchPlan = {
  stations: DispatchStation[];
  vehicles: DispatchVehicle[];
};

export type BuiltIncident = {
  incident: IncidentInsert;
  stations: DispatchedStationInsert[];
  vehicles: DispatchedVehicleInsert[];
};

export type BuiltOpenIncident = BuiltIncident & {
  syncState: IncidentSyncStateInsert;
};

function chooseResponsibleStation(
  rng: Rng,
  districtId: number,
  reference: ReferenceData
): StationSeed {
  const districtCandidates = (reference.districtStations.get(districtId) ?? []).filter(
    (row) => reference.operativeStationIds.has(row.id) && reference.stationsById.has(row.id)
  );
  const picked = pickWeighted(rng, districtCandidates, (row) => row.weight);
  if (picked) return reference.stationsById.get(picked.id) as StationSeed;

  const centroid = reference.centroids.get(districtId);
  if (centroid) {
    const nearest = reference.nearestStations(centroid.lat, centroid.lon);
    const operative = nearest.find((station) => reference.operativeStationIds.has(station.id));
    if (operative) return operative;
    if (nearest[0]) return nearest[0];
  }

  const globalCandidates = reference.stationWeights.filter(
    (row) => reference.operativeStationIds.has(row.id) && reference.stationsById.has(row.id)
  );
  const globalPick = pickWeighted(rng, globalCandidates, (row) => row.weight);
  if (globalPick) return reference.stationsById.get(globalPick.id) as StationSeed;

  const fallback =
    reference.stations.find((station) => reference.operativeStationIds.has(station.id)) ??
    reference.stations[0];
  if (!fallback) throw new Error("The reference data has no stations");
  return fallback;
}

export function chooseProfile(rng: Rng, reference: ReferenceData): IncidentProfile {
  const districtPick = pickWeighted(rng, reference.districtWeights, (row) => row.weight);
  const district =
    (districtPick ? reference.districtsById.get(districtPick.id) : undefined) ??
    reference.districts[0];
  if (!district) throw new Error("The reference data has no districts");

  const template = pickWeighted(rng, reference.templates, (row) => row.n);
  if (!template) throw new Error("The reference data has no incident templates");

  const station = chooseResponsibleStation(rng, district.id, reference);
  const canton = reference.cantonsById.get(district.cantonId);
  const province = canton ? reference.provincesById.get(canton.provinceId) : undefined;
  if (!canton || !province) {
    throw new Error(`District ${district.id} has no canton or province`);
  }

  const centroid = reference.centroids.get(district.id);
  const baseLatitude = centroid?.lat ?? Number(station.latitude);
  const baseLongitude = centroid?.lon ?? Number(station.longitude);
  const missingCoordinates = chance(rng, 0.05);
  const jitter = 0.012;

  return {
    district,
    canton,
    province,
    station,
    template,
    latitude: missingCoordinates
      ? "0"
      : (baseLatitude + randomBetween(rng, -jitter, jitter)).toFixed(12),
    longitude: missingCoordinates
      ? "0"
      : (baseLongitude + randomBetween(rng, -jitter, jitter)).toFixed(12),
    address: `${province.name} ${canton.name} ${district.name} ${
      ADDRESS_SUFFIXES[Math.floor(rng() * ADDRESS_SUFFIXES.length)] ?? ADDRESS_SUFFIXES[0]
    }`.toUpperCase()
  };
}

function vehicleStatusWeight(vehicle: { descriptionOperationalStatus: string }): number {
  if (vehicle.descriptionOperationalStatus === "DISPONIBLE") return 5;
  if (vehicle.descriptionOperationalStatus === "EN INCIDENTE") return 3;
  return 1;
}

export function chooseDispatchPlan(
  incidentId: number,
  responsibleStationId: number,
  reference: ReferenceData
): DispatchPlan {
  const rng = mulberry32(seedFrom([incidentId, 0x5eed]));
  const stations: DispatchStation[] = [{ stationId: responsibleStationId, serviceTypeId: 1 }];

  const supportCandidates = (reference.stationSupport.get(responsibleStationId) ?? []).filter(
    (row) =>
      row.id !== responsibleStationId &&
      reference.stationsById.has(row.id) &&
      reference.operativeStationIds.has(row.id)
  );
  if (supportCandidates.length > 0 && chance(rng, 0.06)) {
    const support = pickWeighted(rng, supportCandidates, (row) => row.weight);
    if (support) stations.push({ stationId: support.id, serviceTypeId: 0 });
    if (stations.length < 3 && chance(rng, 0.12)) {
      const remaining = supportCandidates.filter(
        (row) => !stations.some((station) => station.stationId === row.id)
      );
      const second = pickWeighted(rng, remaining, (row) => row.weight);
      if (second) stations.push({ stationId: second.id, serviceTypeId: 0 });
    }
  }

  const totalVehicles = Math.max(
    stations.length,
    pickWeighted(rng, [1, 2, 3, 4, 5, 6], (value) => {
      const weights = [68, 9, 3, 1.5, 0.7, 0.3];
      return weights[value - 1] ?? 0;
    }) ?? 1
  );

  const assignments = stations.map((station) => ({ stationId: station.stationId, count: 1 }));
  for (let index = stations.length; index < totalVehicles; index++) {
    const target = pickWeighted(rng, assignments, () => 1);
    if (target) target.count++;
  }

  const vehicles: DispatchVehicle[] = [];
  const usedVehicleIds = new Set<number>();
  for (const assignment of assignments) {
    const pool = (reference.vehiclesByStation.get(assignment.stationId) ?? []).filter(
      (vehicle) => !usedVehicleIds.has(vehicle.id)
    );
    const picked = pickManyWeighted(rng, pool, assignment.count, vehicleStatusWeight);
    for (const vehicle of picked) {
      usedVehicleIds.add(vehicle.id);
      vehicles.push({
        stationId: assignment.stationId,
        vehicleId: vehicle.id,
        vehicleInternalNumber: null
      });
    }
    for (let index = picked.length; index < assignment.count; index++) {
      vehicles.push({
        stationId: assignment.stationId,
        vehicleId: null,
        vehicleInternalNumber: `M-${100 + Math.floor(rng() * 900)}`
      });
    }
  }

  return { stations, vehicles };
}

export function incidentDispatchDelay(incidentId: number): number {
  const rng = mulberry32(seedFrom([incidentId, 11]));
  return clamp(logNormal(rng, 1.3, 0.9), 0.2, 20);
}

export function vehicleDelays(
  incidentId: number,
  vehicleId: number
): {
  responseMinutes: number;
  onSceneMinutes: number;
  returnMinutes: number;
} {
  const rng = mulberry32(seedFrom([incidentId, vehicleId, 23]));
  return {
    responseMinutes: clamp(logNormal(rng, 13.8, 0.75), 1, 120),
    onSceneMinutes: clamp(logNormal(rng, 17.1, 1.0), 3, 360),
    returnMinutes: clamp(logNormal(rng, 13.3, 0.9), 1, 180)
  };
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function buildActiveSyncState(
  incidentId: number,
  firstSeenAt: Date,
  now: Date
): IncidentSyncStateInsert {
  return {
    incidentId,
    phase: "active",
    nextPollAt: new Date(now.getTime() + 30_000),
    lastPolledAt: now,
    upstreamClosedAt: null,
    consecutiveFailures: 0,
    notFoundCount: 0,
    emptyUnitsCount: 0,
    lastError: null,
    firstSeenAt
  };
}

function buildIncidentBase(
  id: number,
  consecutive: number,
  timestamp: Date,
  profile: IncidentProfile,
  isOpen: boolean,
  modifiedAt: Date
): IncidentInsert {
  return {
    id,
    EEConsecutive: `${60_000 + consecutive}-${getCostaRicaYear(timestamp)}`,
    incidentCode: profile.template.incident_code,
    specificIncidentCode: profile.template.specific_code,
    dispatchIncidentCode: profile.template.dispatch_code,
    specificDispatchIncidentCode: profile.template.specific_dispatch_code,
    address: profile.address,
    responsibleStation: profile.station.id,
    incidentTimestamp: timestamp,
    importantDetails: profile.template.details,
    latitude: profile.latitude,
    longitude: profile.longitude,
    coordinatesClearedUpstream: false,
    provinceId: profile.province.id,
    cantonId: profile.canton.id,
    districtId: profile.district.id,
    isOpen,
    closedAt: null,
    closedAtSource: null,
    controlledAt: null,
    fireUnderControlAt: null,
    lossesStoppedAt: null,
    allClearAt: null,
    modifiedAt
  };
}

export function dailyIncidentCount(rng: Rng, day: Date): number {
  const { month, weekday } = costaRicaDayParts(day);
  const monthFactor = MONTH_FACTORS[month - 1] ?? 1;
  const weekdayFactor = WEEKDAY_FACTORS[weekday] ?? 1;
  const jitter = randomBetween(rng, 0.8, 1.2);
  return Math.max(0, Math.round(150 * monthFactor * weekdayFactor * jitter));
}

function costaRicaDayParts(day: Date): { month: number; weekday: number } {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Costa_Rica",
    month: "numeric",
    weekday: "short"
  }).formatToParts(day);
  const month = Number(formatted.find((part) => part.type === "month")?.value ?? 1);
  const weekdayName = formatted.find((part) => part.type === "weekday")?.value ?? "Sun";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekdayName);
  return { month, weekday: weekday < 0 ? 0 : weekday };
}

export function incidentTimestampForDay(rng: Rng, dayStart: Date): Date {
  const hour = pickWeighted(
    rng,
    HOURLY_WEIGHTS.map((weight, index) => ({ index, weight })),
    (row) => row.weight
  );
  const selectedHour = hour?.index ?? 12;
  return new Date(
    dayStart.getTime() +
      selectedHour * 60 * 60_000 +
      Math.floor(rng() * 60) * 60_000 +
      Math.floor(rng() * 60) * 1_000
  );
}

export function buildClosedIncident(params: {
  id: number;
  consecutive: number;
  timestamp: Date;
  reference: ReferenceData;
  rng: Rng;
  allocateStationId: () => number;
  allocateVehicleId: () => number;
}): BuiltIncident {
  const { id, consecutive, timestamp, reference, rng } = params;
  const profile = chooseProfile(rng, reference);
  const plan = chooseDispatchPlan(id, profile.station.id, reference);
  const dispatchDelay = incidentDispatchDelay(id);

  const stations: DispatchedStationInsert[] = [];
  const vehicles: DispatchedVehicleInsert[] = [];
  let firstArrival: Date | null = null;
  let lastBaseReturn = timestamp;

  for (const station of plan.stations) {
    const stationDispatchDelay =
      dispatchDelay + (station.serviceTypeId === 0 ? randomBetween(rng, 3, 10) : 0);
    const dispatchedTime = addMinutes(timestamp, stationDispatchDelay);
    const stationVehicles = plan.vehicles.filter(
      (vehicle) => vehicle.stationId === station.stationId
    );
    if (stationVehicles.length === 0) continue;

    stations.push({
      id: params.allocateStationId(),
      incidentId: id,
      stationId: station.stationId,
      serviceTypeId: station.serviceTypeId,
      attentionOnFoot: false
    });

    for (const vehicle of stationVehicles) {
      const vehicleId = params.allocateVehicleId();
      const delays = vehicleDelays(id, vehicleId);
      const arrivalTime = addMinutes(dispatchedTime, delays.responseMinutes);
      const departureTime = addMinutes(arrivalTime, delays.onSceneMinutes);
      const baseReturnTime = addMinutes(departureTime, delays.returnMinutes);
      if (!firstArrival || arrivalTime < firstArrival) firstArrival = arrivalTime;
      if (baseReturnTime > lastBaseReturn) lastBaseReturn = baseReturnTime;

      vehicles.push({
        id: vehicleId,
        incidentId: id,
        stationId: station.stationId,
        vehicleId: vehicle.vehicleId,
        vehicleInternalNumber: vehicle.vehicleInternalNumber,
        dispatchedTime,
        arrivalTime,
        departureTime,
        baseReturnTime,
        attentionOnFoot: false
      });
    }
  }

  const code = profile.template.incident_code;
  const isFire = code?.startsWith("1") ?? false;
  const isHazmat = code?.startsWith("5") ?? false;
  const controlledAt = firstArrival ? addMinutes(firstArrival, randomBetween(rng, 2, 10)) : null;
  const fireUnderControlAt =
    isFire && controlledAt ? addMinutes(controlledAt, randomBetween(rng, 5, 20)) : null;
  const lossesStoppedAt =
    isFire && fireUnderControlAt ? addMinutes(fireUnderControlAt, randomBetween(rng, 5, 15)) : null;
  const allClearAt =
    isFire || isHazmat
      ? addMinutes(
          new Date(
            Math.max(lastBaseReturn.getTime(), controlledAt?.getTime() ?? lastBaseReturn.getTime())
          ),
          randomBetween(rng, 2, 10)
        )
      : null;
  const closedAt = addMinutes(
    new Date(
      Math.max(lastBaseReturn.getTime(), allClearAt?.getTime() ?? 0, controlledAt?.getTime() ?? 0)
    ),
    randomBetween(rng, 1, 10)
  );

  const incident = buildIncidentBase(id, consecutive, timestamp, profile, false, closedAt);
  incident.closedAt = closedAt;
  incident.closedAtSource = chance(rng, 0.1) ? "estimated" : "observed";
  incident.controlledAt = controlledAt;
  incident.fireUnderControlAt = fireUnderControlAt;
  incident.lossesStoppedAt = lossesStoppedAt;
  incident.allClearAt = allClearAt;

  return { incident, stations, vehicles };
}

export function buildOpenIncident(params: {
  id: number;
  consecutive: number;
  timestamp: Date;
  now: Date;
  reference: ReferenceData;
  rng: Rng;
  allocateStationId: () => number;
  allocateVehicleId: () => number;
}): BuiltOpenIncident | null {
  const { id, consecutive, timestamp, now, reference, rng } = params;
  const profile = chooseProfile(rng, reference);
  const plan = chooseDispatchPlan(id, profile.station.id, reference);
  const dispatchDelay = incidentDispatchDelay(id);

  const stations: DispatchedStationInsert[] = [];
  const vehicles: DispatchedVehicleInsert[] = [];
  let firstArrival: Date | null = null;

  for (const station of plan.stations) {
    const stationDispatchDelay =
      dispatchDelay + (station.serviceTypeId === 0 ? randomBetween(rng, 3, 10) : 0);
    const dispatchedTime = addMinutes(timestamp, stationDispatchDelay);
    if (dispatchedTime > now) continue;

    const stationVehicles = plan.vehicles.filter(
      (vehicle) => vehicle.stationId === station.stationId
    );
    if (stationVehicles.length === 0) continue;

    stations.push({
      id: params.allocateStationId(),
      incidentId: id,
      stationId: station.stationId,
      serviceTypeId: station.serviceTypeId,
      attentionOnFoot: false
    });

    for (const vehicle of stationVehicles) {
      const vehicleId = params.allocateVehicleId();
      const delays = vehicleDelays(id, vehicleId);
      const arrivalTime = addMinutes(dispatchedTime, delays.responseMinutes);
      const departureTime = addMinutes(arrivalTime, delays.onSceneMinutes);
      const baseReturnTime = addMinutes(departureTime, delays.returnMinutes);
      if (arrivalTime <= now && (!firstArrival || arrivalTime < firstArrival)) {
        firstArrival = arrivalTime;
      }

      vehicles.push({
        id: vehicleId,
        incidentId: id,
        stationId: station.stationId,
        vehicleId: vehicle.vehicleId,
        vehicleInternalNumber: vehicle.vehicleInternalNumber,
        dispatchedTime,
        arrivalTime: arrivalTime <= now ? arrivalTime : null,
        departureTime: departureTime <= now ? departureTime : null,
        baseReturnTime: baseReturnTime <= now ? baseReturnTime : null,
        attentionOnFoot: false
      });
    }
  }

  if (stations.length === 0) return null;

  const code = profile.template.incident_code;
  const isFire = code?.startsWith("1") ?? false;
  const controlledAt = firstArrival ? addMinutes(firstArrival, randomBetween(rng, 2, 8)) : null;
  const validControlledAt = controlledAt && controlledAt <= now ? controlledAt : null;
  const fireUnderControlCandidate =
    isFire && validControlledAt ? addMinutes(validControlledAt, randomBetween(rng, 5, 15)) : null;
  const fireUnderControlAt =
    fireUnderControlCandidate && fireUnderControlCandidate <= now
      ? fireUnderControlCandidate
      : null;

  const incident = buildIncidentBase(id, consecutive, timestamp, profile, true, now);
  incident.controlledAt = validControlledAt;
  incident.fireUnderControlAt = fireUnderControlAt;

  return {
    incident,
    stations,
    vehicles,
    syncState: buildActiveSyncState(id, timestamp, now)
  };
}

export function buildLiveIncident(params: {
  id: number;
  consecutive: number;
  now: Date;
  reference: ReferenceData;
  rng: Rng;
  allocateStationId: () => number;
  allocateVehicleId: () => number;
}): BuiltOpenIncident {
  const { id, consecutive, now, reference, rng } = params;
  const profile = chooseProfile(rng, reference);
  const plan = chooseDispatchPlan(id, profile.station.id, reference);
  const timestamp = new Date(now.getTime() - Math.floor(rng() * 120_000));

  const incident = buildIncidentBase(id, consecutive, timestamp, profile, true, now);
  const stations: DispatchedStationInsert[] = [];
  const vehicles: DispatchedVehicleInsert[] = [];

  for (const station of plan.stations) {
    const stationVehicles = plan.vehicles.filter(
      (vehicle) => vehicle.stationId === station.stationId
    );
    if (stationVehicles.length === 0) continue;

    stations.push({
      id: params.allocateStationId(),
      incidentId: id,
      stationId: station.stationId,
      serviceTypeId: station.serviceTypeId,
      attentionOnFoot: false
    });

    for (const vehicle of stationVehicles) {
      vehicles.push({
        id: params.allocateVehicleId(),
        incidentId: id,
        stationId: station.stationId,
        vehicleId: vehicle.vehicleId,
        vehicleInternalNumber: vehicle.vehicleInternalNumber,
        dispatchedTime: now,
        arrivalTime: null,
        departureTime: null,
        baseReturnTime: null,
        attentionOnFoot: false
      });
    }
  }

  return {
    incident,
    stations,
    vehicles,
    syncState: buildActiveSyncState(id, timestamp, now)
  };
}
