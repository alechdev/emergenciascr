import { createQueue, removeFinishedJob } from "@/lib/jobs";

import type { Queue } from "bullmq";

export interface IncidentStoryJobData {
  incidentId: number;
}

export const INCIDENT_STORY_JOB_NAME = "incident-story";

/**
 * Short debounce so multiple outlets matched during the same fetch sweep coalesce into
 * a single synthesis run rather than rewriting the story back-to-back.
 */
export const DEFAULT_STORY_DEBOUNCE_MS = 2 * 60 * 1000;

export function incidentStoryJobId(incidentId: number): string {
  return `incident-story-${incidentId}`;
}

export function incidentStoryFollowupJobId(incidentId: number): string {
  return `incident-story-${incidentId}-followup`;
}

export const incidentStoryQueue = createQueue<IncidentStoryJobData>("incident-story", {
  removeOnComplete: 200,
  removeOnFail: 200,
  attempts: 2,
  backoff: { type: "exponential", delay: 60 * 1000 }
});

export interface IncidentStoryScheduler {
  /**
   * Enqueues a debounced story synthesis job if none is already pending/delayed for this
   * incident. If a synthesis job is currently `active`, schedules a single debounced follow-up
   * job so newly matched articles arriving mid-run are never dropped. Returns true if added.
   */
  schedule(incidentId: number, options?: { delayMs?: number }): Promise<boolean>;
}

export function createIncidentStoryScheduler(
  queue: Queue<IncidentStoryJobData> = incidentStoryQueue
): IncidentStoryScheduler {
  return {
    async schedule(incidentId, options) {
      const primaryId = incidentStoryJobId(incidentId);
      const delay = options?.delayMs ?? DEFAULT_STORY_DEBOUNCE_MS;
      const existing = await queue.getJob(primaryId);
      if (existing) {
        const state = await existing.getState();
        if (state === "active") {
          const followupId = incidentStoryFollowupJobId(incidentId);
          const followupPending = await removeFinishedJob(queue as Queue, followupId);
          if (followupPending) return false;
          await queue.add(INCIDENT_STORY_JOB_NAME, { incidentId }, { jobId: followupId, delay });
          return true;
        }
        if (state === "waiting" || state === "delayed") {
          return false;
        }
        await existing.remove().catch(() => {});
      }
      await queue.add(INCIDENT_STORY_JOB_NAME, { incidentId }, { jobId: primaryId, delay });
      return true;
    }
  };
}
