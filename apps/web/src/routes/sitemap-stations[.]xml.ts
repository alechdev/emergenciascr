import { createFileRoute } from "@tanstack/react-router";

import { buildSitemapStationsResponse } from "@/features/shared/server/sitemap";

export const Route = createFileRoute("/sitemap-stations.xml")({
  server: {
    handlers: {
      GET: () => buildSitemapStationsResponse()
    }
  }
});
