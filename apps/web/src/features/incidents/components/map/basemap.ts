import type { MapboxMap } from "./mapbox";
import type { MapStyleMode } from "@/features/incidents/lib/map-viewport";

export const MAP_STYLE_URLS: Record<MapStyleMode, string> = {
  standard: "mapbox://styles/mapbox/standard",
  satellite: "mapbox://styles/mapbox/standard-satellite"
};

export const BASEMAP_LABEL_CONFIG = {
  font: "Inter",
  showPointOfInterestLabels: false,
  showTransitLabels: false,
  showLandmarkIcons: false
} as const;

// Always keep the basemap in light mode (even when UI is dark mode) for maximum map readability
export const BASEMAP_LIGHT_CONFIG = {
  lightPreset: "day",
  theme: "default",
  show3dObjects: false
} as const;

export function shouldEnableTerrain(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(pointer: coarse)").matches) return false;
  return window.innerWidth >= 640;
}

export function applyBasemapConfig(map: MapboxMap, styleMode: MapStyleMode) {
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
    map.setConfigProperty("basemap", "show3dObjects", false);
    map.setConfigProperty("basemap", "lightPreset", BASEMAP_LIGHT_CONFIG.lightPreset);
    map.setConfigProperty("basemap", "theme", BASEMAP_LIGHT_CONFIG.theme);
  } catch {
    // Ignore while style is transitioning
  }
}
