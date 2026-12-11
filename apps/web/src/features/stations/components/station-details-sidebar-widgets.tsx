import { EnvelopeSimpleIcon, MapPinIcon, PhoneIcon } from "@phosphor-icons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Skeleton } from "@/features/shared/ui/skeleton";
import { stationCollaborationsQueryOptions } from "@/features/stations/functions/get-station-collaborations";
import { stationVehiclesQueryOptions } from "@/features/stations/functions/get-station-vehicles";
import { Route } from "@/routes/_dashboard/estaciones/$name";

import type { StationProfileTab } from "@/features/stations/components/station-details-profile-header";
import type { StationProfile } from "@/features/stations/functions/get-station-profile";

type VehicleStatus = "available" | "incident" | "out-of-service" | "unknown";

function getVehicleStatus(status: string | null): VehicleStatus {
  const normalized = status?.trim().toUpperCase() ?? "";
  if (normalized.includes("FUERA")) return "out-of-service";
  if (normalized.includes("INCIDENTE")) return "incident";
  if (normalized.includes("DISPONIBLE")) return "available";
  return "unknown";
}

function getStatusDotClass(status: VehicleStatus): string {
  if (status === "available") return "bg-success";
  if (status === "incident") return "bg-warning";
  if (status === "out-of-service") return "bg-destructive";
  return "bg-muted-foreground";
}

const statusOrder: Record<VehicleStatus, number> = {
  incident: 0,
  available: 1,
  "out-of-service": 2,
  unknown: 3
};

export function StationDetailsInfoWidget({ station }: { station: StationProfile }) {
  if (!station.address && !station.phoneNumber && !station.email) {
    return null;
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-foreground">Información</h2>

      <dl className="flex flex-col gap-2.5 text-sm text-muted-foreground">
        {station.address && (
          <div className="flex items-start gap-2.5">
            <dt className="sr-only">Dirección</dt>
            <MapPinIcon
              className="mt-0.5 size-4 shrink-0 text-muted-foreground/80"
              aria-hidden="true"
            />
            <dd className="leading-snug">{station.address}</dd>
          </div>
        )}

        {station.phoneNumber && (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">Teléfono</dt>
            <PhoneIcon
              className="size-4 shrink-0 text-muted-foreground/80"
              aria-hidden="true"
            />
            <dd>
              <a
                href={`tel:${station.phoneNumber}`}
                className="transition-colors hover:text-foreground">
                {station.phoneNumber}
              </a>
            </dd>
          </div>
        )}

        {station.email && (
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">Correo electrónico</dt>
            <EnvelopeSimpleIcon
              className="size-4 shrink-0 text-muted-foreground/80"
              aria-hidden="true"
            />
            <dd className="min-w-0 truncate">
              <a
                href={`mailto:${station.email}`}
                className="transition-colors hover:text-foreground">
                {station.email}
              </a>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

interface SidebarWidgetProps {
  onSelectTab: (tab: StationProfileTab) => void;
}

export function StationDetailsUnitsWidget({ onSelectTab }: SidebarWidgetProps) {
  const { station } = Route.useLoaderData();
  const { data } = useSuspenseQuery(stationVehiclesQueryOptions({ name: station.name }));

  if (data.vehicles.length === 0) {
    return null;
  }

  let availableCount = 0;
  let incidentCount = 0;
  let outOfServiceCount = 0;
  let unknownCount = 0;

  for (const vehicle of data.vehicles) {
    const status = getVehicleStatus(vehicle.descriptionOperationalStatus);
    if (status === "available") availableCount++;
    else if (status === "incident") incidentCount++;
    else if (status === "out-of-service") outOfServiceCount++;
    else unknownCount++;
  }

  const summaryParts: string[] = [];
  if (incidentCount > 0) summaryParts.push(`${incidentCount} en incidente`);
  summaryParts.push(`${availableCount} ${availableCount === 1 ? "disponible" : "disponibles"}`);
  if (outOfServiceCount > 0) summaryParts.push(`${outOfServiceCount} fuera`);
  if (unknownCount > 0) summaryParts.push(`${unknownCount} sin estado`);

  const sortedVehicles = [...data.vehicles]
    .sort((a, b) => {
      const statusDiff =
        statusOrder[getVehicleStatus(a.descriptionOperationalStatus)] -
        statusOrder[getVehicleStatus(b.descriptionOperationalStatus)];
      if (statusDiff !== 0) return statusDiff;
      return b.stats.incidentCount - a.stats.incidentCount;
    })
    .slice(0, 5);

  return (
    <section className="flex flex-col gap-3 border-t border-border/60 pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Unidades</h2>
        <button
          type="button"
          onClick={() => onSelectTab("unidades")}
          className="min-h-11 cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-0">
          Ver todas
        </button>
      </div>

      <p className="-mt-1.5 text-xs text-muted-foreground">{summaryParts.join(" · ")}</p>

      <ul className="divide-y divide-border/50">
        {sortedVehicles.map((vehicle) => {
          const status = getVehicleStatus(vehicle.descriptionOperationalStatus);
          return (
            <li
              key={vehicle.id}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${getStatusDotClass(status)}`}
                />
                <span className="sr-only">
                  Estado: {vehicle.descriptionOperationalStatus ?? "Desconocido"}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {vehicle.internalNumber ?? "Sin número"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {vehicle.class ?? (vehicle.plate ? `Placa ${vehicle.plate}` : "Unidad")}
                  </p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                {vehicle.stats.incidentCount}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function StationDetailsUnitsWidgetSkeleton() {
  return (
    <section className="flex flex-col gap-3 border-t border-border/60 pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-3.5 w-14" />
      </div>
      <Skeleton className="h-3.5 w-36" />
      <div className="flex flex-col gap-3">
        {[1, 2, 3, 4].map((key) => (
          <div
            key={key}
            className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-2 rounded-full" />
              <div className="flex flex-col gap-1">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-6" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function StationDetailsAlliesWidget({ onSelectTab }: SidebarWidgetProps) {
  const { station } = Route.useLoaderData();
  const { data } = useSuspenseQuery(stationCollaborationsQueryOptions({ name: station.name }));

  if (data.collaborations.length === 0) {
    return null;
  }

  const topAllies = data.collaborations.slice(0, 4);

  return (
    <section className="flex flex-col gap-3 border-t border-border/60 pt-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Suele trabajar con</h2>
        <button
          type="button"
          onClick={() => onSelectTab("colaboraciones")}
          className="min-h-11 cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-0">
          Ver todas
        </button>
      </div>

      <ul className="flex flex-col gap-1">
        {topAllies.map((ally) => (
          <li key={ally.id}>
            <Link
              to="/estaciones/$name"
              params={{ name: encodeURIComponent(ally.name) }}
              className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/30">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted font-mono text-xs font-bold text-foreground">
                {ally.stationKey}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                  {ally.displayName}
                </p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                  {ally.collaborationCount.toLocaleString("es-CR")}{" "}
                  {ally.collaborationCount === 1 ? "incidente juntos" : "incidentes juntos"}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StationDetailsAlliesWidgetSkeleton() {
  return (
    <section className="flex flex-col gap-3 border-t border-border/60 pt-5">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3.5 w-14" />
      </div>
      <div className="flex flex-col gap-3">
        {[1, 2, 3, 4].map((key) => (
          <div
            key={key}
            className="flex items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
