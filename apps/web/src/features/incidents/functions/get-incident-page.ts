import { getIncidentById, getPublishedIncidentStory } from "@emergenciascr/db/queries/incidents";
import {
  getFirstValidCoordinatePair,
  resolveIncidentCoordinates,
  toCoordinateNumber
} from "@emergenciascr/lib/incidents/coordinates";
import { getIncidentTitle, toIsoStringOrNull } from "@emergenciascr/lib/incidents/formatters";
import { buildIncidentResponseTimes } from "@emergenciascr/lib/incidents/response-times";
import { buildDispatchedStationsSummary } from "@emergenciascr/lib/incidents/stations";
import { buildTimelineEvents } from "@emergenciascr/lib/incidents/timeline";
import { buildIncidentSlug } from "@emergenciascr/lib/slug";
import {
  formatAddress,
  formatCantonName,
  formatDistrictName,
  formatProvinceName,
  formatStationName,
  formatTypeName,
  getIncidentHeadline
} from "@emergenciascr/lib/spelling/incident-text";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getIncidentStatistics } from "@/features/incidents/server/statistics";
import { buildMapImageUrl, buildStationImageUrl } from "@/features/shared/server/media-url";

import type { NewsOutlet } from "@emergenciascr/db/schema";

type IncidentPageTypeNames = {
  dispatchTypeName: string | null;
  specificDispatchTypeName: string | null;
  actualTypeName: string | null;
  specificActualTypeName: string | null;
};

type IncidentPageStatistics = {
  currentYear: number;
  currentYearCount: number;
  currentYearCantonCount: number;
  previousYear: number;
  previousYearCount: number;
};

type IncidentPageVehicle = {
  internalNumber: string;
  dispatchedTime: string | null;
  arrivalTime: string | null;
  departureTime: string | null;
};

type IncidentPageStation = {
  /** SIGAE's name, which station URLs use. */
  name: string;
  displayName: string;
  stationKey: string;
  imageUrl: string;
  isResponsible: boolean;
  vehicles: IncidentPageVehicle[];
};

type IncidentPageTimelineEvent = {
  id: string;
  date: string;
  title: string;
  description?: string;
};

type IncidentPageResponseTime = {
  id: number;
  vehicle: string;
  station: string;
  dispatchedTime: string | null;
  arrivalTime: string | null;
  departureTime: string | null;
  responseTimeSeconds: number;
  onSceneTimeSeconds: number;
  returnTimeSeconds: number;
  totalTimeSeconds: number;
  isEnRoute: boolean;
};

type IncidentPageIncident = {
  id: number;
  slug: string;
  /** SIGAE's upper-case title, which the slug is built from. */
  title: string;
  headline: string;
  isOpen: boolean;
  EEConsecutive: string;
  address: string;
  incidentTimestamp: string;
  modifiedAt: string | null;
  latitude: number;
  longitude: number;
  isTemporaryCoordinates: boolean;
  districtName: string | null;
  cantonName: string | null;
  provinceName: string | null;
  mapImageUrl: string | null;
  statistics: IncidentPageStatistics;
} & IncidentPageTypeNames;

const NEWS_OUTLET_LABELS: Record<NewsOutlet, string> = {
  crhoy: "CRHoy",
  teletica: "Teletica",
  nacion: "La Nación",
  repretel: "Repretel",
  lateja: "La Teja",
  diarioextra: "Diario Extra",
  observador: "El Observador CR"
};

type IncidentPageNewsSource = {
  id: number;
  outlet: NewsOutlet;
  outletName: string;
  title: string;
  url: string;
  imageUrl: string | null;
  publishedAt: string;
};

type IncidentPageStory = {
  headline: string;
  summary: string;
  bodyMarkdown: string;
  updatedAt: string;
  sources: IncidentPageNewsSource[];
};

type IncidentPageData = {
  incident: IncidentPageIncident;
  stations: IncidentPageStation[];
  timeline: IncidentPageTimelineEvent[];
  responseTimes: IncidentPageResponseTime[];
  story: IncidentPageStory | null;
};

function parseIncidentIdFromSlug(slug: string): number | null {
  const id = Number.parseInt(slug.split("-")[0] ?? "", 10);
  return Number.isNaN(id) ? null : id;
}

export const getIncidentPage = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().trim().min(1) }))
  .handler(async ({ data }): Promise<IncidentPageData | null> => {
    const incidentId = parseIncidentIdFromSlug(data.slug);
    if (incidentId === null) {
      return null;
    }

    const incident = await getIncidentById({ id: incidentId });
    if (!incident) {
      return null;
    }

    const location = {
      districtName: incident.district?.name ?? null,
      cantonName: incident.canton?.name ?? null,
      provinceName: incident.province?.name ?? null
    };
    const title = getIncidentTitle(
      incident.importantDetails,
      incident.specificIncidentType?.name,
      incident.incidentType?.name,
      location
    );
    const headline = getIncidentHeadline(
      incident.importantDetails,
      incident.specificIncidentType?.name,
      incident.incidentType?.name,
      location
    );
    const typeName = (name: string | null | undefined) => (name ? formatTypeName(name) : null);

    const fallbackCoordinates = getFirstValidCoordinatePair([
      {
        latitude: toCoordinateNumber(incident.station?.latitude),
        longitude: toCoordinateNumber(incident.station?.longitude)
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

    const [statistics, publishedStory] = await Promise.all([
      getIncidentStatistics({
        incidentTimestamp: incident.incidentTimestamp,
        incidentCode: incident.incidentCode,
        specificIncidentCode: incident.specificIncidentCode,
        cantonId: incident.cantonId,
        cantonName: incident.canton?.name ?? null
      }),
      getPublishedIncidentStory(incident.id)
    ]);

    const stations: IncidentPageStation[] = buildDispatchedStationsSummary(incident).map(
      (station) => ({
        name: station.name,
        displayName: formatStationName(station.name),
        stationKey: station.key ?? "",
        imageUrl: buildStationImageUrl(station.name, station.key),
        isResponsible: station.isResponsible,
        vehicles: station.vehicles.map((vehicle) => ({
          internalNumber: vehicle.internalNumber,
          dispatchedTime: vehicle.dispatchTime,
          arrivalTime: vehicle.arrivalTime,
          departureTime: vehicle.departureTime
        }))
      })
    );

    const timeline: IncidentPageTimelineEvent[] = buildTimelineEvents(
      incident,
      incident.dispatchedVehicles.map((vehicle) => ({
        dispatchedTime: vehicle.dispatchedTime,
        arrivalTime: vehicle.arrivalTime,
        departureTime: vehicle.departureTime,
        station: { name: vehicle.station?.name ?? "Estación desconocida" },
        vehicle: vehicle.vehicle,
        vehicleInternalNumber: vehicle.vehicleInternalNumber
      }))
    ).map((event) => ({
      id: event.id,
      date: event.date.toISOString(),
      title: event.title,
      ...(event.description ? { description: event.description } : {})
    }));

    const responseTimes: IncidentPageResponseTime[] = buildIncidentResponseTimes(incident).map(
      (vehicle) => ({
        id: vehicle.id,
        vehicle: vehicle.vehicle,
        station: formatStationName(vehicle.station),
        dispatchedTime: vehicle.dispatchedTime,
        arrivalTime: vehicle.arrivalTime,
        departureTime: vehicle.departureTime,
        responseTimeSeconds: vehicle.responseTimeSeconds,
        onSceneTimeSeconds: vehicle.onSceneTimeSeconds,
        returnTimeSeconds: vehicle.returnTimeSeconds,
        totalTimeSeconds: vehicle.totalTimeSeconds,
        isEnRoute: vehicle.isEnRoute
      })
    );

    return {
      incident: {
        id: incident.id,
        slug: buildIncidentSlug(incident.id, title, incident.incidentTimestamp),
        title,
        headline,
        isOpen: incident.isOpen,
        EEConsecutive: incident.EEConsecutive,
        address: formatAddress(incident.address),
        incidentTimestamp: incident.incidentTimestamp.toISOString(),
        modifiedAt: toIsoStringOrNull(incident.modifiedAt),
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        isTemporaryCoordinates: coordinates.isTemporaryCoordinates,
        districtName: location.districtName
          ? formatDistrictName(location.districtName, location.cantonName)
          : null,
        cantonName: location.cantonName ? formatCantonName(location.cantonName) : null,
        provinceName: location.provinceName ? formatProvinceName(location.provinceName) : null,
        mapImageUrl: coordinates.hasStoredCoordinates
          ? buildMapImageUrl(incident.id, coordinates.latitude, coordinates.longitude)
          : null,
        dispatchTypeName: typeName(incident.dispatchIncidentType?.name),
        specificDispatchTypeName: typeName(incident.specificDispatchIncidentType?.name),
        actualTypeName: typeName(incident.incidentType?.name),
        specificActualTypeName: typeName(incident.specificIncidentType?.name),
        statistics: {
          currentYear: statistics.currentYear,
          currentYearCount: statistics.currentYearCount,
          currentYearCantonCount: statistics.currentYearCantonCount,
          previousYear: statistics.previousYear,
          previousYearCount: statistics.previousYearCount
        }
      },
      stations,
      timeline,
      responseTimes,
      story: publishedStory
        ? {
            headline: publishedStory.headline,
            summary: publishedStory.summary,
            bodyMarkdown: publishedStory.bodyMarkdown,
            updatedAt: publishedStory.updatedAt.toISOString(),
            sources: publishedStory.sources.map((source) => ({
              id: source.id,
              outlet: source.outlet,
              outletName: NEWS_OUTLET_LABELS[source.outlet],
              title: source.title,
              url: source.canonicalUrl,
              imageUrl: source.imageUrl,
              publishedAt: source.publishedAt.toISOString()
            }))
          }
        : null
    };
  });

export type {
  IncidentPageData,
  IncidentPageIncident,
  IncidentPageNewsSource,
  IncidentPageResponseTime,
  IncidentPageStation,
  IncidentPageStory,
  IncidentPageTimelineEvent
};
