import {
  getStationCollaborations as getStationCollaborationsData,
  getStationIdByName
} from "@emergenciascr/db/queries/stations";
import { formatStationName } from "@emergenciascr/lib/spelling/incident-text";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { buildStationImageUrl } from "@/features/shared/server/media-url";
import { stationNameInputSchema } from "@/features/stations/lib/types";

import type { StationNameInput } from "@/features/stations/lib/types";

export type StationCollaboration = {
  id: number;
  name: string;
  displayName: string;
  stationKey: string;
  imageUrl: string;
  collaborationCount: number;
};

export type StationCollaborations = {
  collaborations: StationCollaboration[];
};

export const getStationCollaborations = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationCollaborations> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return { collaborations: [] };
    }

    const collaborations = await getStationCollaborationsData({ stationId: station.id });

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      collaborations: collaborations.map((collaboration) => ({
        id: collaboration.id,
        name: collaboration.name,
        displayName: formatStationName(collaboration.name),
        stationKey: collaboration.stationKey,
        imageUrl: buildStationImageUrl(collaboration.name, collaboration.stationKey),
        collaborationCount: collaboration.collaborationCount
      }))
    };
  });

export const stationCollaborationsQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "collaborations", input] as const,
    queryFn: () => getStationCollaborations({ data: input })
  });
