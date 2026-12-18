import { getSitemapStations } from "@emergenciascr/db/queries/sitemap";

import { SITE_URL } from "@/lib/site";

const SIX_HOURS_SECONDS = 6 * 60 * 60;

type UrlEntry = {
  loc: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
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

function buildUrlSetXml(entries: UrlEntry[]): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

  for (const entry of entries) {
    xml += "  <url>\n";
    xml += `    <loc>${escapeXml(entry.loc)}</loc>\n`;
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

export async function buildSitemapResponse(): Promise<Response> {
  const stations = await getSitemapStations();

  const xml = buildUrlSetXml([
    { loc: `${SITE_URL}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/incidentes`, changefreq: "hourly" },
    { loc: `${SITE_URL}/estaciones`, changefreq: "daily" },
    ...stations.map((station) => ({
      loc: `${SITE_URL}/estaciones/${encodeURIComponent(station.name)}`,
      changefreq: "daily" as const
    }))
  ]);

  return xmlResponse(xml, SIX_HOURS_SECONDS);
}
