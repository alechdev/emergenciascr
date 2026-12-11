import { getIncidents } from "@emergenciascr/db/queries/incidents";
import {
  getStationByName,
  getStationCollaborations,
  getStationIncidentsPerDay,
  getStationVehiclesWithStats
} from "@emergenciascr/db/queries/stations";
import { formatAddress, formatStationName } from "@emergenciascr/lib/spelling/incident-text";
import { createServerFn } from "@tanstack/react-start";

import { buildStationImageUrl } from "@/features/shared/server/media-url";
import { stationNameInputSchema } from "@/features/stations/lib/types";
import { mapStationPageIncident } from "@/features/stations/server/map-station-incident";

export type StationPageIncident = {
  slug: string;
  title: string;
  address: string;
  incidentTimestamp: string;
  dispatchedStationsCount: number;
  dispatchedVehiclesCount: number;
};

export type StationPageCollaboration = {
  name: string;
  displayName: string;
  stationKey: string;
  collaborationCount: number;
};

export type StationPageVehicle = {
  internalNumber: string;
  plate: string;
  class: string;
  descriptionOperationalStatus: string;
  stats: {
    incidentCount: number;
    avgResponseTimeSeconds: number | null;
  };
};

export type StationPageStation = {
  id: number;
  name: string;
  displayName: string;
  stationKey: string;
  radioChannel: string | null;
  latitude: string;
  longitude: string;
  address: string | null;
  phoneNumber: string | null;
  fax: string | null;
  email: string | null;
  isOperative: boolean | null;
  imageUrl: string;
};

export type StationPageData = {
  station: StationPageStation;
  yearIncidentCount: number;
  highlightedIncidents: StationPageIncident[];
  recentIncidents: StationPageIncident[];
  collaborations: StationPageCollaboration[];
  vehicles: StationPageVehicle[];
};

export const getStationPage = createServerFn({ method: "GET" })
  .inputValidator(stationNameInputSchema)
  .handler(async ({ data }): Promise<StationPageData | null> => {
    const station = await getStationByName({ name: data.name });
    if (!station) {
      return null;
    }

    const [heatmapDays, highlighted, recent, collaborations, vehicles] = await Promise.all([
      getStationIncidentsPerDay({ stationId: station.id, days: 365 }),
      getIncidents({
        pageSize: 6,
        sort: ["totalDispatched", "desc"],
        stations: [station.id]
      }),
      getIncidents({
        pageSize: 5,
        sort: ["id", "desc"],
        stations: [station.id]
      }),
      getStationCollaborations({ stationId: station.id }),
      getStationVehiclesWithStats({ stationId: station.id })
    ]);

    return {
      station: {
        id: station.id,
        name: station.name,
        displayName: formatStationName(station.name),
        stationKey: station.stationKey,
        radioChannel: station.radioChannel,
        latitude: station.latitude,
        longitude: station.longitude,
        address: station.address ? formatAddress(station.address) : null,
        phoneNumber: station.phoneNumber,
        fax: station.fax,
        email: station.email,
        isOperative: station.isOperative,
        imageUrl: buildStationImageUrl(station.name, station.stationKey)
      },
      yearIncidentCount: heatmapDays.reduce((sum, day) => sum + day.count, 0),
      highlightedIncidents: highlighted.data.map(mapStationPageIncident),
      recentIncidents: recent.data.map(mapStationPageIncident),
      collaborations: collaborations.map((collaboration) => ({
        name: collaboration.name,
        displayName: formatStationName(collaboration.name),
        stationKey: collaboration.stationKey,
        collaborationCount: collaboration.collaborationCount
      })),
      vehicles: vehicles.map((vehicle) => ({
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
