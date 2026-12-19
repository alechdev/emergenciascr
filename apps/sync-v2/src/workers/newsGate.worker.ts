import { createWorker } from "@/lib/jobs";
import { type NewsGateJobData, newsGateQueue } from "@/queues/newsGate.queue";
import {
  type GateNewsArticleOutcome,
  type NewsGateDeps,
  gateNewsArticle
} from "@/services/newsGate.service";

export function createNewsGateWorker(deps: NewsGateDeps) {
  return createWorker<NewsGateJobData, GateNewsArticleOutcome>(
    newsGateQueue.name,
    async (job) => {
      const maxAttempts = job.opts.attempts ?? 1;
      const isLastAttempt = job.attemptsMade + 1 >= maxAttempts;
      return gateNewsArticle(deps, {
        articleId: job.data.articleId,
        isLastAttempt
      });
    },
    { concurrency: 4 }
  );
}
