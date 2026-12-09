import { createFileRoute } from "@tanstack/react-router";

import {
  buildSitemapIncidentsResponse,
  isValidSitemapYearMonth
} from "@/features/shared/server/sitemap";

export const Route = createFileRoute("/sitemap-incidents-{$yearMonth}.xml")({
  server: {
    handlers: {
      GET: ({ params }) => {
        if (!isValidSitemapYearMonth(params.yearMonth)) {
          return Response.json({ message: "Not Found" }, { status: 404 });
        }

        return buildSitemapIncidentsResponse(params.yearMonth);
      }
    }
  }
});
