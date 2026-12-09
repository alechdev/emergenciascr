import { createFileRoute } from "@tanstack/react-router";

import { buildSitemapIndexResponse } from "@/features/shared/server/sitemap";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => buildSitemapIndexResponse()
    }
  }
});
