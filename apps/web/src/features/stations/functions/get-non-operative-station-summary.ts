import { getIncidents } from "@emergenciascr/db/queries/incidents";
import {
  getNonOperativeStationStats,
  getStationCollaborations,
  getStationIdByName
} from "@emergenciascr/db/queries/stations";
import { formatStationName, formatTypeName } from "@emergenciascr/lib/spelling/incident-text";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { stationNameInputSchema } from "@/features/stations/lib/types";
import { mapStationPageIncident } from "@/features/stations/server/map-station-incident";

import type { StationNameInput } from "@/features/stations/lib/types";

export type NonOperativeStationSummary = {
  yearIncidentCount: number;
  totalIncidentCount: number;
  vehicleCount: number;
  mostCommonIncidentType: string | null;
  lastIncident: {
    slug: string;
    title: string;
    incidentTimestamp: string;
  } | null;
  topCollaborations: Array<{
    name: string;
    displayName: string;
  }>;
};

const EMPTY_SUMMARY: NonOperativeStationSummary = {
  yearIncidentCount: 0,
  totalIncidentCount: 0,
  vehicleCount: 0,
  mostCommonIncidentType: null,
  lastIncident: null,
  topCollaborations: []
};

export const getNonOperativeStationSummary = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<NonOperativeStationSummary> => {
    const station = await getStationIdByName({ name: data.name });
    if (!station) {
      return EMPTY_SUMMARY;
    }

    const stats = await getNonOperativeStationStats({ stationId: station.id });

    let lastIncident: NonOperativeStationSummary["lastIncident"] = null;
    let topCollaborations: NonOperativeStationSummary["topCollaborations"] = [];

    if (stats.totalIncidentCount > 0) {
      const [recentResult, collaborations] = await Promise.all([
        getIncidents({
          pageSize: 1,
          sort: ["id", "desc"],
          stations: [station.id]
        }),
        getStationCollaborations({ stationId: station.id })
      ]);

      const latest = recentResult.data[0];
      if (latest) {
        const mapped = mapStationPageIncident(latest);
        lastIncident = {
          slug: mapped.slug,
          title: mapped.title,
          incidentTimestamp: mapped.incidentTimestamp
        };
      }

      topCollaborations = collaborations.slice(0, 3).map((collaboration) => ({
        name: collaboration.name,
        displayName: formatStationName(collaboration.name)
      }));
    }

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      yearIncidentCount: stats.yearIncidentCount,
      totalIncidentCount: stats.totalIncidentCount,
      vehicleCount: stats.vehicleCount,
      mostCommonIncidentType: stats.mostCommonIncidentType
        ? formatTypeName(stats.mostCommonIncidentType)
        : null,
      lastIncident,
      topCollaborations
    };
  });

export const nonOperativeStationSummaryQueryOptions = (input: StationNameInput) =>
  queryOptions({
    queryKey: ["stations", "non-operative-summary", input] as const,
    queryFn: () => getNonOperativeStationSummary({ data: input })
  });
