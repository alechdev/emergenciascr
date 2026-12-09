import {
  getFirstValidCoordinatePair,
  resolveIncidentCoordinates,
  toCoordinateNumber
} from "@emergenciascr/lib/incidents/coordinates";
import { getIncidentTitle } from "@emergenciascr/lib/incidents/formatters";
import { hasMapCoordinates } from "@emergenciascr/lib/incidents/map-utils";
import { buildIncidentSlug } from "@emergenciascr/lib/slug";
import {
  formatAddress,
  formatIncidentDetails,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";

import { buildMapImageUrl } from "@/features/shared/server/media-url";

import type { StationPageIncident } from "../functions/get-station-page";
import type { StationIncident } from "../lib/types";
import type { getIncidents } from "@emergenciascr/db/queries/incidents";

type IncidentRow = Awaited<ReturnType<typeof getIncidents>>["data"][number];

function toIncidentLocation(incident: IncidentRow) {
  return {
    districtName: incident.districtName,
    cantonName: incident.cantonName,
    provinceName: incident.provinceName
  };
}

export function buildIncidentMapImageUrl(incident: IncidentRow): string | null {
  const fallbackCoordinates = getFirstValidCoordinatePair([
    {
      latitude: toCoordinateNumber(incident.responsibleStationLatitude),
      longitude: toCoordinateNumber(incident.responsibleStationLongitude)
    }
  ]);
  const coordinates = resolveIncidentCoordinates({
    incidentId: incident.id,
    latitude: incident.latitude,
    longitude: incident.longitude,
    fallbackLatitude: fallbackCoordinates?.latitude,
    fallbackLongitude: fallbackCoordinates?.longitude
  });

  if (
    !coordinates.hasStoredCoordinates ||
    !hasMapCoordinates(coordinates.latitude, coordinates.longitude)
  ) {
    return null;
  }

  return buildMapImageUrl(incident.id, coordinates.latitude, coordinates.longitude);
}

export function mapStationIncident(incident: IncidentRow): StationIncident {
  const rawTitle = getIncidentTitle(
    incident.importantDetails,
    incident.specificIncidentType,
    incident.incidentType,
    toIncidentLocation(incident)
  );

  return {
    id: incident.id,
    slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
    importantDetails: formatIncidentDetails(incident.importantDetails),
    address: formatAddress(incident.address),
    incidentTimestamp: incident.incidentTimestamp.toISOString(),
    mapImageUrl: buildIncidentMapImageUrl(incident),
    dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
    dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0
  };
}

export function mapStationPageIncident(incident: IncidentRow): StationPageIncident {
  const location = toIncidentLocation(incident);
  const rawTitle = getIncidentTitle(
    incident.importantDetails,
    incident.specificIncidentType,
    incident.incidentType,
    location
  );

  return {
    slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
    title: getIncidentHeadline(
      incident.importantDetails,
      incident.specificIncidentType,
      incident.incidentType,
      location
    ),
    address: formatAddress(incident.address),
    incidentTimestamp: incident.incidentTimestamp.toISOString(),
    dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
    dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0
  };
}
