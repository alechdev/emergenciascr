import { useEffect, useMemo, useRef } from "react";

import {
  boundsToViewport,
  viewportToBounds,
  type MapBounds
} from "@/features/incidents/lib/map-viewport";
import { INCIDENTS_PAGE_SIZE } from "@/features/incidents/lib/query-options";

import { isContainedInBounds } from "./geometry";

import type { MapboxMap } from "./mapbox";
import type { RefObject } from "react";

const MOVEEND_DEBOUNCE_MS = 300;

export function useMapViewportSync({
  searchCenter,
  searchSpan,
  hasData,
  isPlaceholderData,
  incidentCount,
  suppressNextMoveEndRef,
  onViewportChange
}: {
  searchCenter?: string;
  searchSpan?: string;
  hasData: boolean;
  isPlaceholderData: boolean;
  incidentCount: number;
  suppressNextMoveEndRef: RefObject<boolean>;
  onViewportChange: (viewport: { center: string; span: string }) => void;
}) {
  const searchBounds = useMemo(
    () => viewportToBounds(searchCenter, searchSpan),
    [searchCenter, searchSpan]
  );
  const lastQueriedBoundsRef = useRef<MapBounds | null>(searchBounds);
  const lastViewportRef = useRef<{ center?: string; span?: string }>({
    center: searchCenter,
    span: searchSpan
  });
  const fetchedCountRef = useRef<number>(INCIDENTS_PAGE_SIZE);
  const moveEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  useEffect(() => {
    lastViewportRef.current = { center: searchCenter, span: searchSpan };
  }, [searchCenter, searchSpan]);

  // `keepPreviousData` leaves the previous page on screen while the new viewport query
  // is in flight. Only record bounds/count once the data belongs to the current query,
  // otherwise a fast second pan can be skipped as if this viewport were already fetched.
  useEffect(() => {
    if (isPlaceholderData || !hasData) return;
    fetchedCountRef.current = incidentCount;
    lastQueriedBoundsRef.current = searchBounds;
  }, [hasData, incidentCount, isPlaceholderData, searchBounds]);

  const clearMoveEndTimer = () => {
    if (moveEndTimerRef.current) {
      clearTimeout(moveEndTimerRef.current);
      moveEndTimerRef.current = null;
    }
  };

  const handleMoveStart = () => {
    clearMoveEndTimer();
  };

  const handleMoveEnd = (map: MapboxMap) => {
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

      onViewportChangeRef.current(nextViewport);
    }, MOVEEND_DEBOUNCE_MS);
  };

  return {
    searchBounds,
    handleMoveStart,
    handleMoveEnd,
    clearMoveEndTimer
  };
}
