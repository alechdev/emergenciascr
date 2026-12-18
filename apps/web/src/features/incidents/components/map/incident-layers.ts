import { DEFAULT_BADGE_ICON_ID, registerBadgeIcon } from "./badge-icons";
import { shouldEnableTerrain } from "./basemap";

import type { IncidentFeatureCollection } from "./incident-geo";
import type { MapboxMap } from "./mapbox";
import type { MapStyleMode } from "@/features/incidents/lib/map-viewport";

const TERRAIN_SOURCE_ID = "mapbox-dem";
const TERRAIN_SOURCE_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
const TERRAIN_EXAGGERATION = 1.2;

export const INCIDENTS_SOURCE_ID = "incidents-source";
const COVERAGE_SOURCE_ID = "costa-rica-coverage";
const COVERAGE_MASK_LAYER_ID = "costa-rica-coverage-mask";
const COVERAGE_HATCH_ICON_ID = "coverage-outside-hatch";
const COVERAGE_GEOJSON_URL = "/assets/costa-rica-coverage.geojson";
export const CLUSTER_LAYER_ID = "incidents-clusters";
export const CLUSTER_COUNT_LAYER_ID = "incidents-cluster-count";
export const POINT_HALO_LAYER_ID = "incidents-point-halo";
export const POINT_LABEL_LAYER_ID = "incidents-point-label";
export const POINT_LAYER_ID = "incidents-point";
export const USER_LOCATION_SOURCE_ID = "user-location-source";
const USER_LOCATION_HALO_LAYER_ID = "user-location-halo";
const USER_LOCATION_DOT_LAYER_ID = "user-location-dot";

function createDiagonalHatchImageData(): ImageData | null {
  if (typeof document === "undefined") return null;
  // Fine 4 CSS px tile (8px at 2x pixelRatio) so the hatch reads as a smooth uniform texture at all zoom levels
  const size = 8;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Subtle dark-slate wash over out-of-coverage areas
  ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
  ctx.fillRect(0, 0, size, size);

  // Fine seamless 45-degree diagonal micro-hatch
  ctx.strokeStyle = "rgba(15, 23, 42, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, size + 2);
  ctx.lineTo(size + 2, -2);
  ctx.moveTo(-2, 2);
  ctx.lineTo(2, -2);
  ctx.moveTo(size - 2, size + 2);
  ctx.lineTo(size + 2, size - 2);
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

export function ensureIncidentLayers(
  map: MapboxMap,
  data: IncidentFeatureCollection,
  hoveredId: number | null,
  selectedId: number | null,
  styleMode: MapStyleMode,
  userCoords: [number, number] | null
) {
  // Register seamless diagonal hatch pattern for out-of-coverage areas (outside Costa Rica)
  if (!map.hasImage(COVERAGE_HATCH_ICON_ID)) {
    const hatch = createDiagonalHatchImageData();
    if (hatch) {
      try {
        map.addImage(COVERAGE_HATCH_ICON_ID, hatch, { pixelRatio: 2 });
      } catch {
        // Ignore duplicate race
      }
    }
  }

  if (!map.getSource(COVERAGE_SOURCE_ID)) {
    map.addSource(COVERAGE_SOURCE_ID, {
      type: "geojson",
      data: COVERAGE_GEOJSON_URL
    });
  }

  if (!map.getLayer(COVERAGE_MASK_LAYER_ID)) {
    map.addLayer({
      id: COVERAGE_MASK_LAYER_ID,
      type: "fill",
      slot: "middle",
      source: COVERAGE_SOURCE_ID,
      paint: {
        "fill-pattern": COVERAGE_HATCH_ICON_ID,
        "fill-opacity": 0.9,
        "fill-antialias": false
      }
    });
  }

  // Pre-register default badge and any unique incident type badges
  registerBadgeIcon(map, DEFAULT_BADGE_ICON_ID);
  const uniqueIconIds = new Set<string>();
  for (const feature of data.features) {
    uniqueIconIds.add(feature.properties.iconId);
  }
  for (const iconId of uniqueIconIds) {
    registerBadgeIcon(map, iconId);
  }

  if (shouldEnableTerrain()) {
    if (!map.getSource(TERRAIN_SOURCE_ID)) {
      try {
        map.addSource(TERRAIN_SOURCE_ID, {
          type: "raster-dem",
          url: TERRAIN_SOURCE_URL,
          tileSize: 512,
          maxzoom: 14
        });
        map.setTerrain({
          source: TERRAIN_SOURCE_ID,
          exaggeration: TERRAIN_EXAGGERATION
        });
      } catch {
        // Terrain is optional if style is still loading
      }
    }
  } else {
    try {
      map.setTerrain(null);
    } catch {}
  }

  if (!map.getSource(INCIDENTS_SOURCE_ID)) {
    map.addSource(INCIDENTS_SOURCE_ID, {
      type: "geojson",
      data,
      cluster: true,
      clusterMaxZoom: 12,
      clusterRadius: 48
    });
  } else {
    map.getSource(INCIDENTS_SOURCE_ID)?.setData(data);
  }

  // Hover halo behind a hovered sidebar incident (non-selected)
  if (!map.getLayer(POINT_HALO_LAYER_ID)) {
    map.addLayer({
      id: POINT_HALO_LAYER_ID,
      type: "circle",
      source: INCIDENTS_SOURCE_ID,
      filter: [
        "all",
        ["!", ["has", "point_count"]],
        ["==", ["get", "id"], hoveredId ?? -1],
        ["!=", ["get", "id"], selectedId ?? -1]
      ],
      paint: {
        "circle-radius": 20,
        "circle-color": "#f59e0b",
        "circle-opacity": 0.3,
        "circle-stroke-width": 2,
        "circle-stroke-color": "#fbbf24",
        "circle-emissive-strength": 1
      }
    });
  }

  // Layer order matters for Mapbox symbol placement (placed top-to-bottom):
  // 1. Cluster counts (top) & incident icons place first and register their collision boxes.
  // 2. Incident labels (below icons) only appear when their centered-below box doesn't collide
  //    with ANY icon, cluster, or other label for progressive label reveal.
  const isDarkMap = styleMode === "satellite";
  if (!map.getLayer(POINT_LABEL_LAYER_ID)) {
    map.addLayer({
      id: POINT_LABEL_LAYER_ID,
      type: "symbol",
      source: INCIDENTS_SOURCE_ID,
      filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "id"], selectedId ?? -1]],
      layout: {
        "text-field": ["get", "mapLabel"],
        "text-font": ["Inter Medium", "Open Sans Semibold", "Arial Unicode MS Regular"],
        "text-size": 11.5,
        "text-max-width": 10,
        "text-anchor": "top",
        "text-offset": [0, 1.8],
        "text-justify": "center",
        "text-padding": 2,
        "text-allow-overlap": false,
        "text-ignore-placement": false
      },
      paint: {
        "text-color": ["coalesce", ["get", "labelColor"], isDarkMap ? "#f5f5f4" : "#1c1917"],
        "text-halo-color": isDarkMap ? "rgba(12, 12, 12, 0.92)" : "rgba(255, 255, 255, 0.96)",
        "text-halo-width": 1.85,
        "text-emissive-strength": 1
      }
    });
  }

  // Unselected POI icons: allowed to overlap each other slightly, but still block labels behind them
  // (At icon-size 1.05 the 64px @2x canvas is 33.6px / 16.8px half-height; text-offset 1.8em with
  // text-padding 2 starts at 18.7px so a marker's own label never self-collides.)
  if (!map.getLayer(POINT_LAYER_ID)) {
    map.addLayer({
      id: POINT_LAYER_ID,
      type: "symbol",
      source: INCIDENTS_SOURCE_ID,
      filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "id"], selectedId ?? -1]],
      layout: {
        "icon-image": ["get", "iconId"],
        "icon-size": 1.05,
        "icon-padding": 0,
        "icon-allow-overlap": true,
        "icon-ignore-placement": false
      },
      paint: {
        "icon-emissive-strength": 1
      }
    });
  }

  if (!map.getLayer(CLUSTER_LAYER_ID)) {
    map.addLayer({
      id: CLUSTER_LAYER_ID,
      type: "circle",
      source: INCIDENTS_SOURCE_ID,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": ["step", ["get", "point_count"], "#d97706", 10, "#ea580c", 30, "#dc2626"],
        "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 30, 26],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": "rgba(255, 255, 255, 0.9)",
        "circle-opacity": 0.95,
        "circle-emissive-strength": 1
      }
    });
  }

  if (!map.getLayer(CLUSTER_COUNT_LAYER_ID)) {
    map.addLayer({
      id: CLUSTER_COUNT_LAYER_ID,
      type: "symbol",
      source: INCIDENTS_SOURCE_ID,
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-size": 12,
        "text-font": ["Inter Bold", "Open Sans Bold", "Arial Unicode MS Bold"],
        "text-padding": 16,
        "text-allow-overlap": true,
        "text-ignore-placement": false
      },
      paint: {
        "text-color": "#ffffff",
        "text-emissive-strength": 1
      }
    });
  }

  // User location blue dot (when requested via "Mi ubicación")
  const userGeoJson = {
    type: "FeatureCollection",
    features: userCoords
      ? [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: userCoords },
            properties: {}
          }
        ]
      : []
  };

  if (!map.getSource(USER_LOCATION_SOURCE_ID)) {
    map.addSource(USER_LOCATION_SOURCE_ID, {
      type: "geojson",
      data: userGeoJson
    });
  } else {
    map.getSource(USER_LOCATION_SOURCE_ID)?.setData(userGeoJson);
  }

  if (!map.getLayer(USER_LOCATION_HALO_LAYER_ID)) {
    map.addLayer({
      id: USER_LOCATION_HALO_LAYER_ID,
      type: "circle",
      source: USER_LOCATION_SOURCE_ID,
      paint: {
        "circle-radius": 16,
        "circle-color": "#3b82f6",
        "circle-opacity": 0.24,
        "circle-emissive-strength": 1
      }
    });
  }

  if (!map.getLayer(USER_LOCATION_DOT_LAYER_ID)) {
    map.addLayer({
      id: USER_LOCATION_DOT_LAYER_ID,
      type: "circle",
      source: USER_LOCATION_SOURCE_ID,
      paint: {
        "circle-radius": 6.5,
        "circle-color": "#2563eb",
        "circle-stroke-width": 2.5,
        "circle-stroke-color": "#ffffff",
        "circle-emissive-strength": 1
      }
    });
  }
}
