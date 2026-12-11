import z from "zod";

export type MapStyleMode = "standard" | "satellite";

export type MapBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

export type MapCenter = {
  lat: number;
  lng: number;
};

export type MapSpan = {
  latDelta: number;
  lngDelta: number;
};

const COORD_PRECISION = 10_000;
const MIN_SPAN_DELTA = 0.0005;

function roundCoord(value: number): number {
  return Math.round(value * COORD_PRECISION) / COORD_PRECISION;
}

export function formatMapCoordPair(first: number, second: number): string {
  return `${roundCoord(first)},${roundCoord(second)}`;
}

function parseCoordPair(value: string | undefined): [number, number] | null {
  if (!value) return null;
  const parts = value.split(",");
  if (parts.length !== 2) return null;

  // `Number("")` and `Number("   ")` are 0, so blank components must be rejected
  // before numeric conversion or a malformed `center=,` would look like (0, 0).
  const firstPart = parts[0]?.trim() ?? "";
  const secondPart = parts[1]?.trim() ?? "";
  if (!firstPart || !secondPart) return null;

  const first = Number(firstPart);
  const second = Number(secondPart);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;

  return [first, second];
}

export function parseMapCenter(value: string | undefined): MapCenter | null {
  const pair = parseCoordPair(value);
  if (!pair) return null;
  const [lat, lng] = pair;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function parseMapSpan(value: string | undefined): MapSpan | null {
  const pair = parseCoordPair(value);
  if (!pair) return null;
  const [latDelta, lngDelta] = pair;
  if (latDelta <= 0 || latDelta > 180 || lngDelta <= 0 || lngDelta > 360) return null;
  return { latDelta, lngDelta };
}

export function viewportToBounds(
  centerParam: string | undefined,
  spanParam: string | undefined
): MapBounds | null {
  const center = parseMapCenter(centerParam);
  const span = parseMapSpan(spanParam);
  if (!center || !span) return null;

  return {
    north: Math.min(90, center.lat + span.latDelta / 2),
    south: Math.max(-90, center.lat - span.latDelta / 2),
    east: Math.min(180, center.lng + span.lngDelta / 2),
    west: Math.max(-180, center.lng - span.lngDelta / 2)
  };
}

export function boundsToViewport(bounds: MapBounds): { center: string; span: string } {
  const lat = (bounds.north + bounds.south) / 2;
  const lng = (bounds.east + bounds.west) / 2;
  const latDelta = Math.max(MIN_SPAN_DELTA, bounds.north - bounds.south);
  const lngDelta = Math.max(MIN_SPAN_DELTA, bounds.east - bounds.west);

  return {
    center: formatMapCoordPair(lat, lng),
    span: formatMapCoordPair(latDelta, lngDelta)
  };
}

export const mapStyleSearchParam = z.enum(["standard", "satellite"]).optional().catch(undefined);

export const mapCenterSearchParam = z
  .string()
  .refine((value) => parseMapCenter(value) !== null)
  .optional()
  .catch(undefined);

export const mapSpanSearchParam = z
  .string()
  .refine((value) => parseMapSpan(value) !== null)
  .optional()
  .catch(undefined);
