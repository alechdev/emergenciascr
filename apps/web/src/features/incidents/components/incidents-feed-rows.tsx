import { FireTruckIcon, GarageIcon, WarningIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { formatRelativeTime } from "@/lib/utils";
import { Route } from "@/routes/_incidents/incidentes";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

interface IncidentsFeedRowsProps {
  incidents: IncidentListItem[];
  isPending: boolean;
  isError: boolean;
  onIncidentHoverChange?: (incidentId: number | null) => void;
  onSelectIncident?: (incident: IncidentListItem) => void;
}

export function IncidentsFeedRows({
  incidents,
  isPending,
  isError,
  onIncidentHoverChange,
  onSelectIncident
}: IncidentsFeedRowsProps) {
  const navigate = Route.useNavigate();

  const handleResetFilters = () => {
    void navigate({
      search: (prev) => ({
        map: prev.map,
        center: prev.center,
        span: prev.span
      }),
      replace: true,
      resetScroll: false
    });
  };

  if (isPending) {
    return (
      <div className="divide-y divide-border/50">
        {Array.from({ length: 8 }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col gap-2 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-14" />
            </div>
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center text-muted-foreground">
        <WarningIcon
          className="size-6"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-foreground">
          Ocurrió un error cargando los incidentes.
        </p>
      </div>
    );
  }

  if (incidents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <div>
          <p className="text-sm font-semibold text-foreground">No se encontraron incidentes</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Prueba moviendo el mapa o ajustando los filtros.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetFilters}
          className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border/80 bg-card px-3 text-xs font-medium text-foreground shadow-(--shadow-tactile) transition-colors hover:bg-accent/70 sm:h-8">
          Limpiar filtros
        </button>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border/50">
      {incidents.map((incident) => {
        const rowContent = (
          <>
            {incident.imageUrl && (
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/65 p-1.5 shadow-(--shadow-tactile-recessed)">
                <img
                  src={incident.imageUrl}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="size-full object-contain"
                />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <div className="flex min-w-0 items-center gap-1.5">
                  {incident.isOpen && (
                    <span
                      role="img"
                      aria-label="Incidente en curso"
                      className="size-1.5 shrink-0 rounded-full bg-success"
                    />
                  )}
                  <span
                    className="truncate first-letter:uppercase"
                    suppressHydrationWarning>
                    {formatRelativeTime(incident.incidentTimestamp)}
                  </span>
                  {incident.responsibleStationName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{incident.responsibleStationName}</span>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <GarageIcon
                      className="size-3.5"
                      aria-hidden="true"
                    />
                    <span>{incident.dispatchedStationsCount}</span>
                    <span className="sr-only">
                      {incident.dispatchedStationsCount === 1
                        ? "estación despachada"
                        : "estaciones despachadas"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FireTruckIcon
                      className="size-3.5"
                      aria-hidden="true"
                    />
                    <span>{incident.dispatchedVehiclesCount}</span>
                    <span className="sr-only">
                      {incident.dispatchedVehiclesCount === 1
                        ? "unidad despachada"
                        : "unidades despachadas"}
                    </span>
                  </span>
                </div>
              </div>

              <h3 className="mt-1 line-clamp-1 text-sm leading-snug font-semibold text-foreground transition-colors group-hover:text-primary">
                {incident.title}
              </h3>

              {incident.address && (
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                  {incident.address}
                </p>
              )}
            </div>
          </>
        );

        const rowClassName =
          "group flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-accent/40 active:bg-accent/60";

        if (onSelectIncident) {
          return (
            <button
              key={incident.id}
              type="button"
              onClick={() => onSelectIncident(incident)}
              onMouseEnter={() => onIncidentHoverChange?.(incident.id)}
              onMouseLeave={() => onIncidentHoverChange?.(null)}
              onFocus={() => onIncidentHoverChange?.(incident.id)}
              onBlur={() => onIncidentHoverChange?.(null)}
              className={rowClassName}>
              {rowContent}
            </button>
          );
        }

        return (
          <Link
            key={incident.id}
            to="/incidentes/$slug"
            params={{ slug: incident.slug }}
            onMouseEnter={() => onIncidentHoverChange?.(incident.id)}
            onMouseLeave={() => onIncidentHoverChange?.(null)}
            onFocus={() => onIncidentHoverChange?.(incident.id)}
            onBlur={() => onIncidentHoverChange?.(null)}
            className={rowClassName}>
            {rowContent}
          </Link>
        );
      })}
    </div>
  );
}
