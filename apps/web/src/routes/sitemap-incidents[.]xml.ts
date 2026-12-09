import { createFileRoute } from "@tanstack/react-router";

import { buildSitemapIncidentsIndexResponse } from "@/features/shared/server/sitemap";

export const Route = createFileRoute("/sitemap-incidents.xml")({
  server: {
    handlers: {
      GET: () => buildSitemapIncidentsIndexResponse()
    }
  }
});
