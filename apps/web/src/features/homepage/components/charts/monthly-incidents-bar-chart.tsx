import { ArrowDownIcon, ArrowUpIcon, WarningIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import {
  monthlyIncidentsQueryOptions,
  type MonthlyIncidentsData
} from "@/features/homepage/functions/get-monthly-incidents";
import { EChartsBarChart, type ChartConfig } from "@/features/shared/ui/echarts/bar-chart";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { getIncidentTypeColorVar, getIncidentTypeShortLabel } from "@/lib/incident-type-colors";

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

function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [yearStr, monthStr] = monthKey.split("-");
  return {
    year: Number(yearStr) || 0,
    monthIndex: Math.max(0, Math.min(11, (Number(monthStr) || 1) - 1))
  };
}

function formatMonthTooltipLabel(monthKey: string, isCurrentMonth: boolean): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const base = `${LONG_MONTH_LABELS[monthIndex]} ${year}`;
  return isCurrentMonth ? `${base} (en curso)` : base;
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function PeriodDeltaBadge({ current, previous }: { current: number; previous: number }) {
  const delta = computeDeltaPercent(current, previous);
  if (delta === null) return null;

  const rounded = Math.round(Math.abs(delta) * 10) / 10;
  const formatted = rounded >= 100 ? Math.round(rounded).toString() : rounded.toFixed(1);

  // Fewer incidents is positive (green); more incidents is negative (red).
  const isDecrease = delta < 0;
  const isIncrease = delta > 0;
  const colorClass = isDecrease
    ? "text-emerald-600 dark:text-emerald-400"
    : isIncrease
      ? "text-red-600 dark:text-red-400"
      : "text-muted-foreground";

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-sm font-semibold tabular-nums ${colorClass}`}>
      {isDecrease ? (
        <ArrowDownIcon
          className="size-3.5"
          weight="bold"
          aria-hidden="true"
        />
      ) : isIncrease ? (
        <ArrowUpIcon
          className="size-3.5"
          weight="bold"
          aria-hidden="true"
        />
      ) : null}
      {formatted}%
    </span>
  );
}

type PreparedMonthlyChart = {
  rows: Array<Record<string, string | number>>;
  config: ChartConfig;
  seriesKeys: string[];
};

function prepareMonthlyChart(data: MonthlyIncidentsData | undefined): PreparedMonthlyChart | null {
  if (!data || data.months.length === 0) return null;

  const primaryTypes = data.parentTypes
    .filter((type) => type.code !== "9" && type.code !== "unknown" && type.total > 0)
    .slice(0, MAX_PRIMARY_SERIES);

  const primaryCodes = new Set(primaryTypes.map((type) => type.code));
  const hasOther = data.parentTypes.some((type) => !primaryCodes.has(type.code) && type.total > 0);

  const config: ChartConfig = {};
  const seriesKeys: string[] = [];

  primaryTypes.forEach((type) => {
    const key = `type_${type.code}`;
    const colorVar = getIncidentTypeColorVar(type.code);
    config[key] = {
      label: getIncidentTypeShortLabel(type.code, type.name),
      colors: {
        light: [colorVar],
        dark: [colorVar]
      }
    };
    seriesKeys.push(key);
  });

  if (hasOther) {
    const otherVar = getIncidentTypeColorVar("9");
    config[OTHER_SERIES_KEY] = {
      label: "Otros",
      colors: {
        light: [otherVar],
        dark: [otherVar]
      }
    };
    seriesKeys.push(OTHER_SERIES_KEY);
  }

  const rows = data.months.map((bucket) => {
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

  return { rows, config, seriesKeys };
}

export function MonthlyIncidentsBarChart() {
  const { data, isLoading, isError } = useQuery({
    ...monthlyIncidentsQueryOptions(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000
  });

  const prepared = useMemo(() => prepareMonthlyChart(data), [data]);

  return (
    <section
      aria-label="Incidentes mensuales"
      className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold tracking-tight">Incidentes mensuales</h2>

      {/* Rolling 30-day and 365-day period comparisons */}
      <div className="flex flex-wrap items-start gap-x-12 gap-y-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">Mensual</span>
          {isLoading || !data ? (
            <Skeleton className="mt-1 h-8 w-28" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                {data.monthlyComparison.current.toLocaleString("es-CR")}
              </span>
              <PeriodDeltaBadge
                current={data.monthlyComparison.current}
                previous={data.monthlyComparison.previous}
              />
            </div>
          )}
          <span className="text-xs text-muted-foreground">Comparado con el mes anterior</span>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">Anual</span>
          {isLoading || !data ? (
            <Skeleton className="mt-1 h-8 w-32" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                {data.yearlyComparison.current.toLocaleString("es-CR")}
              </span>
              <PeriodDeltaBadge
                current={data.yearlyComparison.current}
                previous={data.yearlyComparison.previous}
              />
            </div>
          )}
          <span className="text-xs text-muted-foreground">Comparado con el año anterior</span>
        </div>
      </div>

      {/* Stacked glowing ECharts bar chart */}
      <div className="relative">
        {isError ? (
          <div className="flex h-[280px] flex-col items-center justify-center gap-2 rounded-2xl border border-border/60 bg-card/50 p-6 text-center text-sm text-muted-foreground">
            <WarningIcon className="size-6" />
            Ocurrió un error cargando los incidentes mensuales
          </div>
        ) : isLoading || !prepared ? (
          <Skeleton className="h-[280px] w-full rounded-2xl sm:h-[320px]" />
        ) : (
          <div className="w-full">
            <EChartsBarChart
              data={prepared.rows}
              config={prepared.config}
              xDataKey="monthName"
              stackType="stacked"
              barRadius={5}
              className="h-[280px] w-full sm:h-[320px]">
              <EChartsBarChart.XAxis
                dataKey="monthName"
                hideDots
                tickFormatter={(value) => value.slice(0, 3)}
              />
              <EChartsBarChart.Tooltip
                variant="frosted-glass"
                roundness="lg"
                showTotal
                totalSuffix="incidentes"
              />
              {prepared.seriesKeys.map((seriesKey) => (
                <EChartsBarChart.Bar
                  key={seriesKey}
                  dataKey={seriesKey}
                  variant="default"
                  glowing
                  bufferBar
                  isClickable
                />
              ))}
            </EChartsBarChart>
          </div>
        )}
      </div>
    </section>
  );
}
