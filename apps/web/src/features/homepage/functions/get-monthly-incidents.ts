import {
  getMonthlyIncidentsByParentType,
  type MonthlyIncidentsByParentTypeResult
} from "@emergenciascr/db/queries/stats";
import { formatTypeLabel } from "@emergenciascr/lib/spelling/incident-text";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export type MonthlyIncidentsData = MonthlyIncidentsByParentTypeResult;

export const getMonthlyIncidents = createServerFn({ method: "GET" }).handler(
  async (): Promise<MonthlyIncidentsData> => {
    const result = await getMonthlyIncidentsByParentType();

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      ...result,
      parentTypes: result.parentTypes.map((type) => ({
        ...type,
        name: formatTypeLabel(type.name)
      }))
    };
  }
);

export const monthlyIncidentsQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "monthly-incidents"] as const,
    queryFn: () => getMonthlyIncidents()
  });
