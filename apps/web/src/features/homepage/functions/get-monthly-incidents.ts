import { getMonthlyIncidentsByParentType } from "@emergenciascr/db/queries/stats";
import { formatTypeLabel } from "@emergenciascr/lib/spelling/incident-text";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";
import { getIncidentTypeShortLabel } from "@/lib/incident-type-colors";

const LONG_MONTH_LABELS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre"
] as const;

const OTHER_SERIES_KEY = "other";
const MAX_PRIMARY_SERIES = 4;

export type MonthlyIncidentsSeries = {
  key: string;
  code: string;
  label: string;
};

export type MonthlyIncidentsComparison = {
  current: number;
  delta: number | null;
};

export type MonthlyIncidentsData = {
  series: MonthlyIncidentsSeries[];
  rows: Array<Record<string, string | number>>;
  monthly: MonthlyIncidentsComparison;
  yearly: MonthlyIncidentsComparison;
};

function formatMonthTooltipLabel(monthKey: string, isCurrentMonth: boolean): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr) || 0;
  const monthIndex = Math.max(0, Math.min(11, (Number(monthStr) || 1) - 1));
  const base = `${LONG_MONTH_LABELS[monthIndex]} ${year}`;
  return isCurrentMonth ? `${base} (en curso)` : base;
}

function toComparison(current: number, previous: number): MonthlyIncidentsComparison {
  return {
    current,
    delta: previous > 0 ? current - previous : null
  };
}

export const getMonthlyIncidents = createServerFn({ method: "GET" }).handler(
  async (): Promise<MonthlyIncidentsData> => {
    const result = await getMonthlyIncidentsByParentType();

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    const primaryTypes = result.parentTypes
      .filter((type) => type.code !== "9" && type.code !== "unknown" && type.total > 0)
      .slice(0, MAX_PRIMARY_SERIES);

    const primaryCodes = new Set(primaryTypes.map((type) => type.code));
    const hasOther = result.parentTypes.some(
      (type) => !primaryCodes.has(type.code) && type.total > 0
    );

    const series: MonthlyIncidentsSeries[] = primaryTypes.map((type) => ({
      key: `type_${type.code}`,
      code: type.code,
      label: getIncidentTypeShortLabel(type.code, formatTypeLabel(type.name))
    }));

    if (hasOther) {
      series.push({
        key: OTHER_SERIES_KEY,
        code: "9",
        label: "Otros"
      });
    }

    const rows = result.months.map((bucket) => {
      const row: Record<string, string | number> = {
        monthName: formatMonthTooltipLabel(bucket.monthKey, bucket.isCurrentMonth)
      };

      let primarySum = 0;
      for (const type of primaryTypes) {
        const value = bucket.countsByCode[type.code] ?? 0;
        row[`type_${type.code}`] = value;
        primarySum += value;
      }

      if (hasOther) {
        row[OTHER_SERIES_KEY] = Math.max(0, bucket.total - primarySum);
      }

      return row;
    });

    return {
      series,
      rows,
      monthly: toComparison(result.monthlyComparison.current, result.monthlyComparison.previous),
      yearly: toComparison(result.yearlyComparison.current, result.yearlyComparison.previous)
    };
  }
);

export const monthlyIncidentsQueryOptions = () =>
  queryOptions({
    queryKey: ["homepage", "monthly-incidents"] as const,
    queryFn: () => getMonthlyIncidents()
  });
