import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import z from "zod";

import { IncidentsFeedRows } from "@/features/incidents/components/incidents-feed-rows";
import { IncidentsMap } from "@/features/incidents/components/map";
import { MAPBOX_CSS_HREF, MAPBOX_SCRIPT_SRC } from "@/features/incidents/components/map/mapbox";
import {
  MobileBottomSheet,
  type SheetSnap
} from "@/features/incidents/components/mobile-bottom-sheet";
import {
  IncidentsQuickChips,
  IncidentsSearchInput,
  IncidentsSummaryBar
} from "@/features/incidents/components/search/map-search-controls";
import {
  SelectedIncidentBody,
  SelectedIncidentCard,
  SelectedIncidentHeader
} from "@/features/incidents/components/selected-incident-card";
import { incidentListItemQueryOptions } from "@/features/incidents/functions/get-incident-list-item";
import { filterStationsQueryOptions } from "@/features/incidents/functions/list-filter-stations";
import { incidentTypesQueryOptions } from "@/features/incidents/functions/list-incident-types";
import { incidentsSortSchema } from "@/features/incidents/functions/list-incidents";
import {
  mapCenterSearchParam,
  mapSpanSearchParam,
  mapStyleSearchParam
} from "@/features/incidents/lib/map-viewport";
import {
  getIncidentsQueryOptions,
  INCIDENTS_PAGE_SIZE,
  useIncidentsCountQuery,
  useIncidentsQuery
} from "@/features/incidents/lib/query-options";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { buildCollectionPageJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

const title = "Incidentes — Emergencias CR";
const description =
  "Consulta el historial de incidentes atendidos por Bomberos de Costa Rica. Filtra por fecha, tipo y estación.";

const isoDateTimeSearchParam = z.iso.datetime({ offset: true }).optional().catch(undefined);

// The desktop panel and mobile sheet switch at Tailwind's `sm` breakpoint (640px).
// Selection behavior must match those layouts so a tablet never hides both.
const COMPACT_LAYOUT_MEDIA_QUERY = "(max-width: 639px)";

function useIsCompactLayout(): boolean {
  const [isCompactLayout, setIsCompactLayout] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(COMPACT_LAYOUT_MEDIA_QUERY).matches
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(COMPACT_LAYOUT_MEDIA_QUERY);
    const onChange = () => setIsCompactLayout(mediaQuery.matches);

    mediaQuery.addEventListener("change", onChange);
    setIsCompactLayout(mediaQuery.matches);

    return () => mediaQuery.removeEventListener("change", onChange);
  }, []);

  return isCompactLayout;
}

export const Route = createFileRoute("/_incidents/incidentes/")({
  validateSearch: z.object({
    sort: incidentsSortSchema.optional().catch("newest"),
    q: z.string().optional().catch(undefined),
    start: isoDateTimeSearchParam,
    end: isoDateTimeSearchParam,
    stations: z.array(z.string()).optional().catch(undefined),
    incidentCodes: z.array(z.string()).optional().catch(undefined),
    open: z.boolean().optional().catch(undefined),
    map: mapStyleSearchParam,
    center: mapCenterSearchParam,
    span: mapSpanSearchParam,
    incidente: z.coerce.number().int().positive().optional().catch(undefined)
  }),
  ssr: false,
  staleTime: Infinity,
  loaderDeps: ({ search }) => ({
    sort: search.sort,
    q: search.q,
    start: search.start,
    end: search.end,
    stations: search.stations,
    incidentCodes: search.incidentCodes,
    open: search.open,
    center: search.center,
    span: search.span
  }),
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchQuery(getIncidentsQueryOptions(deps));
    void context.queryClient.prefetchQuery(filterStationsQueryOptions());
    void context.queryClient.prefetchQuery(incidentTypesQueryOptions());
  },
  head: () => {
    const incidentsUrl = `${SITE_URL}/incidentes`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: incidentsUrl },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:url", content: incidentsUrl }
      ],
      links: [
        { rel: "canonical", href: incidentsUrl },
        { rel: "preconnect", href: "https://api.mapbox.com", crossOrigin: "anonymous" },
        { rel: "preload", as: "script", href: MAPBOX_SCRIPT_SRC },
        { rel: "preload", as: "style", href: MAPBOX_CSS_HREF }
      ]
    };
  },
  component: IncidentesPage
});

function IncidentesPage() {
  const { data: stations = [] } = useQuery(filterStationsQueryOptions());
  const { data: incidentTypes = [] } = useQuery(incidentTypesQueryOptions());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data, isPending, isFetching, isError } = useIncidentsQuery(search);
  const incidents = data?.data ?? [];
  const shouldFetchTotal = !isPending && incidents.length >= INCIDENTS_PAGE_SIZE;
  const { data: countData } = useIncidentsCountQuery(search, shouldFetchTotal);
  const totalCount = shouldFetchTotal ? (countData?.total ?? null) : null;
  const isCompactLayout = useIsCompactLayout();

  const [hoveredIncidentId, setHoveredIncidentId] = useState<number | null>(null);
  const [placeDrawerIncident, setPlaceDrawerIncident] = useState<IncidentListItem | null>(null);
  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileSnap, setMobileSnap] = useState<SheetSnap>("half");
  const [placeDragY, setPlaceDragY] = useState<number | null>(null);
  const [placePeekHeightPx, setPlacePeekHeightPx] = useState(196);
  const snapBeforeSearchRef = useRef<SheetSnap>("half");
  const placeOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedCacheRef = useRef<Map<number, IncidentListItem>>(new Map());
  const mobileSnapRef = useRef<SheetSnap>(mobileSnap);
  mobileSnapRef.current = mobileSnap;
  const prevSelectedIdRef = useRef<number | null>(null);

  const selectedIncidentFromList = useMemo(
    () =>
      search.incidente == null
        ? null
        : (incidents.find((item) => item.id === search.incidente) ?? null),
    [search.incidente, incidents]
  );

  // A deep link or reload can select an incident outside the current filtered page.
  // Fetch it by id so the Place Card still hydrates from the URL.
  const { data: fetchedSelectedIncident } = useQuery({
    ...incidentListItemQueryOptions(search.incidente ?? 0),
    enabled: search.incidente != null && selectedIncidentFromList == null,
    staleTime: 60_000
  });

  const selectedIncident = useMemo(() => {
    if (search.incidente == null) return null;

    const incident =
      selectedIncidentFromList ??
      fetchedSelectedIncident ??
      selectedCacheRef.current.get(search.incidente) ??
      null;

    if (incident) {
      selectedCacheRef.current.set(incident.id, incident);
    }

    return incident;
  }, [search.incidente, selectedIncidentFromList, fetchedSelectedIncident]);

  useEffect(() => {
    return () => {
      if (placeOpenTimerRef.current) clearTimeout(placeOpenTimerRef.current);
    };
  }, []);

  // Sync the Place Card drawer and mobile snap reactively with the URL `incidente` param
  // so browser Back/Forward works across selections, closes, and page navigations.
  useEffect(() => {
    const nextId = selectedIncident?.id ?? null;
    const prevId = prevSelectedIdRef.current;

    if (nextId === prevId) {
      if (selectedIncident) {
        setPlaceDrawerIncident(selectedIncident);
      }
      return;
    }

    prevSelectedIdRef.current = nextId;

    if (placeOpenTimerRef.current) {
      clearTimeout(placeOpenTimerRef.current);
      placeOpenTimerRef.current = null;
    }

    setPlaceDragY(null);

    if (!selectedIncident) {
      setPlaceDrawerIncident(null);
      if (isCompactLayout && prevId !== null) {
        setMobileSnap("half");
      }
      return;
    }

    if (!isCompactLayout) {
      setPlaceDrawerIncident(selectedIncident);
      setDesktopPanelOpen(true);
      return;
    }

    // On mobile: reset base drawer to medium (half) first; once it settles, slide the Place Card up from the bottom
    if (mobileSnapRef.current !== "half") {
      setPlaceDrawerIncident(null);
      setMobileSnap("half");
      placeOpenTimerRef.current = setTimeout(() => {
        setPlaceDrawerIncident(selectedIncident);
        placeOpenTimerRef.current = null;
      }, 230);
    } else {
      setPlaceDrawerIncident(selectedIncident);
    }
  }, [selectedIncident, isCompactLayout]);

  const handleClosePlaceCard = useCallback(() => {
    if (search.incidente == null) return;
    void navigate({
      search: (prev) => ({ ...prev, incidente: undefined }),
      replace: false,
      resetScroll: false
    });
  }, [navigate, search.incidente]);

  const handleSelectIncident = useCallback(
    (incident: IncidentListItem | null) => {
      if (!incident) {
        if (search.incidente == null) return;
        void navigate({
          search: (prev) => ({ ...prev, incidente: undefined }),
          replace: false,
          resetScroll: false
        });
        return;
      }

      selectedCacheRef.current.set(incident.id, incident);
      if (search.incidente === incident.id) return;

      void navigate({
        search: (prev) => ({ ...prev, incidente: incident.id }),
        replace: false,
        resetScroll: false
      });
    },
    [navigate, search.incidente]
  );

  // Panning the map collapses both drawers to peek only when an incident Place Card is open
  const handleMapInteract = useCallback(() => {
    if (!isCompactLayout || !placeDrawerIncident) return;
    if (mobileSnap !== "peek") {
      setMobileSnap("peek");
    }
  }, [isCompactLayout, placeDrawerIncident, mobileSnap]);

  const activeMobilePeekPx = placeDrawerIncident ? placePeekHeightPx : 180;

  return (
    <div
      style={{ "--mobile-sheet-peek": `${activeMobilePeekPx}px` } as React.CSSProperties}
      className="relative h-dvh w-full overflow-hidden overscroll-none sm:h-[calc(100dvh-var(--app-header-height))]">
      <JsonLdScript
        data={buildCollectionPageJsonLd({
          name: title,
          description,
          url: `${SITE_URL}/incidentes`
        })}
      />

      {/* Full-bleed map canvas */}
      <div className="absolute inset-0">
        <IncidentsMap
          highlightedIncidentId={hoveredIncidentId}
          selectedIncident={selectedIncident}
          onSelectIncident={handleSelectIncident}
          onMapInteract={handleMapInteract}
        />
      </div>

      {/* Desktop floating translucent sidebar panel */}
      {!isCompactLayout &&
        (desktopPanelOpen ? (
          <aside
            aria-label="Buscar y filtrar incidentes"
            className="absolute top-4 bottom-4 left-4 z-20 hidden w-[25rem] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.04] to-transparent shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 sm:flex">
            {selectedIncident ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <SelectedIncidentCard
                  incident={selectedIncident}
                  onClose={handleClosePlaceCard}
                />
              </div>
            ) : (
              <>
                <h1 className="sr-only">Incidentes</h1>
                <div className="flex shrink-0 flex-col gap-2.5 border-b border-border/60 p-3.5">
                  <div className="flex items-center gap-2">
                    <IncidentsSearchInput
                      stations={stations}
                      incidentTypes={incidentTypes}
                      className="min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setDesktopPanelOpen(false)}
                      aria-label="Ocultar panel de incidentes"
                      title="Ocultar panel"
                      className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/70 bg-card bg-linear-to-b from-white/[0.05] to-transparent text-muted-foreground shadow-(--shadow-tactile) transition-colors hover:bg-accent/70 hover:text-foreground active:shadow-(--shadow-tactile-pressed)">
                      <SidebarSimpleIcon className="size-4" />
                    </button>
                  </div>

                  <IncidentsQuickChips
                    stations={stations}
                    incidentTypes={incidentTypes}
                    variant="inline"
                    className="-mx-3.5 px-3.5"
                  />

                  <IncidentsSummaryBar
                    count={incidents.length}
                    totalCount={totalCount}
                    isPending={isPending}
                    isFetching={isFetching}
                  />
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <IncidentsFeedRows
                    incidents={incidents}
                    isPending={isPending}
                    isError={isError}
                    onIncidentHoverChange={setHoveredIncidentId}
                    onSelectIncident={handleSelectIncident}
                  />
                </div>
              </>
            )}
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopPanelOpen(true)}
            className="absolute top-4 left-4 z-20 hidden h-10 cursor-pointer items-center gap-2 rounded-full border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent px-4 text-sm font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 transition-colors hover:bg-card sm:inline-flex">
            <SidebarSimpleIcon className="size-4 text-muted-foreground" />
            <span>Incidentes ({incidents.length})</span>
          </button>
        ))}

      {isCompactLayout && (
        <>
          {/* Base mobile 3-snap drawer (search & results) */}
          <MobileBottomSheet
            snap={mobileSnap}
            onSnapChange={setMobileSnap}
            externalDragY={placeDragY}
            header={
              <div className="flex flex-col gap-2.5">
                <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight text-foreground">
                  Incidentes
                </h1>
                <IncidentsSearchInput
                  stations={stations}
                  incidentTypes={incidentTypes}
                  showMobileCancel
                  onFocusInput={() => {
                    snapBeforeSearchRef.current = mobileSnap;
                    if (mobileSnap === "peek") {
                      setMobileSnap("half");
                    }
                  }}
                  onCancelMobile={() => {
                    setMobileSnap(snapBeforeSearchRef.current);
                  }}
                />
                <IncidentsQuickChips
                  stations={stations}
                  incidentTypes={incidentTypes}
                  variant="inline"
                  useMobileFilterSheet
                  className="-mx-4 px-4"
                />
                <IncidentsSummaryBar
                  count={incidents.length}
                  totalCount={totalCount}
                  isPending={isPending}
                  isFetching={isFetching}
                />
              </div>
            }>
            <IncidentsFeedRows
              incidents={incidents}
              isPending={isPending}
              isError={isError}
              onSelectIncident={handleSelectIncident}
            />
          </MobileBottomSheet>

          {/* Stacked Place Card drawer slides up from the bottom once the base drawer settles at half */}
          <AnimatePresence>
            {placeDrawerIncident && (
              <MobileBottomSheet
                key={placeDrawerIncident.id}
                snap={mobileSnap}
                onSnapChange={setMobileSnap}
                onDragYChange={setPlaceDragY}
                animateFromBottom
                ariaLabel={`Detalle de ${placeDrawerIncident.title}`}
                className="z-40"
                peekHeightPx={180}
                autoPeekFromHeader
                onPeekHeightChange={setPlacePeekHeightPx}
                header={
                  <SelectedIncidentHeader
                    incident={placeDrawerIncident}
                    onClose={handleClosePlaceCard}
                  />
                }>
                <SelectedIncidentBody incident={placeDrawerIncident} />
              </MobileBottomSheet>
            )}
          </AnimatePresence>

          {/* Soft bottom fade behind the floating MobileTabBar so sheet items don't bleed around its rounded corners */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-45 h-[calc(5.75rem+env(safe-area-inset-bottom))] bg-linear-to-t from-card via-card/95 via-68% to-transparent sm:hidden"
          />
        </>
      )}
    </div>
  );
}
