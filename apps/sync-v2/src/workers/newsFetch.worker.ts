import { createWorker } from "@/lib/jobs";
import {
  NEWS_FETCH_JOB_NAME,
  NEWS_REMATCH_JOB_NAME,
  type NewsFetchJobData,
  newsFetchQueue
} from "@/queues/newsFetch.queue";
import {
  type NewsFetchDeps,
  type NewsRematchSummary,
  type OutletFetchSummary,
  fetchAllOutletsNews,
  fetchOutletNews,
  scheduleNewsRematches
} from "@/services/newsFetch.service";

export type NewsFetchWorkerOutcome = OutletFetchSummary[] | OutletFetchSummary | NewsRematchSummary;

export function createNewsFetchWorker(deps: NewsFetchDeps & { signal?: AbortSignal }) {
  return createWorker<NewsFetchJobData, NewsFetchWorkerOutcome>(
    newsFetchQueue.name,
    async (job) => {
      if (job.name === NEWS_REMATCH_JOB_NAME) {
        return scheduleNewsRematches(deps);
      }
      if (job.name === NEWS_FETCH_JOB_NAME && job.data?.outlet) {
        return fetchOutletNews(deps, job.data.outlet, deps.signal);
      }
      return fetchAllOutletsNews(deps, deps.signal);
    },
    { concurrency: 1 }
  );
}
