import {
  getFirstValidCoordinatePair,
  resolveIncidentCoordinates,
  toCoordinateNumber
} from "@emergenciascr/lib/incidents/coordinates";
import { getIncidentTitle } from "@emergenciascr/lib/incidents/formatters";
import { buildIncidentSlug } from "@emergenciascr/lib/slug";
import {
  formatAddress,
  formatIncidentDetails,
  formatStationName,
  formatTypeLabel,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";

import { buildMapImageUrl } from "@/features/shared/server/media-url";

import type { HighlightedIncidentItem } from "../functions/get-highlighted-incidents";
import type { LatestIncidentItem } from "../functions/get-latest-incidents";
import type { getIncidents } from "@emergenciascr/db/queries/incidents";

type IncidentRow = Awaited<ReturnType<typeof getIncidents>>["data"][number];

function toIncidentLocation(incident: IncidentRow) {
  return {
    districtName: incident.districtName,
    cantonName: incident.cantonName,
    provinceName: incident.provinceName
  };
}

function buildIncidentMapImageUrl(incident: IncidentRow): string | null {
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

  if (!coordinates.hasStoredCoordinates) {
    return null;
  }

  return buildMapImageUrl(incident.id, coordinates.latitude, coordinates.longitude);
}

function resolveIncidentTypeCode(incident: IncidentRow): string | null {
  if (incident.specificIncidentTypeCode && incident.specificIncidentType) {
    return incident.specificIncidentTypeCode;
  }

  if (incident.specificDispatchIncidentCode && incident.specificDispatchIncidentType) {
    return incident.specificDispatchIncidentCode;
  }

  if (incident.incidentTypeCode && incident.incidentType) {
    return incident.incidentTypeCode;
  }

  if (incident.dispatchIncidentCode && incident.dispatchIncidentType) {
    return incident.dispatchIncidentCode;
  }

  return null;
}

function buildDispatchTypeName(incident: IncidentRow): string | null {
  if (!incident.dispatchIncidentCode || !incident.dispatchIncidentType) {
    return null;
  }

  return formatTypeLabel(incident.dispatchIncidentType);
}

export function mapHighlightedIncident(incident: IncidentRow): HighlightedIncidentItem {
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
    dispatchTypeName: buildDispatchTypeName(incident),
    dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
    dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0
  };
}

export function mapLatestIncident(incident: IncidentRow): LatestIncidentItem {
  const location = toIncidentLocation(incident);
  const rawTitle = getIncidentTitle(
    incident.importantDetails,
    incident.specificIncidentType,
    incident.incidentType,
    location
  );
  const fallbackCoordinates = getFirstValidCoordinatePair([
    {
      latitude: toCoordinateNumber(incident.responsibleStationLatitude),
      longitude: toCoordinateNumber(incident.responsibleStationLongitude)
    }
  ]);
  const resolvedCoordinates = resolveIncidentCoordinates({
    incidentId: incident.id,
    latitude: incident.latitude,
    longitude: incident.longitude,
    fallbackLatitude: fallbackCoordinates?.latitude,
    fallbackLongitude: fallbackCoordinates?.longitude
  });

  return {
    id: incident.id,
    slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
    title: getIncidentHeadline(
      incident.importantDetails,
      incident.specificIncidentType,
      incident.incidentType,
      location
    ),
    address: formatAddress(incident.address),
    responsibleStationName: incident.responsibleStation
      ? formatStationName(incident.responsibleStation)
      : null,
    incidentTimestamp: incident.incidentTimestamp.toISOString(),
    dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
    dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0,
    typeCode: resolveIncidentTypeCode(incident),
    latitude: resolvedCoordinates.latitude,
    longitude: resolvedCoordinates.longitude,
    isOpen: incident.isOpen
  };
}
