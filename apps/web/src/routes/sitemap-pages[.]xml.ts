import { createFileRoute } from "@tanstack/react-router";

import { buildSitemapPagesResponse } from "@/features/shared/server/sitemap";

export const Route = createFileRoute("/sitemap-pages.xml")({
  server: {
    handlers: {
      GET: () => buildSitemapPagesResponse()
    }
  }
});
