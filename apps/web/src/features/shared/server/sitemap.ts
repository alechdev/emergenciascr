import {
  getSitemapIncidentMonths,
  getSitemapIncidentsByMonth,
  getSitemapStations
} from "@emergenciascr/db/queries/sitemap";
import { buildIncidentSlugFromPartial } from "@emergenciascr/lib/slug";

import { SITE_URL } from "@/lib/site";

const ONE_HOUR_SECONDS = 60 * 60;
const SIX_HOURS_SECONDS = 6 * 60 * 60;
const YEAR_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

const siteRootUrl = `${SITE_URL}/`;

type UrlEntry = {
  loc: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
};

type SitemapIndexEntry = {
  loc: string;
  lastmod?: string;
};

function xmlResponse(body: string, ttlSeconds: number): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": `public, max-age=0, s-maxage=${ttlSeconds}, stale-while-revalidate=${ttlSeconds}`
    }
  });
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatLastmod(date: Date | string | null | undefined): string | undefined {
  if (!date) return undefined;

  if (typeof date === "string") {
    return new Date(date).toISOString();
  }

  return date.toISOString();
}

function buildIncidentSitemapPath(yearMonth: string): string {
  return `sitemap-incidents-${yearMonth}.xml`;
}

function buildIncidentSitemapUrl(yearMonth: string): string {
  return `${SITE_URL}/${buildIncidentSitemapPath(yearMonth)}`;
}

function buildPagesSitemapUrl(): string {
  return `${SITE_URL}/sitemap-pages.xml`;
}

function buildUrlSetXml(entries: UrlEntry[]): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

  for (const entry of entries) {
    xml += "  <url>\n";
    xml += `    <loc>${escapeXml(entry.loc)}</loc>\n`;
    if (entry.lastmod) {
      xml += `    <lastmod>${entry.lastmod}</lastmod>\n`;
    }
    if (entry.changefreq) {
      xml += `    <changefreq>${entry.changefreq}</changefreq>\n`;
    }
    if (entry.priority) {
      xml += `    <priority>${entry.priority}</priority>\n`;
    }
    xml += "  </url>\n";
  }

  xml += "</urlset>";
  return xml;
}

function buildSitemapIndexXml(entries: SitemapIndexEntry[]): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

  for (const entry of entries) {
    xml += "  <sitemap>\n";
    xml += `    <loc>${escapeXml(entry.loc)}</loc>\n`;
    if (entry.lastmod) {
      xml += `    <lastmod>${entry.lastmod}</lastmod>\n`;
    }
    xml += "  </sitemap>\n";
  }

  xml += "</sitemapindex>";
  return xml;
}

export function isValidSitemapYearMonth(yearMonth: string): boolean {
  return YEAR_MONTH_PATTERN.test(yearMonth);
}

export async function buildSitemapIndexResponse(): Promise<Response> {
  const incidentMonths = await getSitemapIncidentMonths();
  const now = new Date().toISOString();

  const xml = buildSitemapIndexXml([
    {
      loc: buildPagesSitemapUrl(),
      lastmod: now
    },
    {
      loc: `${SITE_URL}/sitemap-stations.xml`,
      lastmod: now
    },
    ...incidentMonths.map((incidentMonth) => ({
      loc: buildIncidentSitemapUrl(incidentMonth.month),
      lastmod: formatLastmod(incidentMonth.lastmod)
    }))
  ]);

  return xmlResponse(xml, ONE_HOUR_SECONDS);
}

export async function buildSitemapStationsResponse(): Promise<Response> {
  const stations = await getSitemapStations();

  const xml = buildUrlSetXml(
    stations.map((station) => ({
      loc: `${SITE_URL}/estaciones/${encodeURIComponent(station.name)}`,
      changefreq: "daily" as const
    }))
  );

  return xmlResponse(xml, SIX_HOURS_SECONDS);
}

export function buildSitemapPagesResponse(): Response {
  const xml = buildUrlSetXml([
    { loc: siteRootUrl, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/incidentes`, changefreq: "hourly" },
    { loc: `${SITE_URL}/estaciones`, changefreq: "daily" }
  ]);

  return xmlResponse(xml, SIX_HOURS_SECONDS);
}

export async function buildSitemapIncidentsIndexResponse(): Promise<Response> {
  const incidentMonths = await getSitemapIncidentMonths();

  const xml = buildSitemapIndexXml(
    incidentMonths.map((incidentMonth) => ({
      loc: buildIncidentSitemapUrl(incidentMonth.month),
      lastmod: formatLastmod(incidentMonth.lastmod)
    }))
  );

  return xmlResponse(xml, ONE_HOUR_SECONDS);
}

export async function buildSitemapIncidentsResponse(yearMonth: string): Promise<Response> {
  const incidents = await getSitemapIncidentsByMonth(yearMonth);

  const xml = buildUrlSetXml(
    incidents.map((incident) => ({
      loc: `${SITE_URL}/incidentes/${buildIncidentSlugFromPartial({
        id: incident.id,
        incidentTimestamp: incident.incidentTimestamp,
        importantDetails: incident.importantDetails,
        specificIncidentType: incident.specificIncidentType,
        incidentType: incident.incidentType
      })}`,
      lastmod: formatLastmod(incident.modifiedAt)
    }))
  );

  return xmlResponse(xml, ONE_HOUR_SECONDS);
}
