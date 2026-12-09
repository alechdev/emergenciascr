import { getIncidentsByType as getIncidentsByTypeStats } from "@emergenciascr/db/queries/stats";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const incidentsByTypeInputSchema = z.object({
  timeRange: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]),
  limit: z.number().int().min(1).max(12).default(6)
});

export type IncidentTypeCount = {
  code: string | null;
  name: string;
  count: number;
};

export type IncidentsByTypeInput = z.input<typeof incidentsByTypeInputSchema>;

export const getIncidentsByType = createServerFn({ method: "GET" })
  .inputValidator(incidentsByTypeInputSchema)
  .handler(async ({ data }): Promise<IncidentTypeCount[]> => {
    const endDate = new Date();
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - data.timeRange);

    const types = await getIncidentsByTypeStats({
      startDate,
      endDate,
      limit: data.limit
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return types.map((type) => ({
      code: type.code,
      name: type.name,
      count: type.count
    }));
  });

export const incidentsByTypeQueryOptions = (input: IncidentsByTypeInput) =>
  queryOptions({
    queryKey: ["homepage", "incidents-by-type", input] as const,
    queryFn: () => getIncidentsByType({ data: input })
  });
