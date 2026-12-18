import { getIncidentArchiveSummary } from "@emergenciascr/db/queries/stats";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { setServerFnCacheControl } from "@/features/shared/server/cache-control";

const ONE_HOUR_SECONDS = 60 * 60;

export type IncidentArchiveSummaryPayload = {
  totalIncidents: number;
  oldestIncidentTimestamp: string | null;
};

export const getIncidentArchiveSummaryFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<IncidentArchiveSummaryPayload> => {
    const summary = await getIncidentArchiveSummary();
    setServerFnCacheControl(ONE_HOUR_SECONDS);
    return summary;
  }
);

export const incidentArchiveSummaryQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "incident-archive-summary"] as const,
    queryFn: () => getIncidentArchiveSummaryFn()
  });
