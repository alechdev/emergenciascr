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

export type StationHighlightedIncidents = {
  incidents: StationIncident[];
};

export const getStationHighlightedIncidents = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationHighlightedIncidents> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return { incidents: [] };
    }

    const { data: incidents } = await getIncidents({
      pageSize: 6,
      sort: ["totalDispatched", "desc"],
      stations: [station.id]
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return { incidents: incidents.map(mapStationIncident) };
  });

export const stationHighlightedIncidentsQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "highlighted-incidents", input] as const,
    queryFn: () => getStationHighlightedIncidents({ data: input })
  });
