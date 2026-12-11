import { countIncidents } from "@emergenciascr/db/queries/incidents";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const incidentsCountInputSchema = z.object({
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

export type IncidentsCountInput = z.input<typeof incidentsCountInputSchema>;

export type IncidentsCount = {
  total: number;
};

export const getIncidentsCount = createServerFn({ method: "GET" })
  .inputValidator(incidentsCountInputSchema)
  .handler(async ({ data }): Promise<IncidentsCount> => {
    const total = await countIncidents({
      q: data.q,
      start: data.start ? new Date(data.start) : null,
      end: data.end ? new Date(data.end) : null,
      stations: data.stations,
      types: data.types,
      open: data.open,
      bounds: data.bounds
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return { total };
  });

export const incidentsCountQueryOptions = (input: IncidentsCountInput = {}) =>
  queryOptions({
    queryKey: ["incidents", "count", input] as const,
    queryFn: () => getIncidentsCount({ data: input })
  });
