import { ArrowDownIcon, ArrowUpIcon, WarningIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { monthlyIncidentsQueryOptions } from "@/features/homepage/functions/get-monthly-incidents";
import { EChartsBarChart, type ChartConfig } from "@/features/shared/ui/echarts/bar-chart";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { getIncidentTypeColorVar } from "@/lib/incident-type-colors";

function PeriodDeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) return null;

  const formatted = Math.abs(delta).toLocaleString("es-CR");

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
      {formatted}
    </span>
  );
}

export function MonthlyIncidentsBarChart() {
  const { data, isLoading, isError } = useQuery({
    ...monthlyIncidentsQueryOptions(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000
  });

  const config = useMemo<ChartConfig>(() => {
    if (!data) return {};
    const next: ChartConfig = {};
    for (const s of data.series) {
      const colorVar = getIncidentTypeColorVar(s.code);
      next[s.key] = {
        label: s.label,
        colors: {
          light: [colorVar],
          dark: [colorVar]
        }
      };
    }
    return next;
  }, [data]);

  return (
    <section
      aria-label="Últimos 12 meses"
      className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold tracking-tight">Últimos 12 meses</h2>

      {/* Rolling 30-day and 365-day period comparisons */}
      <div className="flex flex-wrap items-start gap-x-12 gap-y-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">Mensual</span>
          {isLoading || !data ? (
            <Skeleton className="mt-1 h-8 w-28" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                {data.monthly.current.toLocaleString("es-CR")}
              </span>
              <PeriodDeltaBadge delta={data.monthly.delta} />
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
                {data.yearly.current.toLocaleString("es-CR")}
              </span>
              <PeriodDeltaBadge delta={data.yearly.delta} />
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
        ) : isLoading || !data || data.rows.length === 0 ? (
          <Skeleton className="h-[280px] w-full rounded-2xl sm:h-[320px]" />
        ) : (
          <EChartsBarChart
            data={data.rows}
            config={config}
            xDataKey="monthName"
            stackType="stacked"
            barRadius={6}
            barCategoryGap={8}
            animationType="left-to-right"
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
            {data.series.map((s) => (
              <EChartsBarChart.Bar
                key={s.key}
                dataKey={s.key}
                glowing
                bufferBar
                isClickable
              />
            ))}
          </EChartsBarChart>
        )}
      </div>
    </section>
  );
}
