import { getStationIdByName } from "@emergenciascr/db/queries/stations";
import { createFileRoute } from "@tanstack/react-router";

import { getMediaEnv } from "@/features/shared/server/media-env";
import { getStationImage } from "@/features/stations/server/station-image";

export const Route = createFileRoute("/media/stations/$name/image/original")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const token = new URL(request.url).searchParams.get("token");

        if (token !== getMediaEnv().IMGPROXY_TOKEN) {
          return Response.json({ message: "Unauthorized" }, { status: 401 });
        }

        const station = await getStationIdByName({ name: params.name });

        if (!station) {
          return Response.json({ message: "Station image not found" }, { status: 404 });
        }

        const image = await getStationImage(station.stationKey);

        if (!image) {
          return Response.json({ message: "Station image not found" }, { status: 404 });
        }

        return new Response(new Uint8Array(image.buffer), {
          status: 200,
          headers: {
            "Content-Type": image.contentType,
            "Cache-Control": "public, max-age=31536000, immutable"
          }
        });
      }
    }
  }
});
