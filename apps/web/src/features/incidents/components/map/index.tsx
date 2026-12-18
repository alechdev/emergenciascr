import { useEffect, useMemo, useRef, useState } from "react";

import { parseMapCenter } from "@/features/incidents/lib/map-viewport";
import { useIncidentsQuery } from "@/features/incidents/lib/query-options";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { cn } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import { registerBadgeIcon } from "./badge-icons";
import {
  applyBasemapConfig,
  BASEMAP_LABEL_CONFIG,
  BASEMAP_LIGHT_CONFIG,
  MAP_STYLE_URLS
} from "./basemap";
import { fitToFeatures, toFeatureCollection } from "./incident-geo";
import {
  ensureIncidentLayers,
  INCIDENTS_SOURCE_ID,
  USER_LOCATION_SOURCE_ID
} from "./incident-layers";
import { MapControls, MapStatusNotices } from "./map-controls";
import { handleMapClick, handleMapMouseMove } from "./map-interactions";
import {
  COSTA_RICA_BOUNDS,
  DEFAULT_BEARING,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  loadMapbox,
  MIN_ZOOM,
  prefersReducedMotion,
  type MapboxMap
} from "./mapbox";
import { SelectedIncidentMarkerPortal } from "./selected-incident-marker-portal";
import { useMapViewportSync } from "./use-map-viewport-sync";
import { useSelectedIncidentHiding } from "./use-selected-incident-hiding";
import { useSelectedIncidentMarker } from "./use-selected-incident-marker";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";
import type { MapStyleMode } from "@/features/incidents/lib/map-viewport";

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

  const initialStyleMode: MapStyleMode = search.map === "satellite" ? "satellite" : "standard";
  const [styleMode, setStyleMode] = useState<MapStyleMode>(initialStyleMode);
  const styleModeRef = useRef<MapStyleMode>(styleMode);
  const [mapBearing, setMapBearing] = useState(0);
  const [mapPitch, setMapPitch] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const userCoordsRef = useRef<[number, number] | null>(null);

  const incidents = data?.data ?? [];
  const incidentsById = useMemo(() => {
    const map = new Map<number, IncidentListItem>();
    for (const item of incidents) {
      map.set(item.id, item);
    }
    return map;
  }, [incidents]);
  const incidentsByIdRef = useRef(incidentsById);

  const isDarkMap = styleMode === "satellite";
  const featureCollection = useMemo(
    () => toFeatureCollection(incidents, isDarkMap),
    [incidents, isDarkMap]
  );

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const { searchBounds, handleMoveStart, handleMoveEnd, clearMoveEndTimer } = useMapViewportSync({
    searchCenter: search.center,
    searchSpan: search.span,
    hasData: data != null,
    isPlaceholderData,
    incidentCount: incidents.length,
    suppressNextMoveEndRef,
    onViewportChange: (viewport) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          center: viewport.center,
          span: viewport.span
        }),
        replace: true,
        resetScroll: false
      });
    }
  });

  const {
    selectedIncidentRef,
    selectedIncidentIdRef,
    hoveredIncidentIdRef,
    featureCollectionRef,
    syncHiddenCluster,
    resetForStyleReload,
    handleIdle,
    handleZoomEnd
  } = useSelectedIncidentHiding({
    mapRef,
    mapReady,
    selectedIncident,
    highlightedIncidentId,
    featureCollection
  });

  const selectedMarkerEl = useSelectedIncidentMarker({
    mapRef,
    mapReady,
    selectedIncident,
    suppressNextMoveEndRef
  });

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

  useEffect(() => {
    onSelectIncidentRef.current = onSelectIncident;
    onMapInteractRef.current = onMapInteract;
  }, [onSelectIncident, onMapInteract]);

  useEffect(() => {
    incidentsByIdRef.current = incidentsById;
  }, [incidentsById]);

  // Sync map style if `map` search param changes externally (e.g. browser back/forward)
  useEffect(() => {
    const nextStyle: MapStyleMode = search.map === "satellite" ? "satellite" : "standard";
    if (nextStyle === styleModeRef.current) return;
    styleModeRef.current = nextStyle;
    setStyleMode(nextStyle);
    mapRef.current?.setStyle(MAP_STYLE_URLS[nextStyle]);
  }, [search.map]);

  useEffect(() => {
    const mapboxToken = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
    if (!mapboxToken || !mapContainerRef.current) return;

    let cancelled = false;

    const initializeMap = async () => {
      try {
        const mapboxgl = await loadMapbox(mapboxToken);
        if (cancelled || !mapContainerRef.current) return;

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
          maxBounds: COSTA_RICA_BOUNDS,
          projection: "mercator",
          renderWorldCopies: false
        });

        // Desktop-only zoom buttons (hidden on mobile via CSS); custom compass lives in our map control stack
        map.addControl(
          new mapboxgl.NavigationControl({ showCompass: false, showZoom: true }),
          "top-right"
        );
        map.addControl(new mapboxgl.ScaleControl({ maxWidth: 96, unit: "metric" }), "bottom-right");

        mapRef.current = map;

        const setupLayers = () => {
          resetForStyleReload();
          applyBasemapConfig(map, styleModeRef.current);
          ensureIncidentLayers(
            map,
            featureCollectionRef.current,
            hoveredIncidentIdRef.current,
            selectedIncidentIdRef.current,
            styleModeRef.current,
            userCoordsRef.current
          );
          syncHiddenCluster(map, selectedIncidentRef.current);
        };

        map.on("styleimagemissing", (event: { id?: string }) => {
          if (event.id) {
            registerBadgeIcon(map, event.id);
          }
        });

        const applyInitialViewport = () => {
          if (didInitialFitRef.current) return;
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
        };

        map.on("style.load", () => {
          setupLayers();
          applyInitialViewport();
          // Reveal the canvas as soon as the style is ready so vector tiles render progressively
          // instead of hiding the map behind a full-screen skeleton until every tile finishes.
          setMapReady(true);
        });

        map.on("load", () => {
          if (!map.getSource(INCIDENTS_SOURCE_ID)) {
            setupLayers();
          }
          applyInitialViewport();
          setMapReady(true);
        });

        map.on("click", (event: { point: { x: number; y: number } }) => {
          handleMapClick({
            map,
            point: event.point,
            selectedIncident: selectedIncidentRef.current,
            incidentsById: incidentsByIdRef.current,
            onSelectIncident: onSelectIncidentRef.current
          });
        });

        map.on("mousemove", (event: { point: { x: number; y: number } }) => {
          handleMapMouseMove({ map, point: event.point });
        });

        map.on("idle", () => {
          handleIdle(map);
        });

        map.on("zoomend", () => {
          handleZoomEnd(map);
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
          handleMoveStart();
        });

        map.on("moveend", () => {
          handleMoveEnd(map);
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
      clearMoveEndTimer();
      cleanupObserver?.();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [navigate]);

  // Sync incident GeoJSON source when query data updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const source = map.getSource(INCIDENTS_SOURCE_ID);
    if (!source) {
      if (map.isStyleLoaded()) {
        ensureIncidentLayers(
          map,
          featureCollection,
          hoveredIncidentIdRef.current,
          selectedIncidentIdRef.current,
          styleModeRef.current,
          userCoordsRef.current
        );
      }
      return;
    }

    // Register any new type icons before updating the GeoJSON data
    for (const feature of featureCollection.features) {
      registerBadgeIcon(map, feature.properties.iconId);
    }

    source.setData(featureCollection);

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

      <MapControls
        styleMode={styleMode}
        locating={locating}
        hasUserLocation={userCoordsRef.current != null}
        showDynamicCompass={showDynamicCompass}
        mapBearing={mapBearing}
        onToggleStyle={handleToggleStyle}
        onLocateMe={handleLocateMe}
        onResetNorth={handleResetNorth}
      />

      <MapStatusNotices
        mapReady={mapReady}
        isPending={isPending}
        locationNotice={locationNotice}
        isError={isError}
      />

      <SelectedIncidentMarkerPortal
        container={selectedMarkerEl}
        incident={selectedIncident}
        isDarkMap={styleMode === "satellite"}
      />
    </div>
  );
}
