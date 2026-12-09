import { createFileRoute } from "@tanstack/react-router";

import { generateMainPageOgImage } from "@/features/shared/server/main-page-og-image";

export const Route = createFileRoute("/media/og")({
  server: {
    handlers: {
      GET: async () => {
        const response = await generateMainPageOgImage();
        response.headers.set("Cache-Control", "public, max-age=60, s-maxage=604800");
        return response;
      }
    }
  }
});
