import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import {
  IncidentHeader,
  IncidentHeaderSkeleton,
  IncidentRecord,
  IncidentStory,
  IncidentStorySkeleton
} from "@/features/incidents/components/details/article";
import {
  DispatchedStations,
  DispatchedStationsSkeleton
} from "@/features/incidents/components/details/dispatched-stations";
import { MediaCoverageCarousel } from "@/features/incidents/components/details/media-coverage";
import { getIncidentPage } from "@/features/incidents/functions/get-incident-page";
import { Skeleton } from "@/features/shared/ui/skeleton";

const VehicleResponseTimes = lazy(async () => {
  const module = await import("@/features/incidents/components/details/vehicle-response-times");
  return { default: module.VehicleResponseTimes };
});
import { incidentPageToMarkdown } from "@/features/incidents/lib/to-markdown";
import {
  MobileHeaderShareButton,
  MobilePageHeader
} from "@/features/shared/layout/mobile-page-header";
import { JsonLdScript } from "@/features/shared/seo/json-ld-script";
import { markdownResponse, prefersMarkdown, splitMarkdownPathSlug } from "@/lib/accepts-markdown";
import { buildIncidentDescription } from "@/lib/incident-description";
import { buildIncidentJsonLd } from "@/lib/json-ld";
import { SITE_URL } from "@/lib/site";

const ONE_MINUTE_MS = 60_000;

export const Route = createFileRoute("/_dashboard/incidentes/$slug")({
  ssr: true,
  // Matches the open-incident API TTL. Router staleTime is a scalar, so closed
  // incidents share this 1-minute floor instead of the API's 3-hour cache.
  staleTime: ONE_MINUTE_MS,
  loader: async ({ params }) => {
    const { slug } = params;

    const page = await getIncidentPage({ data: { slug } });
    if (!page) {
      throw notFound();
    }

    // Titles (and thus pretty slugs) can change after close; ID is stable.
    // Permanently redirect outdated / partial slugs to the current canonical.
    if (slug !== page.incident.slug) {
      throw redirect({
        to: "/incidentes/$slug",
        params: { slug: page.incident.slug },
        replace: true,
        statusCode: 301
      });
    }

    return page;
  },
  server: {
    handlers: {
      GET: async ({ request, params, next }) => {
        const { slug, fromMarkdownPath } = splitMarkdownPathSlug(params.slug);
        if (!fromMarkdownPath && !prefersMarkdown(request)) {
          return next();
        }

        const page = await getIncidentPage({ data: { slug } });
        if (!page) {
          return markdownResponse("# No encontrado\n\nNo se encontró el incidente.\n", {
            status: 404
          });
        }

        if (slug !== page.incident.slug) {
          const canonicalPath = fromMarkdownPath
            ? `/incidentes/${page.incident.slug}.md`
            : `/incidentes/${page.incident.slug}`;
          return new Response(null, {
            status: 301,
            headers: {
              Location: `${SITE_URL}${canonicalPath}`,
              Vary: "Accept"
            }
          });
        }

        return markdownResponse(incidentPageToMarkdown(page));
      }
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { incident, stations, story } = loaderData;

    const description = story?.summary ?? buildIncidentDescription(incident, stations);
    const titleWithLocation = story?.headline ?? incident.headline;
    const robotsDirective = story ? "index, follow" : "noindex, follow";
    const fullUrl = `${SITE_URL}/incidentes/${incident.slug}`;
    const ogImageUrl = `${SITE_URL}/media/incidents/${incident.id}/og`;

    return {
      meta: [
        { title: `${titleWithLocation} | EE-${incident.EEConsecutive}` },
        { name: "description", content: description },
        { name: "robots", content: robotsDirective },
        { name: "googlebot", content: robotsDirective },
        { property: "og:title", content: titleWithLocation },
        { property: "og:description", content: description },
        { property: "og:url", content: fullUrl },
        { property: "og:type", content: "article" },
        { property: "og:image", content: ogImageUrl },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: titleWithLocation },
        { name: "twitter:description", content: description },
        { name: "twitter:url", content: fullUrl },
        { name: "twitter:image", content: ogImageUrl }
      ],
      links: [
        { rel: "canonical", href: fullUrl },
        { rel: "alternate", type: "text/markdown", href: `${fullUrl}.md` },
        {
          rel: "preload",
          as: "font",
          type: "font/woff2",
          href: "/fonts/FranziskaWebPro.woff2",
          crossOrigin: "anonymous"
        }
      ]
    };
  },
  pendingComponent: IncidentDetailSkeleton,
  component: IncidenteDetailPage
});

// The headline and map run wider than the reading column beneath them.
const pageClassName = "mx-auto flex w-full max-w-4xl flex-col gap-14 pt-4 pb-32";
const columnClassName = "mx-auto flex w-full max-w-2xl flex-col gap-16";

function VehicleResponseTimesFallback() {
  return (
    <section
      aria-label="Tiempos de respuesta"
      className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Skeleton className="h-[220px] w-full rounded-2xl" />
    </section>
  );
}

function IncidentDetailSkeleton() {
  return (
    <>
      {/* Match the settled page's mobile header footprint so resolving the loader
          does not shift the content down by the header height. */}
      <MobilePageHeader backTo="/incidentes" />
      <div className={pageClassName}>
        <IncidentHeaderSkeleton />
        <div className={columnClassName}>
          <IncidentStorySkeleton />
          <VehicleResponseTimesFallback />
          <DispatchedStationsSkeleton />
        </div>
      </div>
    </>
  );
}

function IncidenteDetailPage() {
  const { incident, stations, story } = Route.useLoaderData();

  const headline = story?.headline ?? incident.headline;
  const description = story?.summary ?? buildIncidentDescription(incident, stations);
  const dateModified = story?.updatedAt ?? incident.modifiedAt;

  const jsonLd = buildIncidentJsonLd({
    title: headline,
    description,
    url: `${SITE_URL}/incidentes/${incident.slug}`,
    datePublished: incident.incidentTimestamp,
    dateModified,
    address: incident.address,
    latitude: incident.latitude,
    longitude: incident.longitude,
    isOpen: incident.isOpen,
    eeConsecutive: incident.EEConsecutive,
    incidentId: incident.id
  });

  return (
    <>
      <JsonLdScript data={jsonLd} />
      <MobilePageHeader
        backTo="/incidentes"
        title={headline}
        trailing={<MobileHeaderShareButton title={headline} />}
      />
      <article className={pageClassName}>
        <IncidentHeader />
        <div className={columnClassName}>
          <IncidentStory />
        </div>
        {story && story.sources.length > 0 && <MediaCoverageCarousel sources={story.sources} />}
        <div className={columnClassName}>
          <Suspense fallback={<VehicleResponseTimesFallback />}>
            <VehicleResponseTimes />
          </Suspense>
          <DispatchedStations />
          <IncidentRecord />
        </div>
      </article>
    </>
  );
}
