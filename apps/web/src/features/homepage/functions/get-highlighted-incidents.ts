import { getIncidents } from "@emergenciascr/db/queries/incidents";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { mapHighlightedIncident } from "@/features/homepage/server/map-homepage-incident";
import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const highlightedIncidentsInputSchema = z.object({
  timeRange: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)])
});

export type HighlightedIncidentItem = {
  id: number;
  slug: string;
  importantDetails: string;
  address: string;
  incidentTimestamp: string;
  mapImageUrl: string | null;
  dispatchTypeName: string | null;
  dispatchedStationsCount: number;
  dispatchedVehiclesCount: number;
};

export type HighlightedIncidentsInput = z.input<typeof highlightedIncidentsInputSchema>;

export const getHighlightedIncidents = createServerFn({ method: "GET" })
  .inputValidator(highlightedIncidentsInputSchema)
  .handler(async ({ data }): Promise<HighlightedIncidentItem[]> => {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - data.timeRange);

    const { data: incidents } = await getIncidents({
      pageSize: 6,
      sort: ["totalDispatched", "desc"],
      start,
      end
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return incidents.map(mapHighlightedIncident);
  });

export const highlightedIncidentsQueryOptions = (input: HighlightedIncidentsInput) =>
  queryOptions({
    queryKey: ["homepage", "highlighted-incidents", input] as const,
    queryFn: () => getHighlightedIncidents({ data: input })
  });
