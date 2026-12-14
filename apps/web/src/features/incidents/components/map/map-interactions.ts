import { formatIncidentMapLabel } from "@/features/incidents/components/selected-map-pin";

import { getSelectedExclusionBoxes, HIT_RADIUS_PX, isPointInBox } from "./geometry";
import { hasMappableCoordinates } from "./incident-geo";
import {
  CLUSTER_LAYER_ID,
  INCIDENTS_SOURCE_ID,
  POINT_LABEL_LAYER_ID,
  POINT_LAYER_ID
} from "./incident-layers";
import { prefersReducedMotion } from "./mapbox";

import type { MapboxMap } from "./mapbox";
import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

export function handleMapClick({
  map,
  point,
  selectedIncident,
  incidentsById,
  onSelectIncident
}: {
  map: MapboxMap;
  point: { x: number; y: number };
  selectedIncident: IncidentListItem | null;
  incidentsById: Map<number, IncidentListItem>;
  onSelectIncident?: (incident: IncidentListItem | null) => void;
}) {
  // The selected balloon pin is a DOM marker that is hidden from Mapbox hit
  // testing. Taps on its visible balloon or label must keep the selection
  // instead of falling through to the empty-map close path.
  if (selectedIncident) {
    const selectedLng = Number(selectedIncident.longitude);
    const selectedLat = Number(selectedIncident.latitude);
    if (hasMappableCoordinates(selectedLng, selectedLat)) {
      const [balloonBox, labelBox] = getSelectedExclusionBoxes(
        map.project([selectedLng, selectedLat]),
        formatIncidentMapLabel(selectedIncident)
      );
      if (isPointInBox(point, balloonBox) || isPointInBox(point, labelBox)) {
        return;
      }
    }
  }

  const interactiveLayers = [POINT_LAYER_ID, POINT_LABEL_LAYER_ID, CLUSTER_LAYER_ID].filter((id) =>
    Boolean(map.getLayer(id))
  );

  // Check direct hit under cursor first (so clicking directly on a label selects that exact incident)
  const directBbox: [[number, number], [number, number]] = [
    [point.x - 2, point.y - 2],
    [point.x + 2, point.y + 2]
  ];
  const directHits = map.queryRenderedFeatures(directBbox, {
    layers: interactiveLayers
  });

  let closest = directHits[0];

  if (!closest) {
    const bbox: [[number, number], [number, number]] = [
      [point.x - HIT_RADIUS_PX, point.y - HIT_RADIUS_PX],
      [point.x + HIT_RADIUS_PX, point.y + HIT_RADIUS_PX]
    ];

    const hits = map.queryRenderedFeatures(bbox, {
      layers: interactiveLayers
    });

    if (hits.length === 0) {
      onSelectIncident?.(null);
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
      const dx = projected.x - point.x;
      const dy = projected.y - point.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < closestDistSq) {
        closestDistSq = distSq;
        closest = hit;
      }
    }
  }

  if (!closest) {
    onSelectIncident?.(null);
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
    const incident = incidentsById.get(incidentId) ?? null;
    onSelectIncident?.(incident);
  }
}

export function handleMapMouseMove({
  map,
  point
}: {
  map: MapboxMap;
  point: { x: number; y: number };
}) {
  const bbox: [[number, number], [number, number]] = [
    [point.x - 10, point.y - 10],
    [point.x + 10, point.y + 10]
  ];
  const hits = map.queryRenderedFeatures(bbox, {
    layers: [POINT_LAYER_ID, POINT_LABEL_LAYER_ID, CLUSTER_LAYER_ID].filter((id) =>
      Boolean(map.getLayer(id))
    )
  });
  map.getCanvas().style.cursor = hits.length > 0 ? "pointer" : "";
}
