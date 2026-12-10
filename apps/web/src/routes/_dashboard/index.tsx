import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { z } from "zod";

import { LandingHero } from "@/features/homepage/components/landing-hero";
import { Separator } from "@/features/homepage/components/separator";
import { dailyResponseTimesQueryOptions } from "@/features/homepage/functions/get-daily-response-times";
import { highlightedIncidentsQueryOptions } from "@/features/homepage/functions/get-highlighted-incidents";
import { incidentsByHourQueryOptions } from "@/features/homepage/functions/get-incidents-by-hour";
import { incidentsByTypeQueryOptions } from "@/features/homepage/functions/get-incidents-by-type";
import { latestIncidentsQueryOptions } from "@/features/homepage/functions/get-latest-incidents";
import { yearRecapQueryOptions } from "@/features/homepage/functions/get-year-recap";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { buildHomeJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";
// import { MapCTA } from "@/features/homepage/components/map-cta";

const AnnualRecapSection = lazy(async () => {
  const module = await import("@/features/homepage/components/annual-recap-section");
  return { default: module.AnnualRecapSection };
});

const DailyResponseTimesLineChart = lazy(async () => {
  const module =
    await import("@/features/homepage/components/charts/daily-response-times-line-chart");
  return { default: module.DailyResponseTimesLineChart };
});

const RecentIncidentsHoursBarChart = lazy(async () => {
  const module =
    await import("@/features/homepage/components/charts/recent-incidents-hours-bar-chart");
  return { default: module.RecentIncidentsHoursBarChart };
});

const HighlightedIncidents = lazy(async () => {
  const module = await import("@/features/homepage/components/highlighted-incidents");
  return { default: module.HighlightedIncidents };
});

const LatestIncidents = lazy(async () => {
  const module = await import("@/features/homepage/components/latest-incidents");
  return { default: module.LatestIncidents };
});

const IncidentTypesChart = lazy(async () => {
  const module = await import("@/features/homepage/components/incident-types-chart");
  return { default: module.IncidentTypesChart };
});

const title = "Incidentes de Bomberos en Costa Rica | Emergencias CR";
const description =
  "Historial de incidentes del Cuerpo de Bomberos de Costa Rica: despachos, estaciones y tiempos de respuesta.";

export const ALLOWED_TIME_RANGE_VALUES = [7, 30, 90, 365] as const;
export const DEFAULT_TIME_RANGE = 30;

export const TIME_RANGE_LABELS = {
  7: "7 días",
  30: "1 mes",
  90: "3 meses",
  365: "1 año"
} as const;

const timeRangeSchema = z
  .union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)])
  .optional()
  .catch(DEFAULT_TIME_RANGE);

const hourlyIncidentsTimeRangeSchema = z
  .union([z.literal(24), z.literal(48), z.literal(72)])
  .optional()
  .catch(24);

export const Route = createFileRoute("/_dashboard/")({
  validateSearch: z.object({
    highlightedTimeRange: timeRangeSchema,
    incidentTypesTimeRange: timeRangeSchema,
    dailyResponseTimesTimeRange: timeRangeSchema,
    incidentsByHourTimeRange: hourlyIncidentsTimeRangeSchema
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => {
    const highlightedTimeRange = deps.highlightedTimeRange ?? DEFAULT_TIME_RANGE;
    const incidentTypesTimeRange = deps.incidentTypesTimeRange ?? DEFAULT_TIME_RANGE;
    const dailyResponseTimesTimeRange = deps.dailyResponseTimesTimeRange ?? DEFAULT_TIME_RANGE;
    const incidentsByHourTimeRange = deps.incidentsByHourTimeRange ?? 24;

    void context.queryClient.prefetchQuery(yearRecapQueryOptions());
    void context.queryClient.prefetchQuery(
      dailyResponseTimesQueryOptions({ timeRange: dailyResponseTimesTimeRange })
    );
    void context.queryClient.prefetchQuery(
      incidentsByHourQueryOptions({ timeRange: incidentsByHourTimeRange })
    );
    void context.queryClient.prefetchQuery(latestIncidentsQueryOptions());
    void context.queryClient.prefetchQuery(
      highlightedIncidentsQueryOptions({ timeRange: highlightedTimeRange })
    );
    void context.queryClient.prefetchQuery(
      incidentsByTypeQueryOptions({ timeRange: incidentTypesTimeRange })
    );
  },
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: SITE_URL },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:url", content: SITE_URL }
    ],
    links: [{ rel: "canonical", href: SITE_URL }]
  }),
  component: HomePage
});

function SectionPlaceholder({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`w-full animate-pulse bg-muted/20 ${className}`}
    />
  );
}

function HomePage() {
  return (
    <div className="flex flex-col gap-8 sm:-mt-8">
      <JsonLdScript data={buildHomeJsonLd()} />
      <LandingHero />
      <Suspense
        fallback={<SectionPlaceholder className="mt-6 h-[920px] py-8 md:h-[980px] lg:h-[860px]" />}>
        <section className="mt-6 flex flex-col py-8">
          <AnnualRecapSection />
          <DailyResponseTimesLineChart />
          <RecentIncidentsHoursBarChart />
        </section>
      </Suspense>
      <Separator />
      <Suspense fallback={<SectionPlaceholder className="h-[560px] md:h-[620px]" />}>
        <LatestIncidents />
      </Suspense>
      <Suspense fallback={<SectionPlaceholder className="h-[560px] md:h-[620px]" />}>
        <HighlightedIncidents />
      </Suspense>
      {/* <MapCTA /> */}
      <Separator />
      <Suspense fallback={<SectionPlaceholder className="h-[420px] md:h-[460px]" />}>
        <IncidentTypesChart />
      </Suspense>
    </div>
  );
}
