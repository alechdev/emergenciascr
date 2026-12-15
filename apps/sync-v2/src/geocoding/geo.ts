import { createHash } from "node:crypto";

import type { GeocodingAgentOutput, GeocodingInput } from "./types";

const EARTH_RADIUS_METERS = 6_371_000;
const METERS_PER_DEGREE_LATITUDE = 111_320;

export const COSTA_RICA_BOUNDS = {
  minLat: 8.03,
  maxLat: 11.22,
  minLon: -85.95,
  maxLon: -82.55
} as const;

export const DEFAULT_MAX_STATION_DISTANCE_METERS = 50_000;

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function applyOffset(
  lat: number,
  lon: number,
  northMeters: number,
  eastMeters: number
): { latitude: number; longitude: number } {
  const metersPerDegreeLon = Math.max(
    Math.abs(METERS_PER_DEGREE_LATITUDE * Math.cos((lat * Math.PI) / 180)),
    1e-6
  );
  const nextLat = lat + northMeters / METERS_PER_DEGREE_LATITUDE;
  const nextLon = lon + eastMeters / metersPerDegreeLon;
  return {
    latitude: Math.round(nextLat * 1e6) / 1e6,
    longitude: Math.round(nextLon * 1e6) / 1e6
  };
}

export function isWithinCostaRicaBounds(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return (
    lat >= COSTA_RICA_BOUNDS.minLat &&
    lat <= COSTA_RICA_BOUNDS.maxLat &&
    lon >= COSTA_RICA_BOUNDS.minLon &&
    lon <= COSTA_RICA_BOUNDS.maxLon
  );
}

export type ValidationResult =
  | { valid: true; distanceFromStationMeters: number }
  | { valid: false; reason: string; distanceFromStationMeters?: number };

export function validateResolvedCoordinates(
  output: Pick<GeocodingAgentOutput, "latitude" | "longitude">,
  stationLatitude: number,
  stationLongitude: number,
  maxStationDistanceMeters: number = DEFAULT_MAX_STATION_DISTANCE_METERS
): ValidationResult {
  if (!Number.isFinite(output.latitude) || !Number.isFinite(output.longitude)) {
    return { valid: false, reason: "non_finite_coordinates" };
  }
  if (!isWithinCostaRicaBounds(output.latitude, output.longitude)) {
    return { valid: false, reason: "outside_costa_rica_bounds" };
  }
  const distanceFromStationMeters = Math.round(
    haversineDistanceMeters(output.latitude, output.longitude, stationLatitude, stationLongitude)
  );
  if (distanceFromStationMeters > maxStationDistanceMeters) {
    return {
      valid: false,
      reason: `exceeds_max_station_distance (${distanceFromStationMeters}m > ${maxStationDistanceMeters}m)`,
      distanceFromStationMeters
    };
  }
  return { valid: true, distanceFromStationMeters };
}

/** Stable hash of the text fields that determine geocoding output, for idempotency. */
export function hashGeocodingInput(
  input: Pick<GeocodingInput, "address" | "importantDetails" | "province" | "canton" | "district">
): string {
  const normalize = (value: string | null | undefined) =>
    (value ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  const canonical = [
    normalize(input.address),
    normalize(input.importantDetails),
    normalize(input.province),
    normalize(input.canton),
    normalize(input.district)
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}
