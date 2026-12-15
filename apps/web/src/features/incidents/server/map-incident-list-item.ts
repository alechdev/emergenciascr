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

import { buildTypeImageUrl } from "@/features/shared/server/media-url";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";
import type { getIncidents } from "@emergenciascr/db/queries/incidents";

type IncidentRow = Awaited<ReturnType<typeof getIncidents>>["data"][number];

function buildIncidentType(code: string | null, name: string | null | undefined) {
  if (!code || !name) return null;
  return {
    name: formatTypeLabel(name),
    imageUrl: buildTypeImageUrl(code)
  };
}

export function mapIncidentListItem(incident: IncidentRow): IncidentListItem {
  const location = {
    districtName: incident.districtName,
    cantonName: incident.cantonName,
    provinceName: incident.provinceName
  };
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

  const coordinates = resolveIncidentCoordinates({
    incidentId: incident.id,
    latitude: incident.latitude,
    longitude: incident.longitude,
    coordinatesSource: incident.coordinatesSource,
    fallbackLatitude: fallbackCoordinates?.latitude,
    fallbackLongitude: fallbackCoordinates?.longitude
  });

  const generalActualType = buildIncidentType(incident.incidentTypeCode, incident.incidentType);
  const specificActualType = buildIncidentType(
    incident.specificIncidentTypeCode,
    incident.specificIncidentType
  );
  const specificDispatchType = buildIncidentType(
    incident.specificDispatchIncidentCode,
    incident.specificDispatchIncidentType
  );
  const dispatchType = buildIncidentType(
    incident.dispatchIncidentCode,
    incident.dispatchIncidentType
  );

  return {
    id: incident.id,
    slug: buildIncidentSlug(incident.id, rawTitle, incident.incidentTimestamp),
    title: getIncidentHeadline(
      incident.importantDetails,
      incident.specificIncidentType,
      incident.incidentType,
      location
    ),
    shortTitle: formatIncidentDetails(
      incident.importantDetails ||
        incident.specificIncidentType ||
        incident.incidentType ||
        "Incidente"
    ),
    address: formatAddress(incident.address),
    responsibleStationName: incident.responsibleStation
      ? formatStationName(incident.responsibleStation)
      : null,
    incidentTimestamp: incident.incidentTimestamp.toISOString(),
    dispatchedStationsCount: incident.dispatchedStationsCount ?? 0,
    dispatchedVehiclesCount: incident.dispatchedVehiclesCount ?? 0,
    imageUrl:
      specificActualType?.imageUrl ??
      specificDispatchType?.imageUrl ??
      generalActualType?.imageUrl ??
      dispatchType?.imageUrl ??
      null,
    isOpen: incident.isOpen,
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    isTemporaryCoordinates: coordinates.isTemporaryCoordinates,
    generalTypeLabel: generalActualType?.name ?? dispatchType?.name ?? null,
    typeLabel: specificActualType?.name ?? specificDispatchType?.name ?? "Tipo no disponible"
  };
}
