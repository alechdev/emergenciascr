import { getDailyResponseTimes as getDailyResponseTimesStats } from "@emergenciascr/db/queries/stats";
import { startOfCostaRicaDay } from "@emergenciascr/lib/costa-rica-time";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const dailyResponseTimesInputSchema = z.object({
  timeRange: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)])
});

export type DailyResponseTime = {
  date: string;
  averageResponseTimeSeconds: number;
};

export type DailyResponseTimesInput = z.input<typeof dailyResponseTimesInputSchema>;

export const getDailyResponseTimes = createServerFn({ method: "GET" })
  .inputValidator(dailyResponseTimesInputSchema)
  .handler(async ({ data }): Promise<DailyResponseTime[]> => {
    const endDate = new Date();
    const startDate = startOfCostaRicaDay(endDate, -(data.timeRange - 1));

    const days = await getDailyResponseTimesStats({ startDate, endDate });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return days.map((day) => ({
      date: day.date,
      averageResponseTimeSeconds: day.averageResponseTimeSeconds
    }));
  });

export const dailyResponseTimesQueryOptions = (input: DailyResponseTimesInput) =>
  queryOptions({
    queryKey: ["homepage", "daily-response-times", input] as const,
    queryFn: () => getDailyResponseTimes({ data: input })
  });
