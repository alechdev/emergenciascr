import { createQueue, removeFinishedJob } from "@/lib/jobs";

import type { Queue } from "bullmq";

export interface IncidentGeocodeJobData {
  incidentId: number;
}

export const INCIDENT_GEOCODE_JOB_NAME = "incident-geocode";

export function incidentGeocodeJobId(incidentId: number): string {
  return `incident-geocode-${incidentId}`;
}

export const incidentGeocodeQueue = createQueue<IncidentGeocodeJobData>("incident-geocode", {
  removeOnComplete: 100,
  removeOnFail: 100,
  attempts: 2,
  backoff: { type: "exponential", delay: 60 * 1000 }
});

export interface GeocodeScheduler {
  /** Enqueues a geocoding job if none is pending for this incident. Returns true if added. */
  schedule(incidentId: number): Promise<boolean>;
}

export function createGeocodeScheduler(
  queue: Queue<IncidentGeocodeJobData> = incidentGeocodeQueue
): GeocodeScheduler {
  return {
    async schedule(incidentId) {
      const jobId = incidentGeocodeJobId(incidentId);
      const pending = await removeFinishedJob(queue as Queue, jobId);
      if (pending) return false;
      await queue.add(INCIDENT_GEOCODE_JOB_NAME, { incidentId }, { jobId });
      return true;
    }
  };
}
