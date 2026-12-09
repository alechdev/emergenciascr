import { createFileRoute } from "@tanstack/react-router";

import { findAvailableImageCode, getS3Key } from "@/features/incidents/server/type-image-utils";
import { getMediaEnv } from "@/features/shared/server/media-env";
import { getFromS3 } from "@/features/shared/server/s3";

export const Route = createFileRoute("/media/types/$code/image/original")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const token = new URL(request.url).searchParams.get("token");

        if (token !== getMediaEnv().IMGPROXY_TOKEN) {
          return Response.json({ message: "Unauthorized" }, { status: 401 });
        }

        const availableCode = await findAvailableImageCode(params.code);

        if (!availableCode) {
          return Response.json({ message: "Image not found" }, { status: 404 });
        }

        const imageBuffer = await getFromS3(getS3Key(availableCode));

        if (!imageBuffer) {
          return Response.json({ message: "Image not found" }, { status: 404 });
        }

        return new Response(new Uint8Array(imageBuffer), {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=31536000, immutable"
          }
        });
      }
    }
  }
});
