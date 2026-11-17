import { createQueue } from "@/lib/jobs";

export const BACKFILL_DISCOVERY_JOB = "backfill-day";
export const BACKFILL_SYNC_JOB = "backfill-incident";

export const backfillDiscoveryQueue = createQueue<{ dayId: number }>("backfill-discovery", {
  attempts: 3,
  backoff: { type: "exponential", delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: true
});

export const backfillSyncQueue = createQueue<{ itemId: number }>("backfill-sync", {
  attempts: 3,
  backoff: { type: "exponential", delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: true
});
