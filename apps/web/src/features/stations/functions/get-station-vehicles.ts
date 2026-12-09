import {
  getStationIdByName,
  getStationVehiclesWithStats
} from "@emergenciascr/db/queries/stations";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { stationNameInputSchema } from "@/features/stations/lib/types";

import type { StationNameInput } from "@/features/stations/lib/types";

export type StationVehicleStats = {
  incidentCount: number;
  avgResponseTimeSeconds: number | null;
};

export type StationVehicle = {
  id: number;
  internalNumber: string;
  plate: string;
  class: string;
  descriptionOperationalStatus: string;
  stats: StationVehicleStats;
};

export type StationVehicles = {
  vehicles: StationVehicle[];
};

export const getStationVehicles = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationVehicles> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return { vehicles: [] };
    }

    const vehicles = await getStationVehiclesWithStats({ stationId: station.id });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      vehicles: vehicles.map((vehicle) => ({
        id: vehicle.id,
        internalNumber: vehicle.internalNumber,
        plate: vehicle.plate,
        class: vehicle.class,
        descriptionOperationalStatus: vehicle.descriptionOperationalStatus,
        stats: {
          incidentCount: vehicle.stats.incidentCount,
          avgResponseTimeSeconds: vehicle.stats.avgResponseTimeSeconds
        }
      }))
    };
  });

export const stationVehiclesQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "vehicles", input] as const,
    queryFn: () => getStationVehicles({ data: input })
  });
