import { useSuspenseQuery } from "@tanstack/react-query";

import {
  StationDetailsIncidentCard,
  StationDetailsIncidentCardSkeleton
} from "@/features/stations/components/station-details-incident-card";
import { stationHighlightedIncidentsQueryOptions } from "@/features/stations/functions/get-station-highlighted-incidents";
import { Route } from "@/routes/_dashboard/estaciones/$name";

export function StationDetailsHighlightedIncidents() {
  const { station } = Route.useLoaderData();
  const { data } = useSuspenseQuery(
    stationHighlightedIncidentsQueryOptions({ name: station.name })
  );

  if (data.incidents.length === 0) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-8 text-center shadow-(--shadow-tactile-surface)">
        <p className="text-sm text-muted-foreground">
          No hay incidentes destacados para esta estación.
        </p>
      </section>
    );
  }

  return (
    <section className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card bg-linear-to-b from-white/[0.03] to-transparent shadow-(--shadow-tactile-surface)">
      {data.incidents.map((incident) => (
        <StationDetailsIncidentCard
          key={incident.id}
          incident={incident}
        />
      ))}
    </section>
  );
}

export function StationDetailsHighlightedIncidentsSkeleton({ count = 4 }: { count?: number }) {
  const keys = Array.from({ length: count }, (_, i) => i + 1);

  return (
    <section className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-(--shadow-tactile-surface)">
      {keys.map((key) => (
        <StationDetailsIncidentCardSkeleton key={key} />
      ))}
    </section>
  );
}
