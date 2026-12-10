import { buildMapVersion } from "@emergenciascr/lib/incidents/map-utils";

import { SITE_URL } from "@/lib/site";

export function buildMapImageUrl(
  incidentId: number,
  latitude: number | string,
  longitude: number | string
): string {
  return `/media/incidents/${incidentId}/map?v=${buildMapVersion(latitude, longitude)}`;
}

const STATIC_INCIDENT_TYPE_ICONS = new Set([
  "1",
  "1.1.8.8",
  "1.2.1",
  "1.3.2",
  "1.4.1.8.1",
  "2",
  "3",
  "3.3",
  "4",
  "5",
  "5.1.1",
  "5.2.2.3.1",
  "6",
  "6.1.1.1",
  "6.1.1.2.1",
  "6.1.1.3",
  "6.2.1",
  "6.2.2",
  "6.2.3",
  "7",
  "7.1.1",
  "8",
  "9",
  "9.2.1"
]);

function resolveStaticTypeIconCode(code: string): string | null {
  const parts = code.trim().split(".");
  for (let i = parts.length; i > 0; i--) {
    const candidate = parts.slice(0, i).join(".");
    if (STATIC_INCIDENT_TYPE_ICONS.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function buildTypeImageUrl(code: string): string {
  const staticCode = resolveStaticTypeIconCode(code);
  if (staticCode) {
    return `/assets/incident-types/${staticCode}.png`;
  }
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
