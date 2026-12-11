import { getStationIdByName } from "@emergenciascr/db/queries/stations";
import { createFileRoute } from "@tanstack/react-router";

import {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  createDicebearAvatar,
  getStationBannerAsset,
  stationHasImageInS3
} from "@/features/stations/server/station-image";

export const Route = createFileRoute("/media/stations/$name/image")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const station = await getStationIdByName({ name: params.name });

        if (!station) {
          return Response.json({ message: "Station not found" }, { status: 404 });
        }

        const isOperative = station.isOperative ?? false;
        const variantParam = new URL(request.url).searchParams.get("variant");
        const variant = variantParam === "mobile" ? "mobile" : "desktop";
        const staticBanner = isOperative
          ? await getStationBannerAsset(station.stationKey, variant)
          : null;

        if (staticBanner) {
          return new Response(new Uint8Array(staticBanner), {
            status: 200,
            headers: {
              "Content-Type": "image/webp",
              "Cache-Control": "public, max-age=31536000, immutable"
            }
          });
        }

        const hasS3Image = isOperative && (await stationHasImageInS3(station.stationKey));

        // Operative stations with an uploaded image are served through imgproxy.
        if (hasS3Image) {
          const sourceUrl = buildOriginalSourceUrl(station.name);
          const imgproxyUrl = buildImgproxyUrl(sourceUrl);
          const acceptHeader = request.headers.get("accept");

          const imgproxyResponse = await fetch(imgproxyUrl, {
            headers: acceptHeader ? { Accept: acceptHeader } : undefined
          });

          if (!imgproxyResponse.ok) {
            return Response.json({ message: "Failed to fetch station image" }, { status: 502 });
          }

          const body = await imgproxyResponse.arrayBuffer();
          const contentType = imgproxyResponse.headers.get("content-type") ?? "image/jpeg";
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

        const avatar = createDicebearAvatar(station.name);

        // Non-operative stations get cache headers, operative ones don't (still adding images).
        const headers: Record<string, string> = {
          "Content-Type": "image/svg+xml"
        };

        if (!isOperative) {
          headers["Cache-Control"] = "public, max-age=31536000, immutable";
        }

        return new Response(avatar, { status: 200, headers });
      }
    }
  }
});
