import { getStationIdByName, getStationIncidentsPerDay } from "@emergenciascr/db/queries/stations";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { stationNameSchema } from "@/features/stations/lib/types";

export const stationHeatmapInputSchema = z.object({
  name: stationNameSchema,
  days: z.number().int().min(1).max(365).default(365)
});

export type StationHeatmapDay = {
  date: string;
  count: number;
};

export type StationHeatmap = {
  data: StationHeatmapDay[];
  totalIncidents: number;
};

export type StationHeatmapInput = z.input<typeof stationHeatmapInputSchema>;

export const getStationHeatmap = createServerFn({ method: "GET" })
  .inputValidator(stationHeatmapInputSchema)
  .handler(async ({ data }): Promise<StationHeatmap> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return { data: [], totalIncidents: 0 };
    }

    const heatmapDays = await getStationIncidentsPerDay({ stationId: station.id, days: data.days });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      data: heatmapDays.map((day) => ({ date: day.date, count: day.count })),
      totalIncidents: heatmapDays.reduce((sum, day) => sum + day.count, 0)
    };
  });

export const stationHeatmapQueryOptions = (input: StationHeatmapInput) =>
  queryOptions({
    queryKey: ["stations", "heatmap", input] as const,
    queryFn: () => getStationHeatmap({ data: input })
  });
