import { ArrowRightIcon, FireTruckIcon, WarningIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { CostaRicaPreviewMap } from "@/features/homepage/components/costa-rica-preview-map";
import { latestIncidentsQueryOptions } from "@/features/homepage/functions/get-latest-incidents";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { cn } from "@/lib/utils";

import type { HeroMapPing } from "@/features/homepage/components/costa-rica-preview-map";
import type { LatestIncidentItem } from "@/features/homepage/functions/get-latest-incidents";

function FloatingIncidentToast({
  incident,
  isActive,
  onHoverChange,
  className
}: {
  incident: LatestIncidentItem;
  isActive: boolean;
  onHoverChange: (id: number | null) => void;
  className?: string;
}) {
  return (
    <Link
      to="/incidentes/$slug"
      params={{ slug: incident.slug }}
      onMouseEnter={() => onHoverChange(incident.id)}
      onMouseLeave={() => onHoverChange(null)}
      onFocus={() => onHoverChange(incident.id)}
      onBlur={() => onHoverChange(null)}
      className={cn(
        "group flex items-center gap-2.5 rounded-2xl border px-2.5 py-2 backdrop-blur-md transition-[background-color,border-color,box-shadow,transform] duration-150",
        isActive
          ? "border-primary/50 bg-card shadow-md"
          : "border-border/75 bg-card/90 shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:border-border hover:bg-card hover:shadow-sm dark:bg-card/85 dark:shadow-[0_4px_14px_rgba(0,0,0,0.28)]",
        className
      )}>
      {incident.imageUrl ? (
        <div
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-xl border bg-background/80 p-1 transition-colors",
            isActive ? "border-primary/40" : "border-border/60"
          )}>
          <img
            src={incident.imageUrl}
            alt=""
            aria-hidden="true"
            className="size-full object-contain"
            loading="lazy"
            decoding="async"
          />
        </div>
      ) : (
        <div
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-xl border bg-background/80 transition-colors",
            isActive ? "border-primary/40 text-primary" : "border-border/60 text-muted-foreground"
          )}>
          <FireTruckIcon className="size-4" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <h3
          className={cn(
            "truncate text-[13px] leading-snug font-semibold tracking-tight transition-colors",
            isActive ? "text-primary" : "text-foreground group-hover:text-primary"
          )}>
          {incident.title}
        </h3>
        <p className="truncate text-xs text-muted-foreground">
          {incident.responsibleStationName || "Sin estación asignada"}
        </p>
      </div>
    </Link>
  );
}

function FloatingToastSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-2xl border border-border/60 bg-card/80 px-2.5 py-2",
        className
      )}>
      <Skeleton className="size-8 shrink-0 rounded-xl" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3 w-2/5" />
      </div>
    </div>
  );
}

export function LatestIncidents() {
  const [activeIncidentId, setActiveIncidentId] = useState<number | null>(null);

  const { data, isLoading, isError } = useQuery({
    ...latestIncidentsQueryOptions(),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000
  });

  const latestIncidents = data?.items ?? [];
  const last12HoursCount = data?.last12HoursCount ?? 0;
  const last24HoursCount = data?.last24HoursCount ?? 0;

  const extraIncidents = useMemo(() => {
    const shownCount = latestIncidents.length;
    const extra12h = Math.max(0, last12HoursCount - shownCount);
    if (extra12h > 0) {
      return { count: extra12h, hours: 12 as const };
    }
    const extra24h = Math.max(0, last24HoursCount - shownCount);
    if (extra24h > 0) {
      return { count: extra24h, hours: 24 as const };
    }
    return null;
  }, [last12HoursCount, last24HoursCount, latestIncidents.length]);

  const mapPings = useMemo<HeroMapPing[]>(() => {
    const out: HeroMapPing[] = [];
    for (const item of latestIncidents) {
      if (item.latitude != null && item.longitude != null) {
        out.push({
          id: item.id,
          slug: item.slug,
          title: item.title,
          stationName: item.responsibleStationName,
          imageUrl: item.imageUrl,
          latitude: item.latitude,
          longitude: item.longitude,
          isOpen: item.isOpen
        });
      }
    }
    return out;
  }, [latestIncidents]);

  const ctaSummaryText = extraIncidents
    ? `+${extraIncidents.count} ${
        extraIncidents.count === 1 ? "incidente" : "incidentes"
      } en ${extraIncidents.hours} horas`
    : "Más incidentes recientes";

  return (
    <section
      aria-label="Últimos incidentes y mapa de Costa Rica"
      className="relative flex flex-col lg:-mt-6 lg:block">
      {/* Mobile floating top-left title */}
      <h2 className="pointer-events-none absolute top-0 left-0 z-20 text-xs font-medium text-muted-foreground lg:hidden">
        Últimos incidentes
      </h2>

      {/* Large centered Costa Rica map (mobile includes smart perimeter callouts; desktop syncs with toast stack) */}
      <div className="flex w-full items-center justify-center">
        <CostaRicaPreviewMap
          pings={mapPings}
          activeIncidentId={activeIncidentId}
          onActiveIncidentChange={setActiveIncidentId}
          className="w-full"
        />
      </div>

      {/* Mobile floating bottom-left CTA */}
      {!isLoading && !isError && latestIncidents.length > 0 ? (
        <Link
          to="/incidentes"
          className="group absolute bottom-0 left-0 z-20 inline-flex items-center gap-3 rounded-2xl border border-border/85 bg-card px-3.5 py-2.5 text-[13px] shadow-[0_4px_14px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.05)] backdrop-blur-md transition-[border-color,box-shadow,transform] duration-150 active:scale-[0.99] lg:hidden dark:bg-card/95 dark:shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
          <span className="font-medium text-foreground/85 tabular-nums">{ctaSummaryText}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-primary">
            Ver todos
            <ArrowRightIcon className="size-3.5 shrink-0" />
          </span>
        </Link>
      ) : null}

      {/* Desktop floating notification-style toast stack in bottom-left */}
      <div className="relative z-20 hidden w-full flex-col gap-2 lg:pointer-events-none lg:absolute lg:bottom-4 lg:left-0 lg:flex lg:w-[310px]">
        <h2 className="px-1 text-xs font-medium text-muted-foreground lg:pointer-events-auto">
          Últimos incidentes
        </h2>

        <div className="flex flex-col gap-2 lg:pointer-events-auto">
          {isLoading || isError ? (
            <>
              {[1, 2, 3, 4, 5].map((key) => (
                <FloatingToastSkeleton key={key} />
              ))}
              {isError ? (
                <div className="flex items-center gap-2 rounded-2xl border border-border/75 bg-card/90 px-3 py-2.5 text-xs text-muted-foreground backdrop-blur-md">
                  <WarningIcon className="size-4 shrink-0" />
                  Ocurrió un error cargando los últimos incidentes
                </div>
              ) : null}
            </>
          ) : latestIncidents.length > 0 ? (
            <>
              {latestIncidents.map((incident) => (
                <FloatingIncidentToast
                  key={incident.id}
                  incident={incident}
                  isActive={activeIncidentId === incident.id}
                  onHoverChange={setActiveIncidentId}
                />
              ))}

              <Link
                to="/incidentes"
                className="group flex items-center justify-between gap-2.5 rounded-2xl border border-border/85 bg-card px-3.5 py-3 text-[13px] shadow-[0_4px_14px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.05)] backdrop-blur-md transition-[border-color,box-shadow] duration-150 hover:border-primary/45 hover:shadow-[0_6px_18px_rgba(0,0,0,0.1)] dark:bg-card/95 dark:shadow-[0_6px_18px_rgba(0,0,0,0.38)]">
                <span className="truncate font-medium text-foreground/85 tabular-nums">
                  {ctaSummaryText}
                </span>

                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">
                  Ver todos
                  <ArrowRightIcon className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </>
          ) : (
            <div className="rounded-2xl border border-border/75 bg-card/90 px-3 py-3 text-xs text-muted-foreground backdrop-blur-md">
              No hay incidentes recientes para mostrar.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
