import { getIncidentOgImageData } from "@emergenciascr/db/queries/incidents";
import { createFileRoute } from "@tanstack/react-router";

import { generateOgImage } from "@/features/incidents/server/og-image";
import { getIncidentStatistics } from "@/features/incidents/server/statistics";
import {
  buildCacheControlHeader,
  ONE_MINUTE_SECONDS
} from "@/features/shared/server/cache-control";

const THREE_HOURS_SECONDS = 3 * 60 * 60;

function incidentNotFound(): Response {
  return Response.json({ message: "Incident not found" }, { status: 404 });
}

export const Route = createFileRoute("/media/incidents/$id/og")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const id = Number(params.id);

        if (!Number.isInteger(id) || id <= 0) {
          return incidentNotFound();
        }

        const incident = await getIncidentOgImageData({ id });

        if (!incident) {
          return incidentNotFound();
        }

        const statistics = await getIncidentStatistics({
          incidentTimestamp: incident.incidentTimestamp,
          incidentCode: incident.incidentCode,
          specificIncidentCode: incident.specificIncidentCode,
          cantonId: incident.cantonId,
          cantonName: incident.canton?.name ?? null
        });

        const ttlSeconds = incident.isOpen ? ONE_MINUTE_SECONDS : THREE_HOURS_SECONDS;
        try {
          const ogResponse = await generateOgImage(incident, statistics);
          await ogResponse.ready;
          ogResponse.headers.set("Cache-Control", buildCacheControlHeader(ttlSeconds));
          return ogResponse;
        } catch (error) {
          console.error("Failed to generate incident OG image", { id, error });
          return new Response("Failed to generate image", { status: 500 });
        }
      }
    }
  }
});
