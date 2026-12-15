import { resolveIncidentCoordinates } from "@emergenciascr/lib/incidents/coordinates";
import { toIsoStringOrNull } from "@emergenciascr/lib/incidents/formatters";
import {
  formatAddress,
  formatCantonName,
  formatDistrictName,
  formatIncidentDetails,
  formatProvinceName,
  formatStationName,
  formatTypeLabel,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";

import type {
  DispatchedStation,
  DispatchedVehicle,
  IncidentDetail,
  IncidentSummary
} from "../schemas/v1/incidents";
import type {
  IncidentV1Detail,
  IncidentV1DispatchedVehicle,
  IncidentV1ListItem,
  IncidentV1Type
} from "@emergenciascr/db/queries/incidents-v1";

function toTypeRef(type: IncidentV1Type | null): { code: string; name: string } | null {
  if (!type) return null;

  return {
    code: type.code,
    name: formatTypeLabel(type.name ?? type.code)
  };
}

function mapLocation(incident: IncidentV1ListItem): IncidentSummary["location"] {
  return {
    province: incident.provinceName ? formatProvinceName(incident.provinceName) : null,
    canton: incident.cantonName ? formatCantonName(incident.cantonName) : null,
    district: incident.districtName
      ? formatDistrictName(incident.districtName, incident.cantonName)
      : null
  };
}

function mapCoordinates(incident: IncidentV1ListItem): IncidentSummary["coordinates"] {
  const coordinates = resolveIncidentCoordinates({
    incidentId: incident.id,
    latitude: incident.latitude,
    longitude: incident.longitude,
    coordinatesSource: incident.coordinatesSource,
    fallbackLatitude: incident.responsibleStation?.latitude,
    fallbackLongitude: incident.responsibleStation?.longitude
  });

  if (!coordinates.hasStoredCoordinates && !coordinates.isTemporaryCoordinates) {
    return null;
  }

  return {
    latitude: coordinates.latitude,
    longitude: coordinates.longitude,
    isApproximate: coordinates.isTemporaryCoordinates
  };
}

export function mapIncidentSummary(incident: IncidentV1ListItem): IncidentSummary {
  return {
    id: incident.id,
    consecutive: incident.EEConsecutive,
    title: getIncidentHeadline(
      incident.importantDetails,
      incident.specificActualType?.name,
      incident.actualType?.name,
      {
        districtName: incident.districtName,
        cantonName: incident.cantonName,
        provinceName: incident.provinceName
      }
    ),
    details: incident.importantDetails ? formatIncidentDetails(incident.importantDetails) : null,
    address: incident.address ? formatAddress(incident.address) : null,
    isOpen: incident.isOpen,
    reportedAt: incident.incidentTimestamp.toISOString(),
    closedAt: toIsoStringOrNull(incident.closedAt),
    closedAtSource: incident.closedAtSource,
    updatedAt: incident.modifiedAt.toISOString(),
    coordinates: mapCoordinates(incident),
    location: mapLocation(incident),
    classification: {
      reported: {
        category: toTypeRef(incident.actualType),
        specific: toTypeRef(incident.specificActualType)
      },
      dispatched: {
        category: toTypeRef(incident.dispatchType),
        specific: toTypeRef(incident.specificDispatchType)
      }
    },
    responsibleStation: incident.responsibleStation
      ? {
          id: incident.responsibleStation.id,
          key: incident.responsibleStation.stationKey,
          name: formatStationName(incident.responsibleStation.name)
        }
      : null,
    dispatchSummary: {
      stationsCount: incident.stationsCount,
      vehiclesCount: incident.vehiclesCount
    }
  };
}

function mapDispatchedVehicle(vehicle: IncidentV1DispatchedVehicle): DispatchedVehicle {
  return {
    dispatchId: vehicle.id,
    vehicleId: vehicle.vehicleId,
    unitNumber: vehicle.vehicle?.internalNumber || vehicle.vehicleInternalNumber || null,
    plate: vehicle.vehicle?.plate || null,
    type: vehicle.vehicle?.descriptionType || null,
    isOnFoot: vehicle.attentionOnFoot ?? false,
    dispatchedAt: toIsoStringOrNull(vehicle.dispatchedTime),
    arrivedAt: toIsoStringOrNull(vehicle.arrivalTime),
    departedAt: toIsoStringOrNull(vehicle.departureTime),
    returnedToBaseAt: toIsoStringOrNull(vehicle.baseReturnTime)
  };
}

function mapDispatchedStations(incident: IncidentV1Detail): DispatchedStation[] {
  const stations = new Map<number, DispatchedStation>();

  for (const dispatched of incident.dispatchedStations) {
    const existing = stations.get(dispatched.station.id);

    if (existing) {
      existing.isResponsible ||= dispatched.serviceTypeId === 1;
      existing.isOnFoot ||= dispatched.attentionOnFoot ?? false;
      continue;
    }

    stations.set(dispatched.station.id, {
      id: dispatched.station.id,
      key: dispatched.station.stationKey,
      name: formatStationName(dispatched.station.name),
      isResponsible: dispatched.serviceTypeId === 1,
      isOnFoot: dispatched.attentionOnFoot ?? false,
      vehicles: []
    });
  }

  for (const vehicle of incident.dispatchedVehicles) {
    const stationId = vehicle.stationId ?? vehicle.station?.id;

    if (!stationId) continue;

    let station = stations.get(stationId);

    if (!station) {
      station = {
        id: stationId,
        key: vehicle.station?.stationKey ?? "",
        name: formatStationName(vehicle.station?.name ?? "Estación desconocida"),
        isResponsible: false,
        isOnFoot: false,
        vehicles: []
      };
      stations.set(stationId, station);
    }

    station.vehicles.push(mapDispatchedVehicle(vehicle));
    station.isOnFoot ||= vehicle.attentionOnFoot ?? false;
  }

  const responsibleStationId =
    incident.dispatchedStations.find((station) => station.serviceTypeId === 1)?.station.id ??
    incident.responsibleStation?.id ??
    null;

  if (
    !Array.from(stations.values()).some((station) => station.isResponsible) &&
    responsibleStationId !== null
  ) {
    const fallback = stations.get(responsibleStationId);
    if (fallback) fallback.isResponsible = true;
  }

  return Array.from(stations.values());
}

export function mapIncidentDetail(incident: IncidentV1Detail): IncidentDetail {
  return {
    ...mapIncidentSummary(incident),
    milestones: {
      controlledAt: toIsoStringOrNull(incident.controlledAt),
      fireUnderControlAt: toIsoStringOrNull(incident.fireUnderControlAt),
      lossesStoppedAt: toIsoStringOrNull(incident.lossesStoppedAt),
      allClearAt: toIsoStringOrNull(incident.allClearAt)
    },
    dispatchedStations: mapDispatchedStations(incident)
  };
}
