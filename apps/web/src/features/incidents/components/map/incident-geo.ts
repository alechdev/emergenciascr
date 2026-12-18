import { formatIncidentMapLabel } from "@/features/incidents/components/selected-map-pin";

import { getBadgeIconId, resolveMapLabelColor } from "./badge-icons";
import { prefersReducedMotion } from "./mapbox";

import type { MapboxMap } from "./mapbox";
import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

export type IncidentPointFeature = {
  type: "Feature";
  id: number;
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
  properties: {
    id: number;
    isOpen: boolean;
    title: string;
    mapLabel: string;
    iconId: string;
    labelColor: string;
    dispatchedCount: number;
  };
};

export type IncidentFeatureCollection = {
  type: "FeatureCollection";
  features: IncidentPointFeature[];
};

/** Rejects non-finite pairs and the mapper's `(0, 0)` "no coordinates" sentinel. */
export function hasMappableCoordinates(longitude: number, latitude: number): boolean {
  return (
    Number.isFinite(longitude) && Number.isFinite(latitude) && longitude !== 0 && latitude !== 0
  );
}

export function toFeatureCollection(
  incidents: IncidentListItem[],
  isDarkMap = false
): IncidentFeatureCollection {
  const features: IncidentPointFeature[] = [];

  for (const incident of incidents) {
    const longitude = Number(incident.longitude);
    const latitude = Number(incident.latitude);
    // The incident mapper emits (0, 0) when no usable coordinates exist, so a finite
    // pair alone would plot it in the Gulf of Guinea.
    if (!hasMappableCoordinates(longitude, latitude)) continue;

    features.push({
      type: "Feature",
      id: incident.id,
      geometry: {
        type: "Point",
        coordinates: [longitude, latitude]
      },
      properties: {
        id: incident.id,
        isOpen: incident.isOpen,
        title: incident.title,
        mapLabel: formatIncidentMapLabel(incident),
        iconId: getBadgeIconId(incident.typeCode, isDarkMap),
        labelColor: resolveMapLabelColor(incident.typeCode, isDarkMap),
        dispatchedCount: incident.dispatchedStationsCount + incident.dispatchedVehiclesCount
      }
    });
  }

  return { type: "FeatureCollection", features };
}

export function fitToFeatures(map: MapboxMap, features: IncidentPointFeature[], animate: boolean) {
  if (features.length === 0) return;

  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;

  for (const feature of features) {
    const [lng, lat] = feature.geometry.coordinates;
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  }

  map.fitBounds([west, south, east, north], {
    padding: 40,
    maxZoom: 12,
    duration: animate && !prefersReducedMotion() ? 450 : 0
  });
}
