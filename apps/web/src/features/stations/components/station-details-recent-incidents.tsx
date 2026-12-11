import { ArrowRightIcon } from "@phosphor-icons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { formatMapCoordPair } from "@/features/incidents/lib/map-viewport";
import {
  StationDetailsIncidentCard,
  StationDetailsIncidentCardSkeleton
} from "@/features/stations/components/station-details-incident-card";
import { stationRecentIncidentsQueryOptions } from "@/features/stations/functions/get-station-recent-incidents";
import { Route } from "@/routes/_dashboard/estaciones/$name";

export function StationDetailsRecentIncidents() {
  const { station } = Route.useLoaderData();
  const { data } = useSuspenseQuery(stationRecentIncidentsQueryOptions({ name: station.name }));

  const lat = Number.parseFloat(station.latitude);
  const lng = Number.parseFloat(station.longitude);
  const hasCoordinates = Number.isFinite(lat) && Number.isFinite(lng);
  const spanDelta = 0.08;

  if (data.incidents.length === 0) {
    return (
      <section className="rounded-2xl border border-border/70 bg-card p-8 text-center shadow-(--shadow-tactile-surface)">
        <h2 className="sr-only">Últimos incidentes</h2>
        <p className="text-sm text-muted-foreground">
          No hay incidentes recientes para esta estación.
        </p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card bg-linear-to-b from-white/[0.03] to-transparent shadow-(--shadow-tactile-surface)">
      <h2 className="sr-only">Últimos incidentes</h2>
      <div className="divide-y divide-border/60">
        {data.incidents.map((incident) => (
          <StationDetailsIncidentCard
            key={incident.id}
            incident={incident}
          />
        ))}
      </div>

      {hasCoordinates && (
        <Link
          to="/incidentes"
          search={{
            stations: [String(station.id)],
            center: formatMapCoordPair(lat, lng),
            span: formatMapCoordPair(spanDelta, spanDelta)
          }}
          className="flex min-h-11 items-center justify-center gap-1.5 border-t border-border/60 px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/35 hover:text-foreground">
          Ver todos los incidentes en el mapa
          <ArrowRightIcon className="size-4" />
        </Link>
      )}
    </section>
  );
}

export function StationDetailsRecentIncidentsSkeleton({ count = 4 }: { count?: number }) {
  const keys = Array.from({ length: count }, (_, i) => i + 1);

  return (
    <section className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-(--shadow-tactile-surface)">
      {keys.map((key) => (
        <StationDetailsIncidentCardSkeleton key={key} />
      ))}
    </section>
  );
}
