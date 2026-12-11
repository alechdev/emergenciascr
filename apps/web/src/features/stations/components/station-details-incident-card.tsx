import { FireTruckIcon, GarageIcon, MapTrifoldIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { cn, formatRelativeTime } from "@/lib/utils";

import type { StationIncident } from "@/features/stations/lib/types";

interface StationDetailsIncidentCardProps {
  incident: StationIncident;
}

export function StationDetailsIncidentCard({ incident }: StationDetailsIncidentCardProps) {
  return (
    <Link
      to="/incidentes/$slug"
      params={{ slug: incident.slug }}
      className="group block px-4 py-4 transition-colors hover:bg-accent/35 sm:px-5 sm:py-5">
      {/* Top meta row: timestamp + dispatch counts */}
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span
          className="first-letter:uppercase"
          suppressHydrationWarning>
          {formatRelativeTime(incident.incidentTimestamp)}
        </span>

        <div className="flex shrink-0 items-center gap-3 tabular-nums">
          <span
            className="inline-flex items-center gap-1"
            title={`${incident.dispatchedStationsCount} ${incident.dispatchedStationsCount === 1 ? "estación" : "estaciones"}`}>
            <GarageIcon className="size-3.5" />
            {incident.dispatchedStationsCount}
          </span>
          <span
            className="inline-flex items-center gap-1"
            title={`${incident.dispatchedVehiclesCount} ${incident.dispatchedVehiclesCount === 1 ? "unidad" : "unidades"}`}>
            <FireTruckIcon className="size-3.5" />
            {incident.dispatchedVehiclesCount}
          </span>
        </div>
      </div>

      {/* Incident copy */}
      <h3 className="mt-1.5 text-base leading-snug font-semibold text-foreground transition-colors group-hover:text-primary">
        {incident.importantDetails || "Sin detalles"}
      </h3>

      {incident.address && <p className="mt-1 text-sm text-muted-foreground">{incident.address}</p>}

      {/* Map attachment — keeps the skeleton geometry even when no preview exists */}
      <div className="mt-3 aspect-21/9 w-full overflow-hidden rounded-xl border border-border/50 bg-muted sm:aspect-2/1">
        {incident.mapImageUrl ? (
          <img
            src={incident.mapImageUrl}
            alt={`Mapa del incidente ${incident.importantDetails ?? ""}`}
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
            <MapTrifoldIcon
              className="size-5"
              aria-hidden="true"
            />
            <span className="text-xs">Mapa no disponible</span>
          </div>
        )}
      </div>
    </Link>
  );
}

export function StationDetailsIncidentCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("px-4 py-4 sm:px-5 sm:py-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-24" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-3.5 w-8" />
          <Skeleton className="h-3.5 w-8" />
        </div>
      </div>
      <Skeleton className="mt-2 h-5 w-4/5" />
      <Skeleton className="mt-1.5 h-4 w-2/3" />
      <Skeleton className="mt-3 aspect-21/9 w-full rounded-xl sm:aspect-2/1" />
    </div>
  );
}
