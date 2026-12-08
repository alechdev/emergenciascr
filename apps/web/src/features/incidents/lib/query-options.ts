import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { incidentsListQueryOptions } from "@/features/incidents/functions/list-incidents";
import { getDefaultIncidentsSearchRange } from "@/features/incidents/lib/date-range";

import type {
  IncidentsListInput,
  IncidentsSort
} from "@/features/incidents/functions/list-incidents";

const INCIDENTS_PAGE_SIZE = 100;

export type IncidentsSearchParams = {
  q?: string;
  sort?: IncidentsSort;
  start?: string;
  end?: string;
  stations?: string[];
  incidentCodes?: string[];
  open?: boolean;
  northBound?: number;
  southBound?: number;
  eastBound?: number;
  westBound?: number;
};

function toIncidentsListInput(search: IncidentsSearchParams): IncidentsListInput {
  const stationIds = (search.stations ?? [])
    .map((stationId) => Number.parseInt(stationId, 10))
    .filter((stationId) => !Number.isNaN(stationId));

  const hasBounds =
    search.northBound != null &&
    search.southBound != null &&
    search.eastBound != null &&
    search.westBound != null;

  const defaultDateRange =
    search.start == null && search.end == null ? getDefaultIncidentsSearchRange() : undefined;

  return {
    pageSize: INCIDENTS_PAGE_SIZE,
    sort: search.sort ?? "newest",
    q: search.q,
    start: defaultDateRange?.start ?? search.start,
    end: defaultDateRange?.end ?? search.end,
    stations: stationIds.length > 0 ? stationIds : undefined,
    types:
      search.incidentCodes && search.incidentCodes.length > 0 ? search.incidentCodes : undefined,
    open: search.open,
    bounds: hasBounds
      ? {
          north: search.northBound as number,
          south: search.southBound as number,
          east: search.eastBound as number,
          west: search.westBound as number
        }
      : undefined
  };
}

export function getIncidentsQueryOptions(search: IncidentsSearchParams) {
  return incidentsListQueryOptions(toIncidentsListInput(search));
}

export function useIncidentsQuery(search: IncidentsSearchParams) {
  return useQuery({
    ...getIncidentsQueryOptions(search),
    placeholderData: keepPreviousData
  });
}
