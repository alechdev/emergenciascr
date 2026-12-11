import {
  ArrowBendUpLeftIcon,
  FireTruckIcon,
  GarageIcon,
  InfoIcon,
  MapPinIcon,
  WarningIcon,
  XIcon
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

import { formatRelativeTime } from "@/lib/utils";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

function isAppleDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(navigator.userAgent)) {
    return true;
  }
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform;
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function getDirectionsUrl(lat: number, lng: number, label: string): string {
  if (isAppleDevice()) {
    return `https://maps.apple.com/?daddr=${lat},${lng}&q=${encodeURIComponent(label)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

interface SelectedIncidentProps {
  incident: IncidentListItem;
  onClose: () => void;
}

/**
 * Apple Maps Web-style Place Card header:
 * 3-line clamped bold title + subtle subtitle on the left, circular × button aligned top-right.
 */
export function SelectedIncidentHeader({ incident, onClose }: SelectedIncidentProps) {
  const subtitleParts = [
    incident.responsibleStationName ? `Estación ${incident.responsibleStationName}` : null,
    formatRelativeTime(incident.incidentTimestamp)
  ].filter(Boolean);

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="line-clamp-3 text-[1.375rem] leading-tight font-bold tracking-tight text-foreground">
          {incident.title}
        </h2>
        <p
          className="mt-1 truncate text-sm text-muted-foreground first-letter:uppercase"
          suppressHydrationWarning>
          {subtitleParts.join(" · ")}
        </p>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar detalle del incidente"
        className="mt-0.5 inline-flex size-8 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-muted/90 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
        <XIcon
          className="size-4"
          weight="bold"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

/**
 * Apple Maps Web-style Place Card body:
 * 2-column action buttons, horizontal hairline stats strip, and grouped detail cards.
 */
export function SelectedIncidentBody({ incident }: { incident: IncidentListItem }) {
  const lat = Number(incident.latitude);
  const lng = Number(incident.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const mapsUrl =
    hasCoords && !incident.isTemporaryCoordinates
      ? getDirectionsUrl(lat, lng, incident.title)
      : null;

  return (
    <div className="flex flex-col gap-5 px-4 pt-3 pb-4">
      {/* 2-column Apple Maps action buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          to="/incidentes/$slug"
          params={{ slug: incident.slug }}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-primary bg-primary bg-linear-to-b from-white/14 to-transparent px-3 py-2.5 text-primary-foreground shadow-(--shadow-tactile-primary) transition-opacity hover:opacity-95 active:shadow-(--shadow-tactile-pressed)">
          <InfoIcon
            className="size-4.5"
            weight="bold"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold">Ver detalles</span>
        </Link>

        {incident.isTemporaryCoordinates ? (
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border/50 bg-muted/50 px-3 py-2.5 text-center text-muted-foreground">
            <MapPinIcon
              className="size-4 shrink-0 opacity-75"
              aria-hidden="true"
            />
            <span className="text-[11px] leading-tight font-medium">
              Coordenadas exactas aún no disponibles
            </span>
          </div>
        ) : mapsUrl ? (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border/70 bg-secondary/85 bg-linear-to-b from-white/[0.05] to-transparent px-3 py-2.5 text-foreground shadow-(--shadow-tactile) transition-colors hover:bg-accent active:shadow-(--shadow-tactile-pressed)">
            <ArrowBendUpLeftIcon
              className="size-4.5"
              weight="bold"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold">Cómo llegar</span>
          </a>
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border/50 bg-muted/50 px-3 py-2.5 text-muted-foreground opacity-60">
            <ArrowBendUpLeftIcon
              className="size-4.5"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold">Sin coordenadas</span>
          </div>
        )}
      </div>

      {/* Horizontal hairline metadata strip (Apple Maps HOURS | RATING style) */}
      <div className="grid grid-cols-3 divide-x divide-border/60 border-y border-border/60 py-3">
        <div className="pr-3">
          <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
            Estado
          </p>
          <p
            className={
              incident.isOpen
                ? "mt-0.5 text-sm font-semibold text-success"
                : "mt-0.5 text-sm font-semibold text-foreground"
            }>
            {incident.isOpen ? "En curso" : "Cerrado"}
          </p>
        </div>

        <div className="px-3">
          <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
            Estaciones
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground tabular-nums">
            <GarageIcon
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            {incident.dispatchedStationsCount}
          </p>
        </div>

        <div className="pl-3">
          <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
            Unidades
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground tabular-nums">
            <FireTruckIcon
              className="size-3.5 text-primary"
              aria-hidden="true"
            />
            {incident.dispatchedVehiclesCount}
          </p>
        </div>
      </div>

      {/* Grouped Apple Maps Details section */}
      <div className="flex flex-col gap-3">
        <h3 className="text-base font-bold tracking-tight text-foreground">Detalles</h3>

        {incident.isTemporaryCoordinates && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-warning/30 bg-warning/10 p-3.5 text-xs leading-relaxed text-warning-foreground dark:text-warning">
            <WarningIcon
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>Ubicación aproximada basada en la dirección reportada.</span>
          </div>
        )}

        {incident.address && (
          <div className="rounded-2xl border border-border/60 bg-background/55 p-3.5">
            <p className="text-xs font-medium text-muted-foreground">Dirección</p>
            <p className="mt-1 flex items-start gap-2 text-sm leading-snug text-foreground">
              <MapPinIcon
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>{incident.address}</span>
            </p>
          </div>
        )}

        {incident.responsibleStationName && (
          <div className="rounded-2xl border border-border/60 bg-background/55 p-3.5">
            <p className="text-xs font-medium text-muted-foreground">Estación responsable</p>
            <p className="mt-1 text-sm font-medium text-foreground">
              Estación de Bomberos {incident.responsibleStationName}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Combined card for desktop floating sidebar */
export function SelectedIncidentCard({ incident, onClose }: SelectedIncidentProps) {
  return (
    <div className="flex flex-col">
      <div className="border-b border-border/60 p-4">
        <SelectedIncidentHeader
          incident={incident}
          onClose={onClose}
        />
      </div>
      <SelectedIncidentBody incident={incident} />
    </div>
  );
}
