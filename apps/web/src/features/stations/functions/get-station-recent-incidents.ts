import { getIncidents } from "@emergenciascr/db/queries/incidents";
import { getStationIdByName } from "@emergenciascr/db/queries/stations";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { stationNameInputSchema } from "@/features/stations/lib/types";
import { mapStationIncident } from "@/features/stations/server/map-station-incident";

import type { StationIncident, StationNameInput } from "@/features/stations/lib/types";

export type StationRecentIncidents = {
  incidents: StationIncident[];
};

export const getStationRecentIncidents = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationRecentIncidents> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return { incidents: [] };
    }

    const { data: incidents } = await getIncidents({
      pageSize: 5,
      sort: ["id", "desc"],
      stations: [station.id]
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return { incidents: incidents.map(mapStationIncident) };
  });

export const stationRecentIncidentsQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "recent-incidents", input] as const,
    queryFn: () => getStationRecentIncidents({ data: input })
  });
