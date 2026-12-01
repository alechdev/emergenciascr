import { readFileSync } from "node:fs";

import type {
  CantonSeed,
  DistrictCentroid,
  DistrictSeed,
  DistrictStation,
  DistrictWeight,
  IncidentTemplate,
  IncidentTypeSeed,
  ProvinceSeed,
  StationSeed,
  StationSupport,
  StationWeight,
  VehicleDisponibilitySeed,
  VehicleSeed,
  WeightedId
} from "./types";

export type ReferenceData = {
  provinces: ProvinceSeed[];
  cantons: CantonSeed[];
  districts: DistrictSeed[];
  stations: StationSeed[];
  vehicles: VehicleSeed[];
  vehicleDisponibility: VehicleDisponibilitySeed[];
  incidentTypes: IncidentTypeSeed[];
  centroids: Map<number, DistrictCentroid>;
  districtWeights: WeightedId[];
  stationWeights: WeightedId[];
  districtStations: Map<number, WeightedId[]>;
  stationSupport: Map<number, WeightedId[]>;
  templates: IncidentTemplate[];
  provincesById: Map<number, ProvinceSeed>;
  cantonsById: Map<number, CantonSeed>;
  districtsById: Map<number, DistrictSeed>;
  stationsById: Map<number, StationSeed>;
  operativeStationIds: Set<number>;
  vehiclesByStation: Map<number, VehicleSeed[]>;
  nearestStations: (latitude: number, longitude: number, excludeId?: number) => StationSeed[];
};

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./data/${name}`, import.meta.url), "utf8")) as T;
}

export function loadReference(): ReferenceData {
  const provinces = readJson<ProvinceSeed[]>("provinces.json");
  const cantons = readJson<CantonSeed[]>("cantons.json");
  const districts = readJson<DistrictSeed[]>("districts.json");
  const stations: StationSeed[] = readJson<
    Array<
      Omit<StationSeed, "latitude" | "longitude"> & {
        latitude: string | number;
        longitude: string | number;
      }
    >
  >("stations.json").map((row) => ({
    ...row,
    latitude: String(row.latitude),
    longitude: String(row.longitude)
  }));
  const vehicles = readJson<VehicleSeed[]>("vehicles.json");
  const vehicleDisponibility = readJson<VehicleDisponibilitySeed[]>("vehicle-disponibility.json");
  const incidentTypes = readJson<IncidentTypeSeed[]>("incident-types.json");
  const centroids = new Map(
    readJson<DistrictCentroid[]>("district-centroids.json").map((row) => [row.districtId, row])
  );
  const districtWeights = readJson<DistrictWeight[]>("district-weights.json").map((row) => ({
    id: row.district_id,
    weight: row.n
  }));
  const stationWeights = readJson<StationWeight[]>("station-weights.json").map((row) => ({
    id: row.station_id,
    weight: row.n
  }));
  const districtStationsRaw = readJson<DistrictStation[]>("district-stations.json");
  const stationSupportRaw = readJson<StationSupport[]>("station-support.json");
  const allTemplates = readJson<IncidentTemplate[]>("incident-templates.json");

  const provincesById = new Map(provinces.map((row) => [row.id, row]));
  const cantonsById = new Map(cantons.map((row) => [row.id, row]));
  const districtsById = new Map(districts.map((row) => [row.id, row]));
  const stationsById = new Map(stations.map((row) => [row.id, row]));
  const operativeStationIds = new Set(
    stations.filter((row) => row.isOperative === true).map((row) => row.id)
  );
  const typeCodes = new Set(incidentTypes.map((row) => row.incidentCode));

  const templates = allTemplates.filter((template) => {
    const codes = [
      template.incident_code,
      template.specific_code,
      template.dispatch_code,
      template.specific_dispatch_code
    ];
    return codes.every((code) => code === null || typeCodes.has(code));
  });

  const vehiclesByStation = new Map<number, VehicleSeed[]>();
  for (const vehicle of vehicles) {
    const list = vehiclesByStation.get(vehicle.stationId) ?? [];
    list.push(vehicle);
    vehiclesByStation.set(vehicle.stationId, list);
  }

  const districtStations = new Map<number, WeightedId[]>();
  for (const row of districtStationsRaw) {
    if (!districtsById.has(row.district_id) || !stationsById.has(row.station_id)) continue;
    const list = districtStations.get(row.district_id) ?? [];
    list.push({ id: row.station_id, weight: row.n });
    districtStations.set(row.district_id, list);
  }

  const stationSupport = new Map<number, WeightedId[]>();
  for (const row of stationSupportRaw) {
    if (!stationsById.has(row.responsible_id) || !stationsById.has(row.support_id)) continue;
    const list = stationSupport.get(row.responsible_id) ?? [];
    list.push({ id: row.support_id, weight: row.n });
    stationSupport.set(row.responsible_id, list);
  }

  const stationCoordinates = stations.flatMap((station) => {
    const latitude = Number(station.latitude);
    const longitude = Number(station.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    if (latitude === 0 || longitude === 0) return [];
    return [{ station, latitude, longitude }];
  });

  function nearestStations(latitude: number, longitude: number, excludeId?: number): StationSeed[] {
    return [...stationCoordinates]
      .filter((row) => row.station.id !== excludeId)
      .sort((a, b) => {
        const distanceA = (a.latitude - latitude) ** 2 + (a.longitude - longitude) ** 2;
        const distanceB = (b.latitude - latitude) ** 2 + (b.longitude - longitude) ** 2;
        return distanceA - distanceB;
      })
      .map((row) => row.station);
  }

  return {
    provinces,
    cantons,
    districts,
    stations,
    vehicles,
    vehicleDisponibility,
    incidentTypes,
    centroids,
    districtWeights,
    stationWeights,
    districtStations,
    stationSupport,
    templates,
    provincesById,
    cantonsById,
    districtsById,
    stationsById,
    operativeStationIds,
    vehiclesByStation,
    nearestStations
  };
}
