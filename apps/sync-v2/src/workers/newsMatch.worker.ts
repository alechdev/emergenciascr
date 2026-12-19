import { createWorker } from "@/lib/jobs";
import { type NewsMatchJobData, newsMatchQueue } from "@/queues/newsMatch.queue";
import {
  type MatchNewsArticleOutcome,
  type NewsMatchDeps,
  matchNewsArticle
} from "@/services/newsMatch.service";

export function createNewsMatchWorker(deps: NewsMatchDeps & { signal?: AbortSignal }) {
  return createWorker<NewsMatchJobData, MatchNewsArticleOutcome>(
    newsMatchQueue.name,
    async (job) => {
      const maxAttempts = job.opts.attempts ?? 1;
      const isLastAttempt = job.attemptsMade + 1 >= maxAttempts;
      return matchNewsArticle(deps, {
        articleId: job.data.articleId,
        isLastAttempt,
        signal: deps.signal
      });
    },
    { concurrency: 2, lockDuration: 150_000 }
  );
}
