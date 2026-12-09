import { getIncidentCoordinatesById } from "@emergenciascr/db/queries/incidents";
import {
  buildMapVersion,
  getS3Key,
  hasMapCoordinates
} from "@emergenciascr/lib/incidents/map-utils";
import { createFileRoute } from "@tanstack/react-router";

import { buildMapboxUrl } from "@/features/incidents/server/map-utils";
import { getMediaEnv } from "@/features/shared/server/media-env";
import { getFromS3, uploadToS3 } from "@/features/shared/server/s3";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const Route = createFileRoute("/media/incidents/$id/map/original/$version")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const token = new URL(request.url).searchParams.get("token");

        if (token !== getMediaEnv().IMGPROXY_TOKEN) {
          return Response.json({ message: "Unauthorized" }, { status: 401 });
        }

        const id = Number(params.id);

        if (!Number.isInteger(id) || id <= 0) {
          return Response.json({ message: "Incident not found" }, { status: 404 });
        }

        const version = params.version;
        const s3Key = getS3Key(id, version);

        const cachedImage = await getFromS3(s3Key);

        if (cachedImage) {
          return new Response(new Uint8Array(cachedImage), {
            status: 200,
            headers: {
              "Content-Type": "image/png",
              "Cache-Control": IMMUTABLE_CACHE_CONTROL
            }
          });
        }

        const incident = await getIncidentCoordinatesById({ id });

        if (!incident) {
          return Response.json({ message: "Incident not found" }, { status: 404 });
        }

        if (!hasMapCoordinates(incident.latitude, incident.longitude)) {
          return Response.json({ message: "Invalid coordinates" }, { status: 400 });
        }

        // The coordinates moved since the version was handed out: never store another map under it.
        if (buildMapVersion(incident.latitude, incident.longitude) !== version) {
          return Response.json({ message: "Incident not found" }, { status: 404 });
        }

        const mapboxResponse = await fetch(
          buildMapboxUrl(Number(incident.latitude), Number(incident.longitude))
        );

        if (!mapboxResponse.ok) {
          const responseBody = await mapboxResponse.text().catch(() => "");
          console.error("Mapbox response error:", {
            status: mapboxResponse.status,
            statusText: mapboxResponse.statusText,
            body: responseBody.slice(0, 500)
          });
          return Response.json({ message: "Failed to fetch map image" }, { status: 502 });
        }

        const imageBuffer = await mapboxResponse.arrayBuffer();

        void uploadToS3(s3Key, imageBuffer, "image/png").catch((error) => {
          console.error("Failed to save original to S3:", error);
        });

        return new Response(new Uint8Array(imageBuffer), {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": IMMUTABLE_CACHE_CONTROL
          }
        });
      }
    }
  }
});
