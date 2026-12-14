import { createFileRoute } from "@tanstack/react-router";

import {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  findAvailableImageCode
} from "@/features/incidents/server/type-image-utils";
import {
  buildFakeMediaResponse,
  buildFakeTypeImageSvg,
  isFakeMediaEnabled,
  isValidFakeTypeCode
} from "@/features/shared/server/fake-media";

export const Route = createFileRoute("/media/types/$code/image")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (isFakeMediaEnabled()) {
          if (!isValidFakeTypeCode(params.code)) {
            return Response.json({ message: "Image not found" }, { status: 404 });
          }

          return buildFakeMediaResponse(buildFakeTypeImageSvg(params.code));
        }

        const availableCode = await findAvailableImageCode(params.code);

        if (!availableCode) {
          return Response.json({ message: "Image not found" }, { status: 404 });
        }

        const sourceUrl = buildOriginalSourceUrl(availableCode);
        const imgproxyUrl = buildImgproxyUrl(sourceUrl);
        const acceptHeader = request.headers.get("accept");

        const imgproxyResponse = await fetch(imgproxyUrl, {
          headers: acceptHeader ? { Accept: acceptHeader } : undefined
        });

        if (!imgproxyResponse.ok) {
          if (imgproxyResponse.status === 404) {
            return Response.json({ message: "Image not found" }, { status: 404 });
          }

          console.error("Failed to fetch image:", imgproxyResponse.statusText);
          return Response.json({ message: "Failed to fetch image" }, { status: 502 });
        }

        const body = await imgproxyResponse.arrayBuffer();
        const contentType = imgproxyResponse.headers.get("content-type") ?? "image/png";
        const cacheControl =
          imgproxyResponse.headers.get("cache-control") ?? "public, max-age=31536000, immutable";

        return new Response(new Uint8Array(body), {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": cacheControl,
            Vary: "Accept"
          }
        });
      }
    }
  }
});
