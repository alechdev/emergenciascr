/** Shapes of the JSON snapshots in `data/`. */

export type ProvinceSeed = {
  id: number;
  name: string;
  code: string;
};

export type CantonSeed = {
  id: number;
  name: string;
  code: string;
  provinceId: number;
};

export type DistrictSeed = {
  id: number;
  name: string;
  code: string;
  cantonId: number;
};

export type StationSeed = {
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

export type VehicleSeed = {
  id: number;
  internalNumber: string;
  plate: string;
  stationId: number;
  descriptionType: string;
  class: string;
  descriptionOperationalStatus: string;
};

export type VehicleDisponibilitySeed = {
  id: number;
  description: string;
};

export type IncidentTypeSeed = {
  id: number;
  incidentCode: string;
  name: string;
  parent_id: number | null;
};

export type DistrictCentroid = {
  districtId: number;
  lat: number;
  lon: number;
  n: number;
};

export type DistrictWeight = {
  district_id: number;
  n: number;
};

export type StationWeight = {
  station_id: number;
  n: number;
};

export type DistrictStation = {
  district_id: number;
  station_id: number;
  n: number;
};

export type StationSupport = {
  responsible_id: number;
  support_id: number;
  n: number;
};

export type IncidentTemplate = {
  details: string;
  incident_code: string | null;
  specific_code: string | null;
  dispatch_code: string | null;
  specific_dispatch_code: string | null;
  n: number;
};

export type WeightedId = {
  id: number;
  weight: number;
};
