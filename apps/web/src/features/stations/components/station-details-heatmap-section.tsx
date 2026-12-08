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
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Actividad del último año</h2>
        <span className="text-sm text-muted-foreground">{data.totalIncidents} incidentes</span>
      </header>
      <StationDetailsIncidentsHeatmap data={data.data} />
    </section>
  );
}

export function StationDetailsHeatmapSectionSkeleton() {
  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Actividad del último año</h2>
        <Skeleton className="h-5 w-24" />
      </header>
      <StationDetailsIncidentsHeatmapSkeleton />
    </section>
  );
}
