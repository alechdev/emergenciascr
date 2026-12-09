import { getYearRecap as getYearRecapStats } from "@emergenciascr/db/queries/stats";
import { getCostaRicaYear } from "@emergenciascr/lib/costa-rica-time";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const yearRecapInputSchema = z.object({}).optional();

export type YearRecapIncidentDay = {
  date: string;
  count: number;
};

export type YearRecapStation = {
  name: string;
  count: number;
};

export type YearRecapVehicle = {
  internalNumber: string;
  stationName: string;
  count: number;
};

export type YearRecap = {
  topIncidentDays: YearRecapIncidentDay[];
  topDispatchedStations: YearRecapStation[];
  topDispatchedVehicles: YearRecapVehicle[];
};

export const getYearRecap = createServerFn({ method: "GET" })
  .inputValidator(yearRecapInputSchema)
  .handler(async (): Promise<YearRecap> => {
    const recap = await getYearRecapStats(getCostaRicaYear());

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return {
      topIncidentDays: recap.topIncidentDays,
      topDispatchedStations: recap.topDispatchedStations,
      topDispatchedVehicles: recap.topDispatchedVehicles
    };
  });

export const yearRecapQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "year-recap"] as const,
    queryFn: () => getYearRecap()
  });
