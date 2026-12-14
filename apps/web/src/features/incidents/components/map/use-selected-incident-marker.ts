import { useEffect, useRef, useState } from "react";

import { hasMappableCoordinates } from "./incident-geo";
import { prefersReducedMotion } from "./mapbox";

import type { MapboxMap, MapboxMarker } from "./mapbox";
import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";
import type { RefObject } from "react";

export function useSelectedIncidentMarker({
  mapRef,
  mapReady,
  selectedIncident,
  suppressNextMoveEndRef
}: {
  mapRef: RefObject<MapboxMap | null>;
  mapReady: boolean;
  selectedIncident: IncidentListItem | null;
  suppressNextMoveEndRef: RefObject<boolean>;
}) {
  const selectedMarkerRef = useRef<MapboxMarker | null>(null);
  const lastFocusedIncidentIdRef = useRef<number | null>(null);
  const [selectedMarkerEl, setSelectedMarkerEl] = useState<HTMLDivElement | null>(null);

  // Viewport refetches rebuild every incident object, so the marker and focus effects must key
  // on the selected id/coordinates instead of the incident reference: otherwise a background
  // data refresh re-creates the marker (replaying its animation) and yanks the map back.
  const selectedIncidentId = selectedIncident?.id ?? null;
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
  }, [
    mapRef,
    mapReady,
    selectedIncidentId,
    selectedIncidentLng,
    selectedIncidentLat,
    suppressNextMoveEndRef
  ]);

  return selectedMarkerEl;
}
