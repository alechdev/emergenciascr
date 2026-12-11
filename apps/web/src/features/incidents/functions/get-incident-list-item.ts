import { getIncidents } from "@emergenciascr/db/queries/incidents";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { mapIncidentListItem } from "@/features/incidents/server/map-incident-list-item";
import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

export const incidentListItemInputSchema = z.object({
  id: z.number().int().positive()
});

export const getIncidentListItem = createServerFn({ method: "GET" })
  .inputValidator(incidentListItemInputSchema)
  .handler(async ({ data }): Promise<IncidentListItem | null> => {
    const { data: incidents } = await getIncidents({
      ids: [data.id],
      pageSize: 1,
      sort: ["id", "desc"]
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    const incident = incidents[0];
    return incident ? mapIncidentListItem(incident) : null;
  });

export const incidentListItemQueryOptions = (id: number) =>
  queryOptions({
    queryKey: ["incidents", "list-item", id] as const,
    queryFn: () => getIncidentListItem({ data: { id } })
  });
