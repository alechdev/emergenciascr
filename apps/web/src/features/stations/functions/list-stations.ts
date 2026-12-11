import { getStationsList } from "@emergenciascr/db/queries/stations";
import { formatAddress, formatStationName } from "@emergenciascr/lib/spelling/incident-text";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { buildStationImageUrl } from "@/features/shared/server/media-url";

export const stationsListSortFieldSchema = z.enum(["name", "stationKey"]);
export const stationsListSortDirectionSchema = z.enum(["asc", "desc"]);

export const stationsListInputSchema = z.object({
  limit: z.number().int().min(1).max(100).default(20),
  page: z.number().int().min(1).default(1),
  sort: z.tuple([stationsListSortFieldSchema, stationsListSortDirectionSchema]).optional(),
  q: z.string().trim().optional(),
  operative: z.boolean().optional()
});

export type StationsListSortField = z.infer<typeof stationsListSortFieldSchema>;
export type StationsListSortDirection = z.infer<typeof stationsListSortDirectionSchema>;
export type StationsListSort = [StationsListSortField, StationsListSortDirection];
export type StationsListInput = z.input<typeof stationsListInputSchema>;
export type StationsListParams = z.output<typeof stationsListInputSchema>;

export type StationListItem = {
  id: number;
  name: string;
  displayName: string;
  stationKey: string;
  address: string | null;
  imageUrl: string;
};

export type StationsListMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type StationsList = {
  data: StationListItem[];
  meta: StationsListMeta;
};

export const listStations = createServerFn({ method: "GET" })
  .inputValidator(stationsListInputSchema)
  .handler(async ({ data }): Promise<StationsList> => {
    const { data: stations, meta } = await getStationsList({
      limit: data.limit,
      page: data.page,
      sort: data.sort ? [...data.sort] : [],
      q: data.q,
      operative: data.operative
    });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      data: stations.map(
        (station): StationListItem => ({
          id: station.id,
          name: station.name,
          displayName: formatStationName(station.name),
          stationKey: station.stationKey,
          address: station.address ? formatAddress(station.address) : null,
          imageUrl: buildStationImageUrl(station.name, station.stationKey)
        })
      ),
      meta
    };
  });

export const stationsListQueryOptions = (input: StationsListInput = {}) =>
  queryOptions({
    queryKey: ["stations", "list", input] as const,
    queryFn: () => listStations({ data: input })
  });

export const stationsInfiniteListQueryOptions = (input: Omit<StationsListInput, "page"> = {}) =>
  infiniteQueryOptions({
    queryKey: ["stations", "infinite-list", input] as const,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listStations({ data: { ...input, page: pageParam } }),
    getNextPageParam: (lastPage) => (lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined)
  });
