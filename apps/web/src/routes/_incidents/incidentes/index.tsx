import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import z from "zod";

import { IncidentsFeedRows } from "@/features/incidents/components/incidents-feed-rows";
import { IncidentsMap, type MapViewportPadding } from "@/features/incidents/components/map";
import {
  MobileBottomSheet,
  type SheetSnap
} from "@/features/incidents/components/mobile-bottom-sheet";
import {
  IncidentsQuickChips,
  IncidentsSearchInput,
  IncidentsSummaryBar
} from "@/features/incidents/components/search/apple-maps-controls";
import { filterStationsQueryOptions } from "@/features/incidents/functions/list-filter-stations";
import { incidentTypesQueryOptions } from "@/features/incidents/functions/list-incident-types";
import { incidentsSortSchema } from "@/features/incidents/functions/list-incidents";
import {
  getIncidentsQueryOptions,
  useIncidentsQuery
} from "@/features/incidents/lib/query-options";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { useIsMobile } from "@/hooks/use-mobile";
import { buildCollectionPageJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";

const title = "Incidentes — Emergencias CR";
const description =
  "Consulta el historial de incidentes atendidos por Bomberos de Costa Rica. Filtra por fecha, tipo y estación.";

const isoDateTimeSearchParam = z.iso.datetime({ offset: true }).optional().catch(undefined);

export const Route = createFileRoute("/_incidents/incidentes/")({
  validateSearch: z.object({
    view: z.enum(["map", "list"]).optional().catch("map"),
    sort: incidentsSortSchema.optional().catch("newest"),
    q: z.string().optional().catch(undefined),
    start: isoDateTimeSearchParam,
    end: isoDateTimeSearchParam,
    stations: z.array(z.string()).optional().catch(undefined),
    incidentCodes: z.array(z.string()).optional().catch(undefined),
    open: z.boolean().optional().catch(undefined),
    northBound: z.number().optional().catch(undefined),
    southBound: z.number().optional().catch(undefined),
    eastBound: z.number().optional().catch(undefined),
    westBound: z.number().optional().catch(undefined),
    zoom: z.number().optional().catch(undefined)
  }),
  ssr: false,
  staleTime: Infinity,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    void context.queryClient.prefetchQuery(getIncidentsQueryOptions(deps));

    const [stations, incidentTypes] = await Promise.all([
      context.queryClient.ensureQueryData(filterStationsQueryOptions()),
      context.queryClient.ensureQueryData(incidentTypesQueryOptions())
    ]);

    return { stations, incidentTypes };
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
      links: [{ rel: "canonical", href: incidentsUrl }]
    };
  },
  component: IncidentesPage
});

function IncidentesPage() {
  const { stations, incidentTypes } = Route.useLoaderData();
  const search = Route.useSearch();
  const { data, isPending, isFetching, isError } = useIncidentsQuery(search);
  const incidents = data?.data ?? [];
  const isMobile = useIsMobile();

  const [hoveredIncidentId, setHoveredIncidentId] = useState<number | null>(null);
  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileSnap, setMobileSnap] = useState<SheetSnap>("half");

  // Keep map camera centered in the visible portion of the canvas
  const viewportPadding = useMemo<MapViewportPadding>(() => {
    if (isMobile) {
      const bottom = mobileSnap === "peek" ? 160 : mobileSnap === "half" ? 420 : 160;
      return { top: 24, right: 16, bottom, left: 16 };
    }

    return {
      top: 24,
      right: 24,
      bottom: 24,
      left: desktopPanelOpen ? 424 : 24
    };
  }, [isMobile, mobileSnap, desktopPanelOpen]);

  return (
    <div className="relative h-dvh w-full overflow-hidden sm:h-[calc(100dvh-var(--app-header-height))]">
      <JsonLdScript
        data={buildCollectionPageJsonLd({
          name: title,
          description,
          url: `${SITE_URL}/incidentes`
        })}
      />

      {/* Full-bleed Apple Maps-style canvas */}
      <div className="absolute inset-0">
        <IncidentsMap
          highlightedIncidentId={hoveredIncidentId}
          viewportPadding={viewportPadding}
        />
      </div>

      {/* Desktop floating translucent sidebar panel */}
      {desktopPanelOpen ? (
        <aside
          aria-label="Buscar y filtrar incidentes"
          className="absolute top-4 bottom-4 left-4 z-20 hidden w-[25rem] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.04] to-transparent shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 sm:flex">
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
            />
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setDesktopPanelOpen(true)}
          className="absolute top-4 left-4 z-20 hidden h-10 cursor-pointer items-center gap-2 rounded-full border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent px-4 text-sm font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 transition-colors hover:bg-card sm:inline-flex">
          <SidebarSimpleIcon className="size-4 text-muted-foreground" />
          <span>Incidentes ({incidents.length})</span>
        </button>
      )}

      {/* Mobile 3-snap Apple Maps bottom sheet (chips + search live in thumb zone) */}
      <MobileBottomSheet
        snap={mobileSnap}
        onSnapChange={setMobileSnap}
        header={
          <div className="flex flex-col gap-2.5">
            <IncidentsSearchInput
              stations={stations}
              incidentTypes={incidentTypes}
              onFocusInput={() => {
                if (mobileSnap === "peek") {
                  setMobileSnap("half");
                }
              }}
            />
            {mobileSnap !== "peek" && (
              <>
                <IncidentsQuickChips
                  stations={stations}
                  incidentTypes={incidentTypes}
                  variant="inline"
                  useMobileFilterSheet
                  className="-mx-4 px-4"
                />
                <IncidentsSummaryBar
                  count={incidents.length}
                  isPending={isPending}
                  isFetching={isFetching}
                />
              </>
            )}
          </div>
        }>
        <IncidentsFeedRows
          incidents={incidents}
          isPending={isPending}
          isError={isError}
        />
      </MobileBottomSheet>
    </div>
  );
}
