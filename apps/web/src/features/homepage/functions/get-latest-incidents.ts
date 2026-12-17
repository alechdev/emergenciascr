import { countIncidents, getIncidents } from "@emergenciascr/db/queries/incidents";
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
const HOURS_12_MS = 12 * 60 * 60 * 1000;
const HOURS_24_MS = 24 * 60 * 60 * 1000;

export const latestIncidentsInputSchema = z.object({}).optional();

export type LatestIncidentItem = IncidentCardItem & {
  latitude: number | null;
  longitude: number | null;
  isOpen: boolean;
};

export type LatestIncidentsPayload = {
  items: LatestIncidentItem[];
  last12HoursCount: number;
  last24HoursCount: number;
};

export const getLatestIncidents = createServerFn({ method: "GET" })
  .validator(latestIncidentsInputSchema)
  .handler(async (): Promise<LatestIncidentsPayload> => {
    const now = Date.now();
    const start12h = new Date(now - HOURS_12_MS);
    const start24h = new Date(now - HOURS_24_MS);

    const [{ data: incidents }, last12HoursCount, last24HoursCount] = await Promise.all([
      getIncidents({
        pageSize: LATEST_INCIDENTS_PAGE_SIZE,
        sort: ["id", "desc"]
      }),
      countIncidents({ start: start12h }),
      countIncidents({ start: start24h })
    ]);

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      items: incidents.map(mapLatestIncident),
      last12HoursCount,
      last24HoursCount
    };
  });

export const latestIncidentsQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "latest-incidents"] as const,
    queryFn: () => getLatestIncidents()
  });
