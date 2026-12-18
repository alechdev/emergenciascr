import { getIncidentCoordinatesById } from "@emergenciascr/db/queries/incidents";
import { buildMapVersion, hasMapCoordinates } from "@emergenciascr/lib/incidents/map-utils";
import { createFileRoute } from "@tanstack/react-router";

import {
  buildImgproxyUrl,
  buildOriginalSourceUrl,
  parseMapImageWidth
} from "@/features/incidents/server/map-utils";
import {
  buildCacheControlHeader,
  ONE_MINUTE_SECONDS
} from "@/features/shared/server/cache-control";
import {
  buildFakeIncidentMapSvg,
  buildFakeMediaResponse,
  isFakeMediaEnabled
} from "@/features/shared/server/fake-media";
import { buildMapImageUrl } from "@/features/shared/server/media-url";

export const Route = createFileRoute("/media/incidents/$id/map")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const id = Number(params.id);

        if (!Number.isInteger(id) || id <= 0) {
          return Response.json({ message: "Incident not found" }, { status: 404 });
        }

        const incident = await getIncidentCoordinatesById({ id });

        if (!incident) {
          return Response.json({ message: "Incident not found" }, { status: 404 });
        }

        if (!hasMapCoordinates(incident.latitude, incident.longitude)) {
          return Response.json({ message: "Invalid coordinates" }, { status: 400 });
        }

        const requestUrl = new URL(request.url);
        const version = buildMapVersion(incident.latitude, incident.longitude);
        const requestedVersion = requestUrl.searchParams.get("v");
        const requestedWidth = parseMapImageWidth(requestUrl.searchParams.get("w"));

        if (requestedVersion !== version) {
          // Old links and pages cached before the coordinates moved land on the current map.
          const redirectBase = buildMapImageUrl(id, incident.latitude, incident.longitude);
          const redirectLocation = requestedWidth === 640 ? `${redirectBase}&w=640` : redirectBase;
          return new Response(null, {
            status: 302,
            headers: {
              Location: redirectLocation,
              "Cache-Control": buildCacheControlHeader(ONE_MINUTE_SECONDS)
            }
          });
        }

        if (isFakeMediaEnabled()) {
          return buildFakeMediaResponse(
            buildFakeIncidentMapSvg(Number(incident.latitude), Number(incident.longitude))
          );
        }

        const sourceUrl = buildOriginalSourceUrl(id, version);
        const imgproxyUrl = buildImgproxyUrl(sourceUrl, requestedWidth);
        const acceptHeader = request.headers.get("accept");

        const imgproxyResponse = await fetch(imgproxyUrl, {
          headers: acceptHeader ? { Accept: acceptHeader } : undefined
        });

        if (!imgproxyResponse.ok) {
          const status = imgproxyResponse.status;

          if (status === 404) {
            return Response.json({ message: "Incident not found" }, { status: 404 });
          }

          if (status === 400) {
            return Response.json({ message: "Invalid coordinates" }, { status: 400 });
          }

          return Response.json({ message: "Failed to fetch map image" }, { status: 502 });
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
