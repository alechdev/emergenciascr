import { getIncidentsByHourRange } from "@emergenciascr/db/queries/stats";
import { startOfCostaRicaHour } from "@emergenciascr/lib/costa-rica-time";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

const HOUR_IN_MS = 60 * 60 * 1000;

export const incidentsByHourInputSchema = z.object({
  timeRange: z.union([z.literal(24), z.literal(48), z.literal(72)])
});

export type HourlyIncidents = {
  hourStart: string;
  hourLabel: string;
  hoursAgo: number;
  incidents: number;
};

export type IncidentsByHourInput = z.input<typeof incidentsByHourInputSchema>;

export const getIncidentsByHour = createServerFn({ method: "GET" })
  .inputValidator(incidentsByHourInputSchema)
  .handler(async ({ data }): Promise<HourlyIncidents[]> => {
    const endDate = new Date();
    const startDate = new Date(
      startOfCostaRicaHour(endDate).getTime() - (data.timeRange - 1) * HOUR_IN_MS
    );

    const hours = await getIncidentsByHourRange({ startDate, endDate });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return hours.map((hour) => ({
      hourStart: hour.hourStart,
      hourLabel: hour.hourLabel,
      hoursAgo: hour.hoursAgo,
      incidents: hour.incidents
    }));
  });

export const incidentsByHourQueryOptions = (input: IncidentsByHourInput) =>
  queryOptions({
    queryKey: ["homepage", "incidents-by-hour", input] as const,
    queryFn: () => getIncidentsByHour({ data: input })
  });
