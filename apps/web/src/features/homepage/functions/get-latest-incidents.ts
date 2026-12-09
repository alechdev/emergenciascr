import { getIncidents } from "@emergenciascr/db/queries/incidents";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { mapLatestIncident } from "@/features/homepage/server/map-homepage-incident";
import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

import type { IncidentCardItem } from "@/features/incidents/components/card";

const LATEST_INCIDENTS_PAGE_SIZE = 5;

export const latestIncidentsInputSchema = z.object({}).optional();

export type LatestIncidentItem = IncidentCardItem;

export const getLatestIncidents = createServerFn({ method: "GET" })
  .inputValidator(latestIncidentsInputSchema)
  .handler(async (): Promise<LatestIncidentItem[]> => {
    const { data: incidents } = await getIncidents({
      pageSize: LATEST_INCIDENTS_PAGE_SIZE,
      sort: ["id", "desc"]
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return incidents.map(mapLatestIncident);
  });

export const latestIncidentsQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "latest-incidents"] as const,
    queryFn: () => getLatestIncidents()
  });
