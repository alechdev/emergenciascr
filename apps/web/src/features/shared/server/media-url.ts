import { buildMapVersion } from "@emergenciascr/lib/incidents/map-utils";

import { SITE_URL } from "@/lib/site";

export function buildMapImageUrl(
  incidentId: number,
  latitude: number | string,
  longitude: number | string
): string {
  return `/media/incidents/${incidentId}/map?v=${buildMapVersion(latitude, longitude)}`;
}

export function buildTypeImageUrl(code: string): string {
  return `/media/types/${code}/image`;
}

export function buildStationImageUrl(stationName: string): string {
  return `/media/stations/${encodeURIComponent(stationName.trim())}/image`;
}

export function buildIncidentOgImageUrl(incidentId: number): string {
  return `${SITE_URL}/media/incidents/${incidentId}/og`;
}

export function buildMainOgImageUrl(): string {
  return `${SITE_URL}/media/og`;
}
