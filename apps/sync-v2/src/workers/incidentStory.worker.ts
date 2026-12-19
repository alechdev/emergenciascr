import { createWorker } from "@/lib/jobs";
import { type IncidentStoryJobData, incidentStoryQueue } from "@/queues/incidentStory.queue";
import {
  type IncidentStoryDeps,
  type SynthesizeIncidentStoryOutcome,
  synthesizeIncidentStory
} from "@/services/incidentStory.service";

export function createIncidentStoryWorker(deps: IncidentStoryDeps & { signal?: AbortSignal }) {
  return createWorker<IncidentStoryJobData, SynthesizeIncidentStoryOutcome>(
    incidentStoryQueue.name,
    async (job) => {
      const maxAttempts = job.opts.attempts ?? 1;
      const isLastAttempt = job.attemptsMade + 1 >= maxAttempts;
      return synthesizeIncidentStory(deps, {
        incidentId: job.data.incidentId,
        isLastAttempt,
        signal: deps.signal
      });
    },
    { concurrency: 2, lockDuration: 90_000 }
  );
}
