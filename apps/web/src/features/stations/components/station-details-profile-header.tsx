import { MapTrifoldIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { stationHeatmapQueryOptions } from "@/features/stations/functions/get-station-heatmap";
import { stationVehiclesQueryOptions } from "@/features/stations/functions/get-station-vehicles";

import type { StationProfile } from "@/features/stations/functions/get-station-profile";

export type StationProfileTab = "actividad" | "destacados" | "unidades" | "colaboraciones";

interface StationDetailsProfileHeaderProps {
  station: StationProfile;
  onSelectTab?: (tab: StationProfileTab) => void;
}

export function StationDetailsProfileHeader({
  station,
  onSelectTab
}: StationDetailsProfileHeaderProps) {
  const heatmapQuery = useQuery(stationHeatmapQueryOptions({ name: station.name }));
  const vehiclesQuery = useQuery(stationVehiclesQueryOptions({ name: station.name }));

  const lat = Number.parseFloat(station.latitude);
  const lng = Number.parseFloat(station.longitude);
  const hasCoordinates = Number.isFinite(lat) && Number.isFinite(lng);
  const delta = 0.04;

  const vehicles = vehiclesQuery.data?.vehicles;
  const activeIncidentVehicles =
    vehicles?.filter((v) =>
      (v.descriptionOperationalStatus?.trim().toUpperCase() ?? "").includes("INCIDENTE")
    ).length ?? 0;

  const totalIncidents = heatmapQuery.data?.totalIncidents;
  const vehiclesCount = vehicles?.length;

  return (
    <header>
      {/* Clean cover photo */}
      <div className="h-44 w-full overflow-hidden rounded-2xl border border-border/60 bg-muted shadow-(--shadow-tactile-surface) sm:h-56 md:h-64">
        <img
          src={station.imageUrl}
          alt={`Estación de Bomberos ${station.displayName}`}
          className="h-full w-full object-cover object-center"
        />
      </div>

      {/* Overlapping emblem + primary action */}
      <div className="relative z-10 flex items-start justify-between gap-3 pt-3 sm:px-3">
        <div className="-mt-13 ml-3 flex h-20 w-20 items-center justify-center rounded-2xl bg-primary bg-linear-to-b from-white/18 to-transparent font-mono text-2xl font-bold text-primary-foreground shadow-(--shadow-tactile-primary) ring-4 ring-background sm:-mt-15 sm:ml-1 sm:h-24 sm:w-24 sm:text-3xl">
          {station.stationKey}
        </div>

        {hasCoordinates && (
          <Link
            to="/incidentes"
            search={{
              stations: [String(station.id)],
              view: "map" as const,
              northBound: lat + delta,
              southBound: lat - delta,
              eastBound: lng + delta,
              westBound: lng - delta,
              zoom: 13
            }}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border/80 bg-card bg-linear-to-b from-white/[0.05] to-transparent px-3.5 text-sm font-medium text-foreground shadow-(--shadow-tactile) transition-[background-color,box-shadow] hover:bg-accent/70 active:shadow-(--shadow-tactile-pressed) sm:h-9 sm:px-4">
            <MapTrifoldIcon className="size-4 text-muted-foreground" />
            Ver en mapa
          </Link>
        )}
      </div>

      {/* Identity & inline counts */}
      <div className="mt-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Estación de Bomberos {station.displayName}
          </h1>
          {activeIncidentVehicles > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning">
              <span
                aria-hidden="true"
                className="size-2 rounded-full bg-warning"
              />
              {activeIncidentVehicles}{" "}
              {activeIncidentVehicles === 1 ? "unidad en incidente" : "unidades en incidente"}
            </span>
          ) : (
            station.isOperative === false && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-muted-foreground"
                />
                Inactiva
              </span>
            )
          )}
        </div>

        {/* Social-style inline counts */}
        <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-sm">
          <div className="inline-flex items-baseline gap-1.5">
            {totalIncidents !== undefined ? (
              <strong className="font-semibold text-foreground tabular-nums">
                {totalIncidents.toLocaleString("es-CR")}
              </strong>
            ) : (
              <Skeleton className="inline-block h-4 w-12 align-middle" />
            )}
            <span className="text-muted-foreground">incidentes este año</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab?.("unidades")}
            className="relative inline-flex cursor-pointer items-baseline gap-1.5 transition-colors hover:text-foreground pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-2.5">
            {vehiclesCount !== undefined ? (
              <strong className="font-semibold text-foreground tabular-nums">
                {vehiclesCount.toLocaleString("es-CR")}
              </strong>
            ) : (
              <Skeleton className="inline-block h-4 w-8 align-middle" />
            )}
            <span className="text-muted-foreground">
              {vehiclesCount === 1 ? "unidad" : "unidades"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function StationDetailsProfileHeaderSkeleton() {
  return (
    <header>
      <Skeleton className="h-44 w-full rounded-2xl sm:h-56 md:h-64" />
      <div className="relative z-10 flex items-start justify-between gap-3 pt-3 sm:px-3">
        <Skeleton className="-mt-13 ml-3 h-20 w-20 rounded-2xl ring-4 ring-background sm:-mt-15 sm:ml-1 sm:h-24 sm:w-24" />
        <Skeleton className="h-10 w-28 rounded-xl sm:h-9" />
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:px-4">
        <Skeleton className="h-8 w-72 sm:h-9 sm:w-96" />
        <div className="mt-1 flex gap-5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-20" />
        </div>
      </div>
    </header>
  );
}
