import { formatAddress, formatStationName } from "@api/lib/spelling/incident-text";
import { buildStationImageUrl } from "@api/lib/url-builder";
import { getStationByName } from "@bomberoscr/db/queries/stations";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { stationNameInputSchema } from "@/features/stations/lib/types";

import type { StationNameInput } from "@/features/stations/lib/types";

export type StationProfile = {
  id: number;
  name: string;
  displayName: string;
  stationKey: string;
  latitude: string;
  longitude: string;
  address: string | null;
  phoneNumber: string | null;
  email: string | null;
  isOperative: boolean | null;
  imageUrl: string;
};

export const getStationProfile = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationProfile | null> => {
    const station = await getStationByName({ name: data.name });
    if (!station) {
      return null;
    }

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      id: station.id,
      name: station.name,
      displayName: formatStationName(station.name),
      stationKey: station.stationKey,
      latitude: station.latitude,
      longitude: station.longitude,
      address: station.address ? formatAddress(station.address) : null,
      phoneNumber: station.phoneNumber,
      email: station.email,
      isOperative: station.isOperative,
      imageUrl: buildStationImageUrl(station.name)
    };
  });

export const stationProfileQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "profile", input] as const,
    queryFn: () => getStationProfile({ data: input })
  });
