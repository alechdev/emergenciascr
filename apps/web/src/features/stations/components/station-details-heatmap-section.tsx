import { useSuspenseQuery } from "@tanstack/react-query";

import { Skeleton } from "@/features/shared/ui/skeleton";
import {
  StationDetailsIncidentsHeatmap,
  StationDetailsIncidentsHeatmapSkeleton
} from "@/features/stations/components/station-details-incidents-heatmap";
import { stationHeatmapQueryOptions } from "@/features/stations/functions/get-station-heatmap";
import { Route } from "@/routes/_dashboard/estaciones/$name";

export function StationDetailsHeatmapSection() {
  const { station } = Route.useLoaderData();
  const { data } = useSuspenseQuery(stationHeatmapQueryOptions({ name: station.name }));

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card bg-linear-to-b from-white/[0.03] to-transparent p-4 shadow-(--shadow-tactile-surface) sm:p-5">
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Actividad del último año</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {data.totalIncidents.toLocaleString("es-CR")} incidentes
        </span>
      </header>
      <StationDetailsIncidentsHeatmap data={data.data} />
    </section>
  );
}

export function StationDetailsHeatmapSectionSkeleton() {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-(--shadow-tactile-surface) sm:p-5">
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Actividad del último año</h2>
        <Skeleton className="h-4 w-24" />
      </header>
      <StationDetailsIncidentsHeatmapSkeleton />
    </section>
  );
}
