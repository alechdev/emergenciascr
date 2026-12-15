import { createWorker } from "@/lib/jobs";
import { type IncidentGeocodeJobData, incidentGeocodeQueue } from "@/queues/incidentGeocode.queue";
import {
  type GeocodeDeps,
  type GeocodeIncidentOutcome,
  geocodeIncident
} from "@/services/incidentGeocode.service";

export function createIncidentGeocodeWorker(deps: GeocodeDeps) {
  return createWorker<IncidentGeocodeJobData, GeocodeIncidentOutcome>(
    incidentGeocodeQueue.name,
    async (job) => {
      return geocodeIncident(deps, {
        incidentId: job.data.incidentId,
        jobId: job.id
      });
    },
    { concurrency: 2 }
  );
}
