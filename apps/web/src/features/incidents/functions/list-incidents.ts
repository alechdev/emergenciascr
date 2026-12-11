import { getIncidents } from "@emergenciascr/db/queries/incidents";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { mapIncidentListItem } from "@/features/incidents/server/map-incident-list-item";
import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

import type { IncidentCardItem } from "@/features/incidents/lib/types";

export const incidentsSortSchema = z.enum([
  "newest",
  "oldest",
  "most-dispatched",
  "least-dispatched"
]);

export const incidentsListInputSchema = z.object({
  pageSize: z.number().int().min(1).max(100).default(100),
  sort: incidentsSortSchema.default("newest"),
  q: z.string().optional(),
  start: z.iso.datetime({ offset: true }).optional(),
  end: z.iso.datetime({ offset: true }).optional(),
  stations: z.array(z.number().int()).optional(),
  types: z.array(z.string()).optional(),
  open: z.boolean().optional(),
  bounds: z
    .object({
      north: z.number(),
      south: z.number(),
      east: z.number(),
      west: z.number()
    })
    .optional()
});

export type IncidentsSort = z.infer<typeof incidentsSortSchema>;
export type IncidentsListInput = z.input<typeof incidentsListInputSchema>;
export type IncidentsListParams = z.output<typeof incidentsListInputSchema>;

export type IncidentListItem = IncidentCardItem & {
  shortTitle: string;
  isOpen: boolean;
  latitude: number;
  longitude: number;
  isTemporaryCoordinates: boolean;
  generalTypeLabel: string | null;
  typeLabel: string;
};

export type IncidentsList = {
  data: IncidentListItem[];
};

function sortToTuple(sort: IncidentsSort): string[] {
  switch (sort) {
    case "oldest":
      return ["id", "asc"];
    case "most-dispatched":
      return ["totalDispatched", "desc"];
    case "least-dispatched":
      return ["totalDispatched", "asc"];
    case "newest":
    default:
      return ["id", "desc"];
  }
}

export const listIncidents = createServerFn({ method: "GET" })
  .inputValidator(incidentsListInputSchema)
  .handler(async ({ data }): Promise<IncidentsList> => {
    const { data: incidents } = await getIncidents({
      pageSize: data.pageSize,
      sort: sortToTuple(data.sort),
      q: data.q,
      start: data.start ? new Date(data.start) : null,
      end: data.end ? new Date(data.end) : null,
      stations: data.stations,
      types: data.types,
      open: data.open,
      bounds: data.bounds
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return { data: incidents.map(mapIncidentListItem) };
  });

export const incidentsListQueryOptions = (input: IncidentsListInput = {}) =>
  queryOptions({
    queryKey: ["incidents", "list", input] as const,
    queryFn: () => listIncidents({ data: input })
  });
