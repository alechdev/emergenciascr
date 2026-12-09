import { getStationsList } from "@emergenciascr/db/queries/stations";
import { formatStationName } from "@emergenciascr/lib/spelling/incident-text";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const filterStationsListInputSchema = z.object({}).optional();

export type FilterStation = {
  id: number;
  displayName: string;
};

export const listFilterStations = createServerFn({ method: "GET" })
  .inputValidator(filterStationsListInputSchema)
  .handler(async (): Promise<FilterStation[]> => {
    const { data } = await getStationsList({
      limit: 100,
      page: 1,
      sort: ["name", "asc"],
      operative: true
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return data.map((station) => ({
      id: station.id,
      displayName: formatStationName(station.name)
    }));
  });

export const filterStationsQueryOptions = () =>
  queryOptions({
    queryKey: ["incidents", "filter-stations"] as const,
    queryFn: () => listFilterStations(),
    staleTime: Infinity
  });
