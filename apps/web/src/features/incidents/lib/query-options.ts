import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { incidentsCountQueryOptions } from "@/features/incidents/functions/count-incidents";
import { incidentsListQueryOptions } from "@/features/incidents/functions/list-incidents";
import { getDefaultIncidentsSearchRange } from "@/features/incidents/lib/date-range";
import { viewportToBounds } from "@/features/incidents/lib/map-viewport";

import type { IncidentsCountInput } from "@/features/incidents/functions/count-incidents";
import type {
  IncidentsListInput,
  IncidentsSort
} from "@/features/incidents/functions/list-incidents";
import type { MapStyleMode } from "@/features/incidents/lib/map-viewport";

export const INCIDENTS_PAGE_SIZE = 100;

export type IncidentsSearchParams = {
  q?: string;
  sort?: IncidentsSort;
  start?: string;
  end?: string;
  stations?: string[];
  incidentCodes?: string[];
  open?: boolean;
  map?: MapStyleMode;
  center?: string;
  span?: string;
};

function toIncidentsFilterInput(search: IncidentsSearchParams): IncidentsCountInput {
  const stationIds = (search.stations ?? [])
    .map((stationId) => Number.parseInt(stationId, 10))
    .filter((stationId) => !Number.isNaN(stationId));

  const bounds = viewportToBounds(search.center, search.span) ?? undefined;

  const defaultDateRange =
    search.start == null && search.end == null ? getDefaultIncidentsSearchRange() : undefined;

  return {
    q: search.q,
    start: defaultDateRange?.start ?? search.start,
    end: defaultDateRange?.end ?? search.end,
    stations: stationIds.length > 0 ? stationIds : undefined,
    types:
      search.incidentCodes && search.incidentCodes.length > 0 ? search.incidentCodes : undefined,
    open: search.open,
    bounds
  };
}

function toIncidentsListInput(search: IncidentsSearchParams): IncidentsListInput {
  return {
    ...toIncidentsFilterInput(search),
    pageSize: INCIDENTS_PAGE_SIZE,
    sort: search.sort ?? "newest"
  };
}

export function getIncidentsQueryOptions(search: IncidentsSearchParams) {
  return incidentsListQueryOptions(toIncidentsListInput(search));
}

export function useIncidentsQuery(search: IncidentsSearchParams) {
  return useQuery({
    ...getIncidentsQueryOptions(search),
    staleTime: 60_000,
    placeholderData: keepPreviousData
  });
}

export function useIncidentsCountQuery(search: IncidentsSearchParams, enabled: boolean) {
  return useQuery({
    ...incidentsCountQueryOptions(toIncidentsFilterInput(search)),
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData
  });
}
