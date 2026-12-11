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

const STATIC_STATION_BANNER_KEYS = new Set([
  "1-1",
  "1-10",
  "1-11",
  "1-12",
  "1-13",
  "1-15",
  "1-2",
  "1-3",
  "1-4",
  "1-5",
  "1-6",
  "1-7",
  "1-8",
  "1-9",
  "2-0",
  "2-1",
  "2-10",
  "2-11",
  "2-12",
  "2-13",
  "2-14",
  "2-15",
  "2-16",
  "2-17",
  "2-2",
  "2-3",
  "2-4",
  "2-5",
  "2-6",
  "2-7",
  "2-8",
  "2-9",
  "3-0",
  "3-1",
  "3-2",
  "3-3",
  "3-4",
  "3-5",
  "4-0",
  "4-1",
  "4-2",
  "4-3",
  "5-0",
  "5-1",
  "5-10",
  "5-11",
  "5-2",
  "5-3",
  "5-4",
  "5-5",
  "5-6",
  "5-7",
  "5-8",
  "5-9",
  "6-0",
  "6-1",
  "6-10",
  "6-11",
  "6-12",
  "6-13",
  "6-14",
  "6-15",
  "6-16",
  "6-17",
  "6-2",
  "6-3",
  "6-4",
  "6-5",
  "6-6",
  "6-7",
  "6-8",
  "6-9",
  "8-0",
  "8-1",
  "8-2",
  "8-3",
  "8-4",
  "8-5",
  "8-6"
]);

export function buildStationImageUrl(stationName: string, stationKey?: string | null): string {
  const normalizedKey = stationKey?.trim();
  if (normalizedKey && STATIC_STATION_BANNER_KEYS.has(normalizedKey)) {
    return `/assets/stations/${normalizedKey}.webp`;
  }
  return `/media/stations/${encodeURIComponent(stationName.trim())}/image`;
}

export function buildIncidentOgImageUrl(incidentId: number): string {
  return `${SITE_URL}/media/incidents/${incidentId}/og`;
}

export function buildMainOgImageUrl(): string {
  return `${SITE_URL}/media/og`;
}
