import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useState } from "react";
import { z } from "zod";

import { HighlightedIncidents } from "@/features/homepage/components/highlighted-incidents";
import { IncidentsArchiveCta } from "@/features/homepage/components/incidents-archive-cta";
import { LandingHero } from "@/features/homepage/components/landing-hero";
import { LatestIncidents } from "@/features/homepage/components/latest-incidents";
import { highlightedIncidentsQueryOptions } from "@/features/homepage/functions/get-highlighted-incidents";
import { incidentArchiveSummaryQueryOptions } from "@/features/homepage/functions/get-incident-archive-summary";
import { latestIncidentsQueryOptions } from "@/features/homepage/functions/get-latest-incidents";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { buildHomeJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";

const MonthlyIncidentsBarChart = lazy(async () => {
  const module = await import("@/features/homepage/components/charts/monthly-incidents-bar-chart");
  return { default: module.MonthlyIncidentsBarChart };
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

export const Route = createFileRoute("/_dashboard/")({
  validateSearch: z.object({
    highlightedTimeRange: timeRangeSchema
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const highlightedTimeRange = deps.highlightedTimeRange ?? DEFAULT_TIME_RANGE;

    await Promise.allSettled([
      context.queryClient.ensureQueryData(latestIncidentsQueryOptions()),
      context.queryClient.ensureQueryData(
        highlightedIncidentsQueryOptions({ timeRange: highlightedTimeRange })
      ),
      context.queryClient.ensureQueryData(incidentArchiveSummaryQueryOptions())
    ]);
  },
  head: () => {
    const homeUrl = `${SITE_URL}/`;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: homeUrl },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:url", content: homeUrl }
      ],
      links: [{ rel: "canonical", href: homeUrl }]
    };
  },
  component: HomePage
});

function SectionPlaceholder({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`w-full animate-pulse rounded-xl bg-muted/35 ${className}`}
    />
  );
}

function HomePage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="flex flex-col gap-20 pb-16 sm:gap-24 lg:gap-28">
      <JsonLdScript data={buildHomeJsonLd()} />

      <LandingHero />

      <LatestIncidents />

      <HighlightedIncidents />

      {mounted ? (
        <Suspense fallback={<SectionPlaceholder className="h-[460px]" />}>
          <MonthlyIncidentsBarChart />
        </Suspense>
      ) : (
        <SectionPlaceholder className="h-[460px]" />
      )}

      <IncidentsArchiveCta />
    </div>
  );
}
