import { getSystemOverview } from "@emergenciascr/db/queries/stats";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const stationsOverviewInputSchema = z.object({}).optional();

export type StationOverview = {
  stationCount: number;
  activeVehicleCount: number;
  avgResponseTimeMinutes: number | null;
};

export const getStationsOverview = createServerFn({ method: "GET" })
  .inputValidator(stationsOverviewInputSchema)
  .handler(async (): Promise<StationOverview> => {
    const overview = await getSystemOverview();

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      stationCount: overview.stationCount,
      activeVehicleCount: overview.activeVehicleCount,
      avgResponseTimeMinutes: overview.avgResponseTimeMinutes
    };
  });

export const stationsOverviewQueryOptions = () =>
  queryOptions({
    queryKey: ["stations", "overview"] as const,
    queryFn: () => getStationsOverview()
  });
