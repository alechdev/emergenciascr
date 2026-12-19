import { createQueue } from "@/lib/jobs";

import type { NewsOutlet } from "@emergenciascr/db/schema";

export interface NewsFetchJobData {
  /** When omitted, polls all configured outlets. */
  outlet?: NewsOutlet;
}

/** Every 10 minutes: poll all Costa Rican news outlets for new articles. */
export const NEWS_FETCH_JOB_NAME = "news-fetch";
/** Every 30 minutes: re-queue recent unmatched articles for another matching pass. */
export const NEWS_REMATCH_JOB_NAME = "news-rematch";

// Scheduled jobs: a failed run is not retried since the next tick covers it.
export const newsFetchQueue = createQueue<NewsFetchJobData>("news-fetch", {
  removeOnComplete: 20,
  removeOnFail: 20,
  attempts: 1
});
