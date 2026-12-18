import { createFileRoute } from "@tanstack/react-router";

import { generateMainPageOgImage } from "@/features/shared/server/main-page-og-image";

export const Route = createFileRoute("/media/og")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const response = await generateMainPageOgImage();
          await response.ready;
          response.headers.set("Cache-Control", "public, max-age=60, s-maxage=604800");
          return response;
        } catch (error) {
          console.error("Failed to generate main page OG image", error);
          return new Response("Failed to generate image", { status: 500 });
        }
      }
    }
  }
});
