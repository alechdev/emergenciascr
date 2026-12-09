import { createHash } from "node:crypto";

/** Stored coordinates use `"0"` for unknown. */
function hasMapCoordinates(latitude: number | string, longitude: number | string): boolean {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
}

/**
 * Identifies the map for a pair of coordinates. SIGAE moves an incident's coordinates after the
 * fact, sometimes by kilometers, so map URLs and stored images are keyed by it: a moved
 * incident gets a new map, and each map can be cached forever.
 */
function buildMapVersion(latitude: number | string, longitude: number | string): string {
  return createHash("sha256")
    .update(`${Number(latitude)},${Number(longitude)}`)
    .digest("hex")
    .slice(0, 12);
}

function getS3Key(incidentId: number, version: string): string {
  return `incidents/${incidentId}/map/${version}.png`;
}

export { buildMapVersion, getS3Key, hasMapCoordinates };
