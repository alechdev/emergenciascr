import { createQueue, removeFinishedJob } from "@/lib/jobs";

import type { Queue } from "bullmq";

export interface NewsGateJobData {
  articleId: number;
}

export const NEWS_GATE_JOB_NAME = "news-gate";

export function newsGateJobId(articleId: number): string {
  return `news-gate-${articleId}`;
}

export const newsGateQueue = createQueue<NewsGateJobData>("news-gate", {
  removeOnComplete: 200,
  removeOnFail: 200,
  attempts: 3,
  backoff: { type: "exponential", delay: 30 * 1000 }
});

export interface NewsGateScheduler {
  /** Enqueues a decision-gate job if none is pending for this article. Returns true if added. */
  schedule(articleId: number): Promise<boolean>;
}

export function createNewsGateScheduler(
  queue: Queue<NewsGateJobData> = newsGateQueue
): NewsGateScheduler {
  return {
    async schedule(articleId) {
      const jobId = newsGateJobId(articleId);
      const pending = await removeFinishedJob(queue as Queue, jobId);
      if (pending) return false;
      await queue.add(NEWS_GATE_JOB_NAME, { articleId }, { jobId });
      return true;
    }
  };
}
