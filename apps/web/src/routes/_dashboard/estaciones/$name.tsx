import { createFileRoute, notFound } from "@tanstack/react-router";
import * as React from "react";
import { Suspense } from "react";

import {
  DesktopPageToolbar,
  DesktopPageToolbarSkeleton
} from "@/features/shared/layout/desktop-page-toolbar";
import {
  MobileHeaderShareButton,
  MobilePageHeader
} from "@/features/shared/layout/mobile-page-header";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/features/shared/ui/tabs";
import { NonOperativeStationPage } from "@/features/stations/components/non-operative-station-page";
import {
  StationDetailsCollaborations,
  StationDetailsCollaborationsSkeleton
} from "@/features/stations/components/station-details-collaborations";
import {
  StationDetailsHeatmapSection,
  StationDetailsHeatmapSectionSkeleton
} from "@/features/stations/components/station-details-heatmap-section";
import {
  StationDetailsHighlightedIncidents,
  StationDetailsHighlightedIncidentsSkeleton
} from "@/features/stations/components/station-details-highlighted-incidents";
import {
  StationDetailsProfileHeader,
  StationDetailsProfileHeaderSkeleton
} from "@/features/stations/components/station-details-profile-header";
import {
  StationDetailsRecentIncidents,
  StationDetailsRecentIncidentsSkeleton
} from "@/features/stations/components/station-details-recent-incidents";
import {
  StationDetailsAlliesWidget,
  StationDetailsAlliesWidgetSkeleton,
  StationDetailsUnitsWidget,
  StationDetailsUnitsWidgetSkeleton
} from "@/features/stations/components/station-details-sidebar-widgets";
import {
  StationDetailsVehicles,
  StationDetailsVehiclesSkeleton
} from "@/features/stations/components/station-details-vehicles";
import { nonOperativeStationSummaryQueryOptions } from "@/features/stations/functions/get-non-operative-station-summary";
import { stationCollaborationsQueryOptions } from "@/features/stations/functions/get-station-collaborations";
import { stationHeatmapQueryOptions } from "@/features/stations/functions/get-station-heatmap";
import { stationHighlightedIncidentsQueryOptions } from "@/features/stations/functions/get-station-highlighted-incidents";
import { getStationPage } from "@/features/stations/functions/get-station-page";
import { stationProfileQueryOptions } from "@/features/stations/functions/get-station-profile";
import { stationRecentIncidentsQueryOptions } from "@/features/stations/functions/get-station-recent-incidents";
import { stationVehiclesQueryOptions } from "@/features/stations/functions/get-station-vehicles";
import { stationPageToMarkdown } from "@/features/stations/lib/to-markdown";
import { markdownResponse, prefersMarkdown, splitMarkdownPathSlug } from "@/lib/accepts-markdown";
import { buildFireStationJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";

import type { StationProfileTab } from "@/features/stations/components/station-details-profile-header";

export const Route = createFileRoute("/_dashboard/estaciones/$name")({
  ssr: true,
  loader: async ({ params, context }) => {
    const decodedName = decodeURIComponent(params.name);

    const station = await context.queryClient.ensureQueryData(
      stationProfileQueryOptions({ name: decodedName })
    );

    if (!station) {
      throw notFound();
    }

    if (station.isOperative === true) {
      void context.queryClient.prefetchQuery(
        stationHighlightedIncidentsQueryOptions({ name: station.name })
      );
      void context.queryClient.prefetchQuery(stationHeatmapQueryOptions({ name: station.name }));
      void context.queryClient.prefetchQuery(
        stationRecentIncidentsQueryOptions({ name: station.name })
      );
      void context.queryClient.prefetchQuery(
        stationCollaborationsQueryOptions({ name: station.name })
      );
      void context.queryClient.prefetchQuery(stationVehiclesQueryOptions({ name: station.name }));
    } else {
      await context.queryClient.ensureQueryData(
        nonOperativeStationSummaryQueryOptions({ name: station.name })
      );
    }

    return {
      station
    };
  },
  server: {
    handlers: {
      GET: async ({ request, params, next }) => {
        const { slug: rawName, fromMarkdownPath } = splitMarkdownPathSlug(params.name);
        if (!fromMarkdownPath && !prefersMarkdown(request)) {
          return next();
        }

        const name = decodeURIComponent(rawName).trim();
        const page = await getStationPage({ data: { name } });
        if (!page) {
          return markdownResponse("# No encontrado\n\nNo se encontró la estación.\n", {
            status: 404
          });
        }

        if (name !== page.station.name) {
          const encodedName = encodeURIComponent(page.station.name);
          const canonicalPath = fromMarkdownPath
            ? `/estaciones/${encodedName}.md`
            : `/estaciones/${encodedName}`;
          return new Response(null, {
            status: 301,
            headers: {
              Location: `${SITE_URL}${canonicalPath}`,
              Vary: "Accept"
            }
          });
        }

        const response = markdownResponse(stationPageToMarkdown(page));
        if (page.station.isOperative !== true) {
          response.headers.set("X-Robots-Tag", "noindex, nofollow");
        }
        return response;
      }
    }
  },
  head: ({ loaderData, params }) => {
    const stationName =
      loaderData?.station?.name ?? decodeURIComponent(params.name).replace(/-/g, " ");
    const displayName = loaderData?.station?.displayName ?? stationName;

    if (loaderData?.station && loaderData.station.isOperative !== true) {
      return {
        meta: [
          { title: `${displayName} | Emergencias CR` },
          { name: "robots", content: "noindex, nofollow" },
          { name: "googlebot", content: "noindex, nofollow" }
        ]
      };
    }

    const stationAddress = loaderData?.station?.address?.trim() || null;
    const title = `Estación de Bomberos ${displayName} | Emergencias CR`;
    const description = stationAddress
      ? `Estación de Bomberos ${displayName} del Cuerpo de Bomberos de Costa Rica. ${stationAddress}`
      : `Estación de Bomberos ${displayName} del Cuerpo de Bomberos de Costa Rica. Incidentes, unidades y tiempos de respuesta.`;
    const stationUrl = `${SITE_URL}/estaciones/${encodeURIComponent(stationName)}`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: stationUrl },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:url", content: stationUrl }
      ],
      links: [
        { rel: "canonical", href: stationUrl },
        { rel: "alternate", type: "text/markdown", href: `${stationUrl}.md` }
      ]
    };
  },
  component: EstacionDetailPage,
  pendingComponent: PageSkeleton
});

function EstacionDetailPage() {
  const { station } = Route.useLoaderData();
  const [activeTab, setActiveTab] = React.useState<StationProfileTab>("actividad");

  React.useEffect(() => {
    setActiveTab("actividad");
  }, [station.id]);

  if (station.isOperative !== true) {
    return <NonOperativeStationPage station={station} />;
  }

  const stationUrl = `${SITE_URL}/estaciones/${encodeURIComponent(station.name)}`;

  const jsonLd = buildFireStationJsonLd({
    name: station.displayName,
    url: stationUrl,
    stationKey: station.stationKey,
    address: station.address,
    phoneNumber: station.phoneNumber,
    email: station.email,
    latitude: station.latitude,
    longitude: station.longitude,
    imageUrl: `${SITE_URL}${station.imageUrl}`,
    isOperative: station.isOperative
  });

  function handleSelectTab(tab: StationProfileTab) {
    setActiveTab(tab);
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      <JsonLdScript data={jsonLd} />

      <MobilePageHeader
        backTo="/estaciones"
        title={station.displayName}
        trailing={<MobileHeaderShareButton title={`Estación de Bomberos ${station.displayName}`} />}
      />

      <DesktopPageToolbar
        backTo="/estaciones"
        backLabel="Estaciones"
        className="-mb-2"
      />

      <StationDetailsProfileHeader
        station={station}
        onSelectTab={handleSelectTab}
      />

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as StationProfileTab)}
        className="gap-0">
        <div className="overflow-x-auto overflow-y-hidden border-b border-border/60 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList
            variant="underline"
            className="w-full justify-between gap-x-0.5 pb-0.5 sm:justify-start sm:gap-x-2">
            <TabsTab
              value="actividad"
              className="h-10 grow-0 px-1.5 text-[13px] sm:px-4 sm:text-sm">
              Actividad
            </TabsTab>
            <TabsTab
              value="destacados"
              className="h-10 grow-0 px-1.5 text-[13px] sm:px-4 sm:text-sm">
              Destacados
            </TabsTab>
            <TabsTab
              value="unidades"
              className="h-10 grow-0 px-1.5 text-[13px] sm:px-4 sm:text-sm">
              Unidades
            </TabsTab>
            <TabsTab
              value="colaboraciones"
              className="h-10 grow-0 px-1.5 text-[13px] sm:px-4 sm:text-sm">
              Colaboraciones
            </TabsTab>
          </TabsList>
        </div>

        <div className="grid w-full grid-cols-1 gap-8 pt-5 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 lg:col-span-8">
            <TabsPanel
              value="actividad"
              className="flex flex-col gap-4">
              <Suspense fallback={<StationDetailsHeatmapSectionSkeleton />}>
                <StationDetailsHeatmapSection />
              </Suspense>
              <Suspense fallback={<StationDetailsRecentIncidentsSkeleton />}>
                <StationDetailsRecentIncidents />
              </Suspense>
            </TabsPanel>

            <TabsPanel value="destacados">
              <Suspense fallback={<StationDetailsHighlightedIncidentsSkeleton />}>
                <StationDetailsHighlightedIncidents />
              </Suspense>
            </TabsPanel>

            <TabsPanel value="unidades">
              <Suspense fallback={<StationDetailsVehiclesSkeleton />}>
                <StationDetailsVehicles />
              </Suspense>
            </TabsPanel>

            <TabsPanel value="colaboraciones">
              <Suspense fallback={<StationDetailsCollaborationsSkeleton />}>
                <StationDetailsCollaborations />
              </Suspense>
            </TabsPanel>
          </div>

          <aside className="flex flex-col gap-5 border-t border-border/60 pt-5 lg:sticky lg:top-[calc(var(--app-top-offset)+1.5rem)] lg:col-span-4 lg:border-t-0 lg:border-l lg:border-border/60 lg:pt-4 lg:pl-6">
            <Suspense fallback={<StationDetailsUnitsWidgetSkeleton />}>
              <StationDetailsUnitsWidget onSelectTab={handleSelectTab} />
            </Suspense>
            <Suspense fallback={<StationDetailsAlliesWidgetSkeleton />}>
              <StationDetailsAlliesWidget onSelectTab={handleSelectTab} />
            </Suspense>
          </aside>
        </div>
      </Tabs>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6 pb-8">
      <DesktopPageToolbarSkeleton className="-mb-2" />
      <StationDetailsProfileHeaderSkeleton />

      <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <StationDetailsHeatmapSectionSkeleton />
          <StationDetailsRecentIncidentsSkeleton />
        </div>
        <aside className="flex flex-col gap-4 lg:col-span-4">
          <StationDetailsUnitsWidgetSkeleton />
          <StationDetailsAlliesWidgetSkeleton />
        </aside>
      </div>
    </div>
  );
}
