import { useEffect, useRef } from "react";

import { formatIncidentMapLabel } from "@/features/incidents/components/selected-map-pin";

import { circleIntersectsBox, getSelectedExclusionBoxes } from "./geometry";
import { hasMappableCoordinates } from "./incident-geo";
import {
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  INCIDENTS_SOURCE_ID,
  POINT_HALO_LAYER_ID,
  POINT_LABEL_LAYER_ID,
  POINT_LAYER_ID
} from "./incident-layers";

import type { IncidentFeatureCollection } from "./incident-geo";
import type { MapboxMap, MapboxQueryFeature } from "./mapbox";
import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";
import type { RefObject } from "react";

type FilterCache = {
  point: string | null;
  label: string | null;
  halo: string | null;
  cluster: string | null;
};

type HiddenSync = (
  map: MapboxMap,
  incident: IncidentListItem | null,
  options?: { force?: boolean }
) => void;

export function useSelectedIncidentHiding({
  mapRef,
  mapReady,
  selectedIncident,
  highlightedIncidentId,
  featureCollection
}: {
  mapRef: RefObject<MapboxMap | null>;
  mapReady: boolean;
  selectedIncident: IncidentListItem | null;
  highlightedIncidentId: number | null;
  featureCollection: IncidentFeatureCollection;
}) {
  const selectedIncidentId = selectedIncident?.id ?? null;
  const selectedIncidentRef = useRef<IncidentListItem | null>(selectedIncident);
  const selectedIncidentIdRef = useRef<number | null>(selectedIncidentId);
  const hoveredIncidentIdRef = useRef<number | null>(highlightedIncidentId);
  const featureCollectionRef = useRef(featureCollection);
  const featureDataVersionRef = useRef(0);
  const idleResyncPendingRef = useRef(false);
  const lastHiddenSyncKeyRef = useRef<string | null>(null);
  const clusterCheckSeqRef = useRef(0);
  const filterCacheRef = useRef<FilterCache>({
    point: null,
    label: null,
    halo: null,
    cluster: null
  });

  useEffect(() => {
    featureCollectionRef.current = featureCollection;
    featureDataVersionRef.current += 1;
    idleResyncPendingRef.current = true;
  }, [featureCollection]);

  const applyClusterFilter = (map: MapboxMap, hiddenClusterIds: number[]) => {
    const ids = Array.from(new Set(hiddenClusterIds)).sort((a, b) => a - b);
    const cacheKey = ids.join(",");
    if (filterCacheRef.current.cluster === cacheKey) return;

    const filter =
      ids.length > 0
        ? ["all", ["has", "point_count"], ["!", ["in", ["get", "cluster_id"], ["literal", ids]]]]
        : ["has", "point_count"];
    try {
      if (map.getLayer(CLUSTER_LAYER_ID)) {
        map.setFilter(CLUSTER_LAYER_ID, filter);
        filterCacheRef.current.cluster = cacheKey;
      }
      if (map.getLayer(CLUSTER_COUNT_LAYER_ID)) {
        map.setFilter(CLUSTER_COUNT_LAYER_ID, filter);
        filterCacheRef.current.cluster = cacheKey;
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
    const ids = Array.from(new Set(hiddenPointIds)).sort((a, b) => a - b);
    const pointKey = ids.join(",");
    const haloKey = `${hoveredId ?? -1}|${pointKey}`;
    if (
      filterCacheRef.current.point === pointKey &&
      filterCacheRef.current.label === pointKey &&
      filterCacheRef.current.halo === haloKey
    ) {
      return;
    }

    const pointFilter =
      ids.length > 0
        ? ["all", ["!", ["has", "point_count"]], ["!", ["in", ["get", "id"], ["literal", ids]]]]
        : ["!", ["has", "point_count"]];

    const haloFilter =
      ids.length > 0
        ? [
            "all",
            ["!", ["has", "point_count"]],
            ["==", ["get", "id"], hoveredId ?? -1],
            ["!", ["in", ["get", "id"], ["literal", ids]]]
          ]
        : ["all", ["!", ["has", "point_count"]], ["==", ["get", "id"], hoveredId ?? -1]];

    try {
      if (map.getLayer(POINT_HALO_LAYER_ID) && filterCacheRef.current.halo !== haloKey) {
        map.setFilter(POINT_HALO_LAYER_ID, haloFilter);
        filterCacheRef.current.halo = haloKey;
      }
      if (map.getLayer(POINT_LAYER_ID) && filterCacheRef.current.point !== pointKey) {
        map.setFilter(POINT_LAYER_ID, pointFilter);
        filterCacheRef.current.point = pointKey;
      }
      if (map.getLayer(POINT_LABEL_LAYER_ID) && filterCacheRef.current.label !== pointKey) {
        map.setFilter(POINT_LABEL_LAYER_ID, pointFilter);
        filterCacheRef.current.label = pointKey;
      }
    } catch {
      // Ignore while style is reloading
    }
  };

  const syncHiddenClusterRef = useRef<HiddenSync>(() => {});
  syncHiddenClusterRef.current = (map, incident, options) => {
    const center = map.getCenter();
    const incidentKey = incident
      ? `${incident.id}:${Number(incident.longitude)}:${Number(incident.latitude)}:${formatIncidentMapLabel(incident)}`
      : "none";
    const syncKey = [
      Math.round(center.lng * 1e5),
      Math.round(center.lat * 1e5),
      Math.round(map.getZoom() * 100),
      Math.round(map.getBearing() * 10),
      Math.round(map.getPitch() * 10),
      hoveredIncidentIdRef.current ?? "none",
      incidentKey,
      featureDataVersionRef.current
    ].join("|");

    if (!options?.force && lastHiddenSyncKeyRef.current === syncKey) return;
    lastHiddenSyncKeyRef.current = syncKey;

    const seq = ++clusterCheckSeqRef.current;

    if (!incident) {
      idleResyncPendingRef.current = false;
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

    const extraHiddenClusterIds = new Set<number>();
    const checkCandidate = (index: number) => {
      if (clusterCheckSeqRef.current !== seq) return;
      const candidate = candidates[index];
      if (!candidate) return;

      source.getClusterLeaves(candidate.clusterId, candidate.pointCount, 0, (err, leaves) => {
        if (clusterCheckSeqRef.current !== seq) return;
        if (!err && leaves?.some((leaf) => Number(leaf.properties?.id) === incident.id)) {
          extraHiddenClusterIds.add(candidate.clusterId);
          applyClusterFilter(map, [...baseHidden, ...extraHiddenClusterIds]);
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
  }, [mapRef, mapReady, highlightedIncidentId, selectedIncident, selectedIncidentId]);

  const syncHiddenClusterRefWrapper = useRef<HiddenSync>((map, incident, options) => {
    syncHiddenClusterRef.current(map, incident, options);
  }).current;

  const resetForStyleReload = () => {
    filterCacheRef.current = {
      point: null,
      label: null,
      halo: null,
      cluster: null
    };
    lastHiddenSyncKeyRef.current = null;
    idleResyncPendingRef.current = true;
  };

  const handleIdle = (map: MapboxMap) => {
    const incident = selectedIncidentRef.current;
    if (!incident) {
      idleResyncPendingRef.current = false;
      return;
    }

    const force = idleResyncPendingRef.current;
    idleResyncPendingRef.current = false;
    syncHiddenClusterRef.current(map, incident, { force });
  };

  const handleZoomEnd = (map: MapboxMap) => {
    if (!selectedIncidentRef.current) return;
    idleResyncPendingRef.current = true;
    syncHiddenClusterRef.current(map, selectedIncidentRef.current);
  };

  return {
    selectedIncidentRef,
    selectedIncidentIdRef,
    hoveredIncidentIdRef,
    featureCollectionRef,
    syncHiddenCluster: syncHiddenClusterRefWrapper,
    resetForStyleReload,
    handleIdle,
    handleZoomEnd
  };
}
