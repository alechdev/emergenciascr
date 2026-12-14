export const MAPBOX_SCRIPT_ID = "mapbox-gl-script";
export const MAPBOX_CSS_ID = "mapbox-gl-css";
export const MAPBOX_SCRIPT_SRC = "https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.js";
export const MAPBOX_CSS_HREF = "https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.css";

export const DEFAULT_CENTER: [number, number] = [-84.1, 9.93];
export const DEFAULT_ZOOM = 7;
export const MIN_ZOOM = 5;
export const DEFAULT_BEARING = 0;
export const COSTA_RICA_BOUNDS: [number, number, number, number] = [-89.5, 5.0, -79.0, 14.0];

export type MapboxGeoJSONSource = {
  setData: (data: Record<string, unknown>) => void;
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

export type MapboxQueryFeature = {
  layer?: { id?: string };
  geometry?: { type?: string; coordinates?: [number, number] };
  properties?: Record<string, unknown>;
};

export type MapboxMarker = {
  setLngLat: (lngLat: [number, number]) => MapboxMarker;
  addTo: (map: MapboxMap) => MapboxMarker;
  remove: () => void;
};

export type MapboxMap = {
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
  getCenter: () => { lng: number; lat: number };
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
  setTerrain: (terrain: { source: string; exaggeration: number } | null) => void;
  updateImage: (id: string, image: ImageData) => void;
};

export type MapboxNamespace = {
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

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function ensureMapboxCss() {
  if (document.getElementById(MAPBOX_CSS_ID)) return;
  const link = document.createElement("link");
  link.id = MAPBOX_CSS_ID;
  link.rel = "stylesheet";
  link.href = MAPBOX_CSS_HREF;
  document.head.appendChild(link);
}

export function loadMapboxScript(): Promise<MapboxNamespace> {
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

export async function loadMapbox(mapboxToken: string): Promise<MapboxNamespace> {
  ensureMapboxCss();
  const mapboxgl = await loadMapboxScript();
  mapboxgl.accessToken = mapboxToken;
  return mapboxgl;
}
