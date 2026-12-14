import {
  CompassIcon,
  GlobeHemisphereWestIcon,
  MapTrifoldIcon,
  NavigationArrowIcon
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  formatIncidentMapLabel,
  SelectedMapPin
} from "@/features/incidents/components/selected-map-pin";
import {
  boundsToViewport,
  parseMapCenter,
  viewportToBounds
} from "@/features/incidents/lib/map-viewport";
import { INCIDENTS_PAGE_SIZE, useIncidentsQuery } from "@/features/incidents/lib/query-options";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";
import type { MapBounds, MapStyleMode } from "@/features/incidents/lib/map-viewport";

const MAPBOX_SCRIPT_ID = "mapbox-gl-script";
const MAPBOX_CSS_ID = "mapbox-gl-css";
const MAPBOX_SCRIPT_SRC = "https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.js";
const MAPBOX_CSS_HREF = "https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.css";

const DEFAULT_CENTER: [number, number] = [-84.1, 9.93];
const DEFAULT_ZOOM = 7;
const MIN_ZOOM = 5;
const DEFAULT_BEARING = 0;
const COSTA_RICA_BOUNDS: [number, number, number, number] = [-89.5, 5.0, -79.0, 14.0];
const TERRAIN_SOURCE_ID = "mapbox-dem";
const TERRAIN_SOURCE_URL = "mapbox://mapbox.mapbox-terrain-dem-v1";
const TERRAIN_EXAGGERATION = 1.2;

const INCIDENTS_SOURCE_ID = "incidents-source";
const COVERAGE_SOURCE_ID = "costa-rica-coverage";
const COVERAGE_MASK_LAYER_ID = "costa-rica-coverage-mask";
const COVERAGE_HATCH_ICON_ID = "coverage-outside-hatch";
const COVERAGE_GEOJSON_URL = "/assets/costa-rica-coverage.geojson";
const CLUSTER_LAYER_ID = "incidents-clusters";
const CLUSTER_COUNT_LAYER_ID = "incidents-cluster-count";
const POINT_HALO_LAYER_ID = "incidents-point-halo";
const POINT_LABEL_LAYER_ID = "incidents-point-label";
const POINT_LAYER_ID = "incidents-point";
const USER_LOCATION_SOURCE_ID = "user-location-source";
const USER_LOCATION_HALO_LAYER_ID = "user-location-halo";
const USER_LOCATION_DOT_LAYER_ID = "user-location-dot";

const HIT_RADIUS_PX = 16; // Plus 8-11px circle radius => ~48-54px effective touch target per HIG

const MAP_STYLE_URLS: Record<MapStyleMode, string> = {
  standard: "mapbox://styles/mapbox/standard",
  satellite: "mapbox://styles/mapbox/standard-satellite"
};

const BASEMAP_LABEL_CONFIG = {
  font: "Inter",
  showPointOfInterestLabels: false,
  showTransitLabels: false,
  showLandmarkIcons: false
} as const;

// Always keep the basemap in light mode (even when UI is dark mode) for maximum map readability
const BASEMAP_LIGHT_CONFIG = {
  lightPreset: "day",
  theme: "default"
} as const;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function applyBasemapConfig(map: MapboxMap, styleMode: MapStyleMode) {
  try {
    map.setConfigProperty("basemap", "font", BASEMAP_LABEL_CONFIG.font);
    map.setConfigProperty(
      "basemap",
      "showPointOfInterestLabels",
      BASEMAP_LABEL_CONFIG.showPointOfInterestLabels
    );
    map.setConfigProperty("basemap", "showTransitLabels", BASEMAP_LABEL_CONFIG.showTransitLabels);
    map.setConfigProperty("basemap", "showLandmarkIcons", BASEMAP_LABEL_CONFIG.showLandmarkIcons);
  } catch {
    // Ignore unsupported properties while style is transitioning
  }

  if (styleMode !== "standard") return;
  try {
    map.setConfigProperty("basemap", "lightPreset", BASEMAP_LIGHT_CONFIG.lightPreset);
    map.setConfigProperty("basemap", "theme", BASEMAP_LIGHT_CONFIG.theme);
  } catch {
    // Ignore while style is transitioning
  }
}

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

const DEFAULT_BADGE_ICON_ID = "incident-badge:default";
const BADGE_ICON_PREFIX = "incident-badge:";

function getBadgeIconId(imageUrl: string | null | undefined): string {
  return imageUrl ? `${BADGE_ICON_PREFIX}${imageUrl}` : DEFAULT_BADGE_ICON_ID;
}

const loadedImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadIconImage(url: string): Promise<HTMLImageElement | null> {
  const cached = loadedImageCache.get(url);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

  loadedImageCache.set(url, promise);
  return promise;
}

function drawBadgeImageData(img: HTMLImageElement | null): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const r = 24;

  // Soft outer drop shadow
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  // Glossy top-lit warm cream circle (gives high contrast to colorful incident icons on both light & dark maps)
  const grad = ctx.createRadialGradient(cx - 5, cy - 8, 3, cx, cy, r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.68, "#f7f2e8");
  grad.addColorStop(1, "#e6dccb");

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Crisp outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(24, 24, 27, 0.78)";
  ctx.stroke();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const iconBox = 30;
    const scale = Math.min(iconBox / img.naturalWidth, iconBox / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  } else {
    // Clean amber fallback dot
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#d97706";
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

function registerBadgeIcon(map: MapboxMap, iconId: string) {
  if (map.hasImage(iconId)) return;

  // Register a synchronous fallback immediately so Mapbox never emits missing-image warnings
  const fallback = drawBadgeImageData(null);
  if (fallback) {
    try {
      map.addImage(iconId, fallback, { pixelRatio: 2 });
    } catch {
      // Ignore duplicate race
    }
  }

  if (iconId === DEFAULT_BADGE_ICON_ID || !iconId.startsWith(BADGE_ICON_PREFIX)) {
    return;
  }

  const url = iconId.slice(BADGE_ICON_PREFIX.length);
  void loadIconImage(url).then((img) => {
    if (!img) return;
    const imageData = drawBadgeImageData(img);
    if (!imageData) return;
    try {
      if (map.hasImage(iconId)) {
        map.updateImage(iconId, imageData);
      } else {
        map.addImage(iconId, imageData, { pixelRatio: 2 });
      }
    } catch {
      // Ignore if map was removed or style changed
    }
  });
}

type IncidentPointFeature = {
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
    dispatchedCount: number;
  };
};

type IncidentFeatureCollection = {
  type: "FeatureCollection";
  features: IncidentPointFeature[];
};

type MapboxGeoJSONSource = {
  setData: (data: IncidentFeatureCollection | Record<string, unknown>) => void;
  getClusterExpansionZoom: (
    clusterId: number,
    callback: (error: unknown, zoom?: number | null) => void
  ) => void;
  getClusterLeaves: (
    clusterId: number,
    limit: number,
    offset: number,
    callback: (error: unknown, features?: MapboxQueryFeature[] | null) => void
  ) => void;
};

type MapboxQueryFeature = {
  layer?: { id?: string };
  geometry?: { type?: string; coordinates?: [number, number] };
  properties?: Record<string, unknown>;
};

type MapboxMarker = {
  setLngLat: (lngLat: [number, number]) => MapboxMarker;
  addTo: (map: MapboxMap) => MapboxMarker;
  remove: () => void;
};

type MapboxMap = {
  addControl: (control: unknown, position?: string) => void;
  addImage: (id: string, image: ImageData, options?: { pixelRatio?: number }) => void;
  addLayer: (layer: Record<string, unknown>) => void;
  addSource: (id: string, source: Record<string, unknown>) => void;
  easeTo: (options: Record<string, unknown>) => void;
  fitBounds: (bounds: [number, number, number, number], options?: Record<string, unknown>) => void;
  getBearing: () => number;
  getBounds: () => {
    getNorth: () => number;
    getSouth: () => number;
    getEast: () => number;
    getWest: () => number;
  };
  getCanvas: () => HTMLCanvasElement;
  getLayer: (id: string) => unknown;
  getPitch: () => number;
  getSource: (id: string) => MapboxGeoJSONSource | undefined;
  getZoom: () => number;
  hasImage: (id: string) => boolean;
  isStyleLoaded: () => boolean;
  on: (event: string, ...args: unknown[]) => void;
  project: (lngLat: [number, number]) => { x: number; y: number };
  queryRenderedFeatures: (
    geometry: [[number, number], [number, number]],
    options?: { layers?: string[] }
  ) => MapboxQueryFeature[];
  querySourceFeatures: (
    sourceId: string,
    parameters?: { sourceLayer?: string; filter?: unknown }
  ) => MapboxQueryFeature[];
  remove: () => void;
  resize: () => void;
  setConfigProperty: (importId: string, configName: string, value: unknown) => void;
  setFilter: (layerId: string, filter: unknown) => void;
  setPadding: (padding: MapViewportPadding) => void;
  setPaintProperty: (layerId: string, name: string, value: unknown) => void;
  setStyle: (style: string) => void;
  setTerrain: (terrain: { source: string; exaggeration: number }) => void;
  updateImage: (id: string, image: ImageData) => void;
};

type MapboxNamespace = {
  accessToken: string;
  Map: new (options: Record<string, unknown>) => MapboxMap;
  Marker: new (options?: {
    element?: HTMLElement;
    anchor?: string;
    offset?: [number, number];
  }) => MapboxMarker;
  NavigationControl: new (options?: { showCompass?: boolean; showZoom?: boolean }) => unknown;
  ScaleControl: new (options?: { maxWidth?: number; unit?: string }) => unknown;
};

declare global {
  interface Window {
    mapboxgl?: MapboxNamespace;
  }
}

export type MapViewportPadding = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

function ensureMapboxCss() {
  if (document.getElementById(MAPBOX_CSS_ID)) return;
  const link = document.createElement("link");
  link.id = MAPBOX_CSS_ID;
  link.rel = "stylesheet";
  link.href = MAPBOX_CSS_HREF;
  document.head.appendChild(link);
}

function loadMapboxScript(): Promise<MapboxNamespace> {
  if (window.mapboxgl) {
    return Promise.resolve(window.mapboxgl);
  }

  return new Promise((resolve, reject) => {
    const existingScript = document.getElementById(MAPBOX_SCRIPT_ID) as HTMLScriptElement | null;

    if (existingScript) {
      existingScript.addEventListener("load", () => {
        if (window.mapboxgl) resolve(window.mapboxgl);
        else reject(new Error("Mapbox GL loaded without global window.mapboxgl"));
      });
      existingScript.addEventListener("error", () => {
        reject(new Error("Failed to load Mapbox GL script"));
      });
      return;
    }

    const script = document.createElement("script");
    script.id = MAPBOX_SCRIPT_ID;
    script.src = MAPBOX_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.mapboxgl) resolve(window.mapboxgl);
      else reject(new Error("Mapbox GL loaded without global window.mapboxgl"));
    };
    script.onerror = () => {
      reject(new Error("Failed to load Mapbox GL script"));
    };
    document.head.appendChild(script);
  });
}

/** Rejects non-finite pairs and the mapper's `(0, 0)` "no coordinates" sentinel. */
function hasMappableCoordinates(longitude: number, latitude: number): boolean {
  return (
    Number.isFinite(longitude) && Number.isFinite(latitude) && longitude !== 0 && latitude !== 0
  );
}

function toFeatureCollection(incidents: IncidentListItem[]): IncidentFeatureCollection {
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
        iconId: getBadgeIconId(incident.imageUrl),
        dispatchedCount: incident.dispatchedStationsCount + incident.dispatchedVehiclesCount
      }
    });
  }

  return { type: "FeatureCollection", features };
}

function fitToFeatures(map: MapboxMap, features: IncidentPointFeature[], animate: boolean) {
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

const MOVEEND_DEBOUNCE_MS = 300;

function isContainedInBounds(inner: MapBounds, outer: MapBounds): boolean {
  return (
    inner.north <= outer.north &&
    inner.south >= outer.south &&
    inner.east <= outer.east &&
    inner.west >= outer.west
  );
}

type ScreenBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

function isPointInBox(point: { x: number; y: number }, box: ScreenBox): boolean {
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

function circleIntersectsBox(cx: number, cy: number, radius: number, box: ScreenBox): boolean {
  const nearestX = Math.max(box.left, Math.min(cx, box.right));
  const nearestY = Math.max(box.top, Math.min(cy, box.bottom));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= radius * radius;
}

function getSelectedExclusionBoxes(
  anchorPt: { x: number; y: number },
  label: string
): [ScreenBox, ScreenBox] {
  // SelectedMapPin balloon bubble (56px circle + stem) above anchorPt
  const balloonBox: ScreenBox = {
    left: anchorPt.x - 36,
    right: anchorPt.x + 36,
    top: anchorPt.y - 76,
    bottom: anchorPt.y + 8
  };

  // SelectedMapPin centered multi-line label below anchorPt
  const chars = label.length;
  const lines = Math.min(3, Math.max(1, Math.ceil(chars / 22)));
  const halfWidth = Math.min(88, Math.max(48, Math.ceil((chars / lines) * 3.8) + 12));
  const height = lines * 16 + 12;
  const labelBox: ScreenBox = {
    left: anchorPt.x - halfWidth,
    right: anchorPt.x + halfWidth,
    top: anchorPt.y + 4,
    bottom: anchorPt.y + 4 + height
  };

  return [balloonBox, labelBox];
}

function ensureIncidentLayers(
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
  //    with ANY icon, cluster, or other label — matching Apple Maps' progressive label reveal.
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
        "text-color": isDarkMap ? "#f5f5f4" : "#1c1917",
        "text-halo-color": isDarkMap ? "rgba(12, 12, 12, 0.92)" : "rgba(255, 255, 255, 0.94)",
        "text-halo-width": 1.75,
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

export function IncidentsMap({
  className,
  highlightedIncidentId = null,
  selectedIncident = null,
  onSelectIncident,
  onMapInteract
}: {
  className?: string;
  highlightedIncidentId?: number | null;
  selectedIncident?: IncidentListItem | null;
  onSelectIncident?: (incident: IncidentListItem | null) => void;
  onMapInteract?: () => void;
}) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data, isPending, isError, isPlaceholderData } = useIncidentsQuery(search);
  const onSelectIncidentRef = useRef(onSelectIncident);
  const onMapInteractRef = useRef(onMapInteract);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const didInitialFitRef = useRef(false);
  const suppressNextMoveEndRef = useRef(false);
  const moveEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchBounds = useMemo(
    () => viewportToBounds(search.center, search.span),
    [search.center, search.span]
  );
  const lastQueriedBoundsRef = useRef<MapBounds | null>(searchBounds);
  const lastViewportRef = useRef<{ center?: string; span?: string }>({
    center: search.center,
    span: search.span
  });
  const fetchedCountRef = useRef<number>(INCIDENTS_PAGE_SIZE);
  const selectedMarkerRef = useRef<MapboxMarker | null>(null);
  const lastFocusedIncidentIdRef = useRef<number | null>(null);
  const [selectedMarkerEl, setSelectedMarkerEl] = useState<HTMLDivElement | null>(null);

  const initialStyleMode: MapStyleMode = search.map === "satellite" ? "satellite" : "standard";
  const [styleMode, setStyleMode] = useState<MapStyleMode>(initialStyleMode);
  const styleModeRef = useRef<MapStyleMode>(styleMode);
  const [mapBearing, setMapBearing] = useState(0);
  const [mapPitch, setMapPitch] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const userCoordsRef = useRef<[number, number] | null>(null);

  const selectedIncidentId = selectedIncident?.id ?? null;
  const selectedIncidentRef = useRef<IncidentListItem | null>(selectedIncident);
  const selectedIncidentIdRef = useRef<number | null>(selectedIncidentId);
  const hoveredIncidentIdRef = useRef<number | null>(highlightedIncidentId);
  const clusterCheckSeqRef = useRef(0);

  const hasSearchBounds = searchBounds !== null;

  const initialBoundsRef = useRef<[number, number, number, number] | null>(
    searchBounds
      ? [searchBounds.west, searchBounds.south, searchBounds.east, searchBounds.north]
      : null
  );
  const initialCenterRef = useRef<[number, number]>(
    (() => {
      const parsed = parseMapCenter(search.center);
      return parsed ? [parsed.lng, parsed.lat] : DEFAULT_CENTER;
    })()
  );

  const incidents = data?.data ?? [];
  const incidentsById = useMemo(() => {
    const map = new Map<number, IncidentListItem>();
    for (const item of incidents) {
      map.set(item.id, item);
    }
    return map;
  }, [incidents]);
  const incidentsByIdRef = useRef(incidentsById);

  const featureCollection = useMemo(() => toFeatureCollection(incidents), [incidents]);
  const featureCollectionRef = useRef(featureCollection);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    onSelectIncidentRef.current = onSelectIncident;
    onMapInteractRef.current = onMapInteract;
  }, [onSelectIncident, onMapInteract]);

  useEffect(() => {
    incidentsByIdRef.current = incidentsById;
    featureCollectionRef.current = featureCollection;
  }, [incidentsById, featureCollection]);

  useEffect(() => {
    lastViewportRef.current = { center: search.center, span: search.span };
  }, [search.center, search.span]);

  // `keepPreviousData` leaves the previous page on screen while the new viewport query
  // is in flight. Only record bounds/count once the data belongs to the current query,
  // otherwise a fast second pan can be skipped as if this viewport were already fetched.
  useEffect(() => {
    if (isPlaceholderData || !data) return;
    fetchedCountRef.current = incidents.length;
    lastQueriedBoundsRef.current = searchBounds;
  }, [data, incidents.length, isPlaceholderData, searchBounds]);

  // Sync map style if `map` search param changes externally (e.g. browser back/forward)
  useEffect(() => {
    const nextStyle: MapStyleMode = search.map === "satellite" ? "satellite" : "standard";
    if (nextStyle === styleModeRef.current) return;
    styleModeRef.current = nextStyle;
    setStyleMode(nextStyle);
    mapRef.current?.setStyle(MAP_STYLE_URLS[nextStyle]);
  }, [search.map]);

  const applyClusterFilter = (map: MapboxMap, hiddenClusterIds: number[]) => {
    const filter =
      hiddenClusterIds.length > 0
        ? [
            "all",
            ["has", "point_count"],
            ["!", ["in", ["get", "cluster_id"], ["literal", hiddenClusterIds]]]
          ]
        : ["has", "point_count"];
    try {
      if (map.getLayer(CLUSTER_LAYER_ID)) {
        map.setFilter(CLUSTER_LAYER_ID, filter);
      }
      if (map.getLayer(CLUSTER_COUNT_LAYER_ID)) {
        map.setFilter(CLUSTER_COUNT_LAYER_ID, filter);
      }
    } catch {
      // Ignore while style is reloading
    }
  };

  const applyPointFilters = (
    map: MapboxMap,
    hoveredId: number | null,
    hiddenPointIds: number[]
  ) => {
    const pointFilter =
      hiddenPointIds.length > 0
        ? [
            "all",
            ["!", ["has", "point_count"]],
            ["!", ["in", ["get", "id"], ["literal", hiddenPointIds]]]
          ]
        : ["!", ["has", "point_count"]];

    const haloFilter =
      hiddenPointIds.length > 0
        ? [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "id"], hoveredId ?? -1],
            ["!", ["in", ["get", "id"], ["literal", hiddenPointIds]]]
          ]
        : ["all", ["!", ["has", "point_count"]], ["==", ["get", "id"], hoveredId ?? -1]];

    try {
      if (map.getLayer(POINT_HALO_LAYER_ID)) {
        map.setFilter(POINT_HALO_LAYER_ID, haloFilter);
      }
      if (map.getLayer(POINT_LAYER_ID)) {
        map.setFilter(POINT_LAYER_ID, pointFilter);
      }
      if (map.getLayer(POINT_LABEL_LAYER_ID)) {
        map.setFilter(POINT_LABEL_LAYER_ID, pointFilter);
      }
    } catch {
      // Ignore while style is reloading
    }
  };

  const syncHiddenClusterRef = useRef<(map: MapboxMap, incident: IncidentListItem | null) => void>(
    () => {}
  );
  syncHiddenClusterRef.current = (map: MapboxMap, incident: IncidentListItem | null) => {
    const seq = ++clusterCheckSeqRef.current;

    if (!incident) {
      applyPointFilters(map, hoveredIncidentIdRef.current, []);
      applyClusterFilter(map, []);
      return;
    }

    const lng = Number(incident.longitude);
    const lat = Number(incident.latitude);
    if (!hasMappableCoordinates(lng, lat)) {
      applyPointFilters(map, hoveredIncidentIdRef.current, [incident.id]);
      applyClusterFilter(map, []);
      return;
    }

    const targetPt = map.project([lng, lat]);
    const [balloonBox, labelBox] = getSelectedExclusionBoxes(
      targetPt,
      formatIncidentMapLabel(incident)
    );

    // 1. Hide the selected pin AND any nearby unselected pins that visually collide with its balloon or label
    const hiddenPointIds: number[] = [incident.id];
    for (const feature of featureCollectionRef.current.features) {
      const id = feature.properties.id;
      if (id === incident.id) continue;
      const pt = map.project(feature.geometry.coordinates);
      if (
        circleIntersectsBox(pt.x, pt.y, 20, balloonBox) ||
        circleIntersectsBox(pt.x, pt.y, 20, labelBox)
      ) {
        hiddenPointIds.push(id);
      }
    }
    applyPointFilters(map, hoveredIncidentIdRef.current, hiddenPointIds);

    // 2. Hide any clusters colliding with the balloon/label AND the cluster containing the selected incident
    const source = map.getSource(INCIDENTS_SOURCE_ID);
    if (!source || map.getZoom() > 12) {
      applyClusterFilter(map, []);
      return;
    }

    let rawClusters: MapboxQueryFeature[] = [];
    try {
      rawClusters = map.querySourceFeatures(INCIDENTS_SOURCE_ID, {
        filter: ["has", "point_count"]
      });
    } catch {
      return;
    }

    const collidingClusterIds = new Set<number>();
    const nonCollidingCandidates: Array<{ clusterId: number; pointCount: number; distSq: number }> =
      [];
    const seenIds = new Set<number>();

    for (const cluster of rawClusters) {
      const clusterId = Number(cluster.properties?.cluster_id);
      const pointCount = Number(cluster.properties?.point_count ?? 0);
      const coords = cluster.geometry?.coordinates;
      if (!Number.isFinite(clusterId) || pointCount <= 0 || !coords || seenIds.has(clusterId)) {
        continue;
      }
      seenIds.add(clusterId);

      const pt = map.project(coords);
      const radius = pointCount >= 30 ? 28 : pointCount >= 10 ? 24 : 20;
      if (
        circleIntersectsBox(pt.x, pt.y, radius, balloonBox) ||
        circleIntersectsBox(pt.x, pt.y, radius, labelBox)
      ) {
        collidingClusterIds.add(clusterId);
      } else {
        const dx = pt.x - targetPt.x;
        const dy = pt.y - targetPt.y;
        nonCollidingCandidates.push({ clusterId, pointCount, distSq: dx * dx + dy * dy });
      }
    }

    // Immediately hide visually colliding clusters without waiting for async leaf checks
    const baseHidden = Array.from(collidingClusterIds);
    applyClusterFilter(map, baseHidden);

    // Also check closest remaining clusters in case the containing cluster's centroid sits just outside the box
    const candidates = nonCollidingCandidates.sort((a, b) => a.distSq - b.distSq).slice(0, 4);
    if (candidates.length === 0) return;

    const checkCandidate = (index: number) => {
      if (clusterCheckSeqRef.current !== seq) return;
      const candidate = candidates[index];
      if (!candidate) return;

      source.getClusterLeaves(candidate.clusterId, candidate.pointCount, 0, (err, leaves) => {
        if (clusterCheckSeqRef.current !== seq) return;
        if (!err && leaves?.some((leaf) => Number(leaf.properties?.id) === incident.id)) {
          applyClusterFilter(map, [...baseHidden, candidate.clusterId]);
          return;
        }
        checkCandidate(index + 1);
      });
    };

    checkCandidate(0);
  };

  // Update hovered halo & hide the selected pin + colliding nearby pins/clusters
  useEffect(() => {
    selectedIncidentRef.current = selectedIncident;
    selectedIncidentIdRef.current = selectedIncidentId;
    hoveredIncidentIdRef.current = highlightedIncidentId;
    const map = mapRef.current;
    if (!map || !mapReady) return;

    syncHiddenClusterRef.current(map, selectedIncident);
  }, [mapReady, highlightedIncidentId, selectedIncident, selectedIncidentId]);

  // Viewport refetches rebuild every incident object, so the marker and focus effects must key
  // on the selected id/coordinates instead of the incident reference: otherwise a background
  // data refresh re-creates the marker (replaying its animation) and yanks the map back.
  const selectedIncidentLng = selectedIncident ? Number(selectedIncident.longitude) : null;
  const selectedIncidentLat = selectedIncident ? Number(selectedIncident.latitude) : null;

  // Keep an existing marker in place when only the incident payload changed
  useEffect(() => {
    const marker = selectedMarkerRef.current;
    if (!marker || selectedIncidentLng == null || selectedIncidentLat == null) return;
    if (!hasMappableCoordinates(selectedIncidentLng, selectedIncidentLat)) return;
    marker.setLngLat([selectedIncidentLng, selectedIncidentLat]);
  }, [selectedIncidentLng, selectedIncidentLat]);

  // Mount a single Mapbox Marker for the selected incident's animated Apple Maps balloon pin
  useEffect(() => {
    const map = mapRef.current;
    const mapboxgl = window.mapboxgl;

    const hasSelectedPin =
      selectedIncidentId != null &&
      selectedIncidentLng != null &&
      selectedIncidentLat != null &&
      hasMappableCoordinates(selectedIncidentLng, selectedIncidentLat);

    if (!mapReady || !map || !mapboxgl || !hasSelectedPin) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      setSelectedMarkerEl(null);
      if (selectedIncidentId == null) {
        lastFocusedIncidentIdRef.current = null;
      }
      return;
    }

    const container = document.createElement("div");
    container.style.pointerEvents = "none";
    container.style.zIndex = "10";

    selectedMarkerRef.current?.remove();
    const marker = new mapboxgl.Marker({
      element: container,
      anchor: "bottom",
      offset: [0, 4]
    })
      .setLngLat([selectedIncidentLng, selectedIncidentLat])
      .addTo(map);

    selectedMarkerRef.current = marker;
    setSelectedMarkerEl(container);

    // Only ease to the pin when the selection actually changes; data refreshes for the same
    // incident must leave the user's current map position untouched.
    if (lastFocusedIncidentIdRef.current !== selectedIncidentId) {
      lastFocusedIncidentIdRef.current = selectedIncidentId;

      // Ease the selected incident into the visible map region (above the half mobile drawer or beside the desktop sidebar)
      const isMobileViewport = window.innerWidth < 640;
      const offset: [number, number] = isMobileViewport
        ? [0, -Math.round(window.innerHeight * 0.24)]
        : [208, 0];

      suppressNextMoveEndRef.current = true;
      map.easeTo({
        center: [selectedIncidentLng, selectedIncidentLat],
        offset,
        duration: prefersReducedMotion() ? 0 : 400
      });
    }

    return () => {
      marker.remove();
      if (selectedMarkerRef.current === marker) {
        selectedMarkerRef.current = null;
      }
    };
  }, [mapReady, selectedIncidentId, selectedIncidentLng, selectedIncidentLat]);

  useEffect(() => {
    const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
    if (!mapboxToken || !mapContainerRef.current) return;

    let cancelled = false;

    const initializeMap = async () => {
      try {
        ensureMapboxCss();
        const mapboxgl = await loadMapboxScript();
        if (cancelled || !mapContainerRef.current) return;

        mapboxgl.accessToken = mapboxToken;

        const map = new mapboxgl.Map({
          container: mapContainerRef.current,
          style: MAP_STYLE_URLS[styleModeRef.current],
          config: {
            basemap:
              styleModeRef.current === "standard"
                ? { ...BASEMAP_LIGHT_CONFIG, ...BASEMAP_LABEL_CONFIG }
                : { ...BASEMAP_LABEL_CONFIG }
          },
          center: initialCenterRef.current,
          zoom: DEFAULT_ZOOM,
          minZoom: MIN_ZOOM,
          bearing: DEFAULT_BEARING,
          maxBounds: COSTA_RICA_BOUNDS
        });

        // Desktop-only zoom buttons (hidden on mobile via CSS); custom compass lives in our Apple Maps control stack
        map.addControl(
          new mapboxgl.NavigationControl({ showCompass: false, showZoom: true }),
          "top-right"
        );
        map.addControl(new mapboxgl.ScaleControl({ maxWidth: 96, unit: "metric" }), "bottom-right");

        mapRef.current = map;

        const setupLayers = () => {
          applyBasemapConfig(map, styleModeRef.current);
          ensureIncidentLayers(
            map,
            featureCollectionRef.current,
            hoveredIncidentIdRef.current,
            selectedIncidentIdRef.current,
            styleModeRef.current,
            userCoordsRef.current
          );
          syncHiddenClusterRef.current(map, selectedIncidentRef.current);
        };

        map.on("styleimagemissing", (event: { id?: string }) => {
          if (event.id) {
            registerBadgeIcon(map, event.id);
          }
        });

        map.on("style.load", setupLayers);

        map.on("load", () => {
          setupLayers();

          if (initialBoundsRef.current) {
            suppressNextMoveEndRef.current = true;
            map.fitBounds(initialBoundsRef.current, {
              padding: 0,
              duration: 0,
              maxZoom: 18
            });
            didInitialFitRef.current = true;
          } else if (featureCollectionRef.current.features.length > 0) {
            suppressNextMoveEndRef.current = true;
            fitToFeatures(map, featureCollectionRef.current.features, false);
            didInitialFitRef.current = true;
          }

          setMapReady(true);
        });

        // Tap/click handler for clusters, incident pins, and incident label text
        map.on("click", (event: { point: { x: number; y: number } }) => {
          // The selected balloon pin is a DOM marker that is hidden from Mapbox hit
          // testing. Taps on its visible balloon or label must keep the selection
          // instead of falling through to the empty-map close path.
          const selected = selectedIncidentRef.current;
          if (selected) {
            const selectedLng = Number(selected.longitude);
            const selectedLat = Number(selected.latitude);
            if (hasMappableCoordinates(selectedLng, selectedLat)) {
              const [balloonBox, labelBox] = getSelectedExclusionBoxes(
                map.project([selectedLng, selectedLat]),
                formatIncidentMapLabel(selected)
              );
              if (isPointInBox(event.point, balloonBox) || isPointInBox(event.point, labelBox)) {
                return;
              }
            }
          }

          const interactiveLayers = [POINT_LAYER_ID, POINT_LABEL_LAYER_ID, CLUSTER_LAYER_ID].filter(
            (id) => Boolean(map.getLayer(id))
          );

          // Check direct hit under cursor first (so clicking directly on a label selects that exact incident)
          const directBbox: [[number, number], [number, number]] = [
            [event.point.x - 2, event.point.y - 2],
            [event.point.x + 2, event.point.y + 2]
          ];
          const directHits = map.queryRenderedFeatures(directBbox, {
            layers: interactiveLayers
          });

          let closest = directHits[0];

          if (!closest) {
            const bbox: [[number, number], [number, number]] = [
              [event.point.x - HIT_RADIUS_PX, event.point.y - HIT_RADIUS_PX],
              [event.point.x + HIT_RADIUS_PX, event.point.y + HIT_RADIUS_PX]
            ];

            const hits = map.queryRenderedFeatures(bbox, {
              layers: interactiveLayers
            });

            if (hits.length === 0) {
              onSelectIncidentRef.current?.(null);
              return;
            }

            // Pick the hit whose projected center is closest to the tap point
            // (queryRenderedFeatures returns render order, not distance order)
            closest = hits[0];
            let closestDistSq = Infinity;

            for (const hit of hits) {
              const coords = hit.geometry?.coordinates;
              if (!coords) continue;
              const projected = map.project(coords);
              const dx = projected.x - event.point.x;
              const dy = projected.y - event.point.y;
              const distSq = dx * dx + dy * dy;
              if (distSq < closestDistSq) {
                closestDistSq = distSq;
                closest = hit;
              }
            }
          }

          if (!closest) {
            onSelectIncidentRef.current?.(null);
            return;
          }

          if (closest.layer?.id === CLUSTER_LAYER_ID) {
            const clusterId = Number(closest.properties?.cluster_id);
            const coords = closest.geometry?.coordinates;
            const source = map.getSource(INCIDENTS_SOURCE_ID);
            if (!Number.isFinite(clusterId) || !coords || !source) return;

            source.getClusterExpansionZoom(clusterId, (err, zoom) => {
              if (err || zoom == null) return;
              map.easeTo({
                center: coords,
                zoom: Math.min(zoom + 0.5, 15),
                duration: prefersReducedMotion() ? 0 : 360
              });
            });
            return;
          }

          if (closest.layer?.id === POINT_LAYER_ID || closest.layer?.id === POINT_LABEL_LAYER_ID) {
            const incidentId = Number(closest.properties?.id);
            const incident = incidentsByIdRef.current.get(incidentId) ?? null;
            onSelectIncidentRef.current?.(incident);
          }
        });

        map.on("mousemove", (event: { point: { x: number; y: number } }) => {
          const bbox: [[number, number], [number, number]] = [
            [event.point.x - 10, event.point.y - 10],
            [event.point.x + 10, event.point.y + 10]
          ];
          const hits = map.queryRenderedFeatures(bbox, {
            layers: [POINT_LAYER_ID, POINT_LABEL_LAYER_ID, CLUSTER_LAYER_ID].filter((id) =>
              Boolean(map.getLayer(id))
            )
          });
          map.getCanvas().style.cursor = hits.length > 0 ? "pointer" : "";
        });

        map.on("idle", () => {
          if (selectedIncidentRef.current) {
            syncHiddenClusterRef.current(map, selectedIncidentRef.current);
          }
        });

        map.on("zoomend", () => {
          if (selectedIncidentRef.current) {
            syncHiddenClusterRef.current(map, selectedIncidentRef.current);
          }
        });

        map.on("dragstart", () => {
          onMapInteractRef.current?.();
        });

        map.on("rotate", () => {
          setMapBearing(map.getBearing());
        });

        map.on("pitch", () => {
          setMapPitch(map.getPitch());
        });

        map.on("movestart", () => {
          if (moveEndTimerRef.current) {
            clearTimeout(moveEndTimerRef.current);
            moveEndTimerRef.current = null;
          }
        });

        map.on("moveend", () => {
          if (suppressNextMoveEndRef.current) {
            suppressNextMoveEndRef.current = false;
            return;
          }

          if (moveEndTimerRef.current) {
            clearTimeout(moveEndTimerRef.current);
          }

          moveEndTimerRef.current = setTimeout(() => {
            moveEndTimerRef.current = null;
            const bounds = map.getBounds();
            const nextViewport = boundsToViewport({
              north: bounds.getNorth(),
              south: bounds.getSouth(),
              east: bounds.getEast(),
              west: bounds.getWest()
            });
            const nextBounds = viewportToBounds(nextViewport.center, nextViewport.span);

            // Skip refetch if the previous query already returned all incidents (< page cap)
            // and the new viewport is strictly inside the already-fetched bounds (or unbounded query)
            const prevBounds = lastQueriedBoundsRef.current;
            if (nextBounds && fetchedCountRef.current < INCIDENTS_PAGE_SIZE) {
              if (!prevBounds || isContainedInBounds(nextBounds, prevBounds)) {
                return;
              }
            }

            // Skip if quantized center/span haven't changed
            if (
              lastViewportRef.current.center === nextViewport.center &&
              lastViewportRef.current.span === nextViewport.span
            ) {
              return;
            }

            void navigate({
              search: (prev) => ({
                ...prev,
                center: nextViewport.center,
                span: nextViewport.span
              }),
              replace: true,
              resetScroll: false
            });
          }, MOVEEND_DEBOUNCE_MS);
        });

        const resizeObserver = new ResizeObserver(() => {
          map.resize();
        });
        resizeObserver.observe(mapContainerRef.current);

        return () => {
          resizeObserver.disconnect();
        };
      } catch {
        if (!cancelled) {
          setMapError("No se pudo cargar el mapa.");
        }
      }
    };

    let cleanupObserver: (() => void) | undefined;
    void initializeMap().then((cleanup) => {
      cleanupObserver = cleanup;
    });

    return () => {
      cancelled = true;
      if (moveEndTimerRef.current) {
        clearTimeout(moveEndTimerRef.current);
        moveEndTimerRef.current = null;
      }
      cleanupObserver?.();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [navigate]);

  // Sync incident GeoJSON source when query data updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    // Register any new type icons before updating the GeoJSON data
    for (const feature of featureCollection.features) {
      registerBadgeIcon(map, feature.properties.iconId);
    }

    const source = map.getSource(INCIDENTS_SOURCE_ID);
    if (source) {
      source.setData(featureCollection);
    } else {
      ensureIncidentLayers(
        map,
        featureCollection,
        hoveredIncidentIdRef.current,
        selectedIncidentIdRef.current,
        styleModeRef.current,
        userCoordsRef.current
      );
    }

    if (!hasSearchBounds && !didInitialFitRef.current && featureCollection.features.length > 0) {
      suppressNextMoveEndRef.current = true;
      fitToFeatures(map, featureCollection.features, true);
      didInitialFitRef.current = true;
    }
  }, [featureCollection, hasSearchBounds]);

  const handleToggleStyle = () => {
    const next: MapStyleMode = styleMode === "standard" ? "satellite" : "standard";
    styleModeRef.current = next;
    setStyleMode(next);
    mapRef.current?.setStyle(MAP_STYLE_URLS[next]);
    void navigate({
      search: (prev) => ({
        ...prev,
        map: next === "satellite" ? "satellite" : undefined
      }),
      replace: true,
      resetScroll: false
    });
  };

  const handleResetNorth = () => {
    mapRef.current?.easeTo({
      bearing: 0,
      pitch: 0,
      duration: prefersReducedMotion() ? 0 : 320
    });
  };

  const handleLocateMe = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice("Geolocalización no disponible");
      window.setTimeout(() => setLocationNotice(null), 2500);
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const coords: [number, number] = [position.coords.longitude, position.coords.latitude];
        userCoordsRef.current = coords;

        const map = mapRef.current;
        if (map) {
          map.getSource(USER_LOCATION_SOURCE_ID)?.setData({
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                geometry: { type: "Point", coordinates: coords },
                properties: {}
              }
            ]
          });
          map.easeTo({
            center: coords,
            zoom: 13,
            duration: prefersReducedMotion() ? 0 : 500
          });
        }
      },
      () => {
        setLocating(false);
        setLocationNotice("No se pudo obtener tu ubicación");
        window.setTimeout(() => setLocationNotice(null), 2500);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const showDynamicCompass = Math.abs(mapBearing) > 1 || mapPitch > 1;
  const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

  if (!mapboxToken) {
    return (
      <div
        className={cn("flex size-full min-h-0 items-center justify-center bg-muted/20", className)}>
        <p className="text-sm text-muted-foreground">
          Configura <code>VITE_MAPBOX_TOKEN</code> para ver el mapa.
        </p>
      </div>
    );
  }

  return (
    <div className={cn("relative size-full min-h-0 overflow-hidden bg-muted/20", className)}>
      <div
        ref={mapContainerRef}
        className="size-full"
      />

      {!mapReady && !mapError && <Skeleton className="absolute inset-0 rounded-none" />}

      {mapError && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 p-4 text-center">
          <p className="text-sm text-muted-foreground">{mapError}</p>
        </div>
      )}

      {/* Apple Maps-style floating top-right control stack (mobile & desktop) */}
      <div className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-20 flex flex-col gap-2 sm:top-[6.25rem] sm:right-2.5">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150">
          <button
            type="button"
            onClick={handleToggleStyle}
            aria-label={
              styleMode === "standard" ? "Cambiar a vista satélite" : "Cambiar a mapa estándar"
            }
            title={styleMode === "standard" ? "Vista satélite" : "Mapa estándar"}
            className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center text-foreground transition-colors hover:bg-accent/70 active:bg-accent sm:size-9">
            {styleMode === "standard" ? (
              <GlobeHemisphereWestIcon className="size-4.5" />
            ) : (
              <MapTrifoldIcon className="size-4.5 text-primary" />
            )}
          </button>

          <div className="h-px bg-border/60" />

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            aria-label="Centrar en mi ubicación"
            title="Mi ubicación"
            className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center text-foreground transition-colors hover:bg-accent/70 active:bg-accent disabled:opacity-60 sm:size-9">
            <NavigationArrowIcon
              className={cn("size-4.5", locating && "animate-pulse text-primary")}
              weight={userCoordsRef.current ? "fill" : "regular"}
            />
          </button>
        </div>

        {showDynamicCompass && (
          <button
            type="button"
            onClick={handleResetNorth}
            aria-label="Restablecer orientación al norte"
            title="Restablecer norte"
            className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 transition-colors hover:bg-accent/70 sm:size-9">
            <CompassIcon
              className="size-5 text-primary"
              style={{ transform: `rotate(${-mapBearing}deg)` }}
            />
          </button>
        )}
      </div>

      {/* Top-center status & error pills — never hidden behind desktop sidebar or mobile sheet */}
      {(isPending || locationNotice) && mapReady && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-border/80 bg-card/90 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl sm:top-4">
          {locationNotice ?? "Actualizando incidentes..."}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-destructive/40 bg-card/95 px-4 py-1.5 text-xs font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl sm:top-4">
          No se pudieron cargar los incidentes.
        </div>
      )}

      {selectedMarkerEl &&
        selectedIncident &&
        createPortal(
          <SelectedMapPin
            incident={selectedIncident}
            isDarkMap={styleMode === "satellite"}
          />,
          selectedMarkerEl
        )}
    </div>
  );
}
