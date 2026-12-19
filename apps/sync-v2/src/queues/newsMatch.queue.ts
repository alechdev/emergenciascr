import { createQueue, removeFinishedJob } from "@/lib/jobs";

import type { Queue } from "bullmq";

export interface NewsMatchJobData {
  articleId: number;
}

export const NEWS_MATCH_JOB_NAME = "news-match";

export function newsMatchJobId(articleId: number): string {
  return `news-match-${articleId}`;
}

export const newsMatchQueue = createQueue<NewsMatchJobData>("news-match", {
  removeOnComplete: 200,
  removeOnFail: 200,
  attempts: 2,
  backoff: { type: "exponential", delay: 60 * 1000 }
});

export interface NewsMatchScheduler {
  /** Enqueues an incident-matching job if none is pending for this article. Returns true if added. */
  schedule(articleId: number): Promise<boolean>;
}

export function createNewsMatchScheduler(
  queue: Queue<NewsMatchJobData> = newsMatchQueue
): NewsMatchScheduler {
  return {
    async schedule(articleId) {
      const jobId = newsMatchJobId(articleId);
      const pending = await removeFinishedJob(queue as Queue, jobId);
      if (pending) return false;
      await queue.add(NEWS_MATCH_JOB_NAME, { articleId }, { jobId });
      return true;
    }
  };
}
