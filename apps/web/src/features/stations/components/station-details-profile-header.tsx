import {
  ArrowBendUpLeftIcon,
  CheckIcon,
  CopyIcon,
  EnvelopeSimpleIcon,
  MapPinIcon,
  MapTrifoldIcon,
  PhoneIcon
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { formatMapCoordPair } from "@/features/incidents/lib/map-viewport";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuTrigger
} from "@/features/shared/ui/menu";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { StationBannerLightbox } from "@/features/stations/components/station-banner-lightbox";
import { StationCrestEmblem } from "@/features/stations/components/station-crest-emblem";
import { stationHeatmapQueryOptions } from "@/features/stations/functions/get-station-heatmap";
import { stationVehiclesQueryOptions } from "@/features/stations/functions/get-station-vehicles";
import { getDirectionsUrl } from "@/lib/maps-directions";

import type { StationProfile } from "@/features/stations/functions/get-station-profile";

export type StationProfileTab = "actividad" | "destacados" | "unidades" | "colaboraciones";

interface StationDetailsProfileHeaderProps {
  station: StationProfile;
  onSelectTab?: (tab: StationProfileTab) => void;
}

const primaryActionTileClass =
  "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-primary bg-primary bg-linear-to-b from-white/14 to-transparent px-1.5 py-2.5 text-primary-foreground shadow-(--shadow-tactile-primary) transition-opacity hover:opacity-95 active:shadow-(--shadow-tactile-pressed) sm:px-3";

const secondaryActionTileClass =
  "flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-border/70 bg-secondary/85 bg-linear-to-b from-white/[0.05] to-transparent px-1.5 py-2.5 text-foreground shadow-(--shadow-tactile) transition-colors hover:bg-accent active:shadow-(--shadow-tactile-pressed) sm:px-3";

function ContactActionMenu({
  kind,
  value,
  copied,
  onCopy,
  align = "center",
  trigger
}: {
  kind: "phone" | "email";
  value: string;
  copied: boolean;
  onCopy: () => void;
  align?: "start" | "center" | "end";
  trigger: React.ReactElement;
}) {
  const isPhone = kind === "phone";
  const href = isPhone ? `tel:${value}` : `mailto:${value}`;

  return (
    <Menu>
      <MenuTrigger render={trigger} />
      <MenuPopup
        align={align}
        sideOffset={6}
        className="min-w-52 rounded-xl border-border/80 bg-popover/95 shadow-(--shadow-tactile-surface) backdrop-blur-xl">
        <MenuGroup>
          <MenuGroupLabel className="truncate font-mono text-xs">{value}</MenuGroupLabel>
          <MenuItem render={<a href={href} />}>
            {isPhone ? (
              <PhoneIcon
                className="size-4"
                aria-hidden="true"
              />
            ) : (
              <EnvelopeSimpleIcon
                className="size-4"
                aria-hidden="true"
              />
            )}
            <span>{isPhone ? "Llamar" : "Abrir app de correo"}</span>
          </MenuItem>
          <MenuItem onClick={onCopy}>
            {copied ? (
              <CheckIcon
                className="size-4 text-success"
                weight="bold"
                aria-hidden="true"
              />
            ) : (
              <CopyIcon
                className="size-4"
                aria-hidden="true"
              />
            )}
            <span>{copied ? "Copiado" : isPhone ? "Copiar número" : "Copiar correo"}</span>
          </MenuItem>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

export function StationDetailsProfileHeader({
  station,
  onSelectTab
}: StationDetailsProfileHeaderProps) {
  const heatmapQuery = useQuery(stationHeatmapQueryOptions({ name: station.name }));
  const vehiclesQuery = useQuery(stationVehiclesQueryOptions({ name: station.name }));
  const [copiedField, setCopiedField] = useState<"phone" | "email" | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async (field: "phone" | "email", value: string) => {
    if (!navigator.clipboard) return;

    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }

    setCopiedField(field);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedField(null);
      copyTimerRef.current = null;
    }, 1800);
  };

  const lat = Number.parseFloat(station.latitude);
  const lng = Number.parseFloat(station.longitude);
  const hasCoordinates = Number.isFinite(lat) && Number.isFinite(lng);
  const spanDelta = 0.08;
  const directionsUrl = hasCoordinates
    ? getDirectionsUrl(lat, lng, `Estación de Bomberos ${station.displayName}`)
    : null;

  const vehicles = vehiclesQuery.data?.vehicles;
  const totalIncidents = heatmapQuery.data?.totalIncidents;
  const vehiclesCount = vehicles?.length;
  const hasBioInfo = Boolean(station.address || station.phoneNumber || station.email);
  const hasAnyAction = Boolean(hasCoordinates || station.phoneNumber || station.email);

  return (
    <header>
      {/* Clean cover photo with fullscreen lightbox */}
      <div className="aspect-2/1 w-full overflow-hidden rounded-2xl border border-border/60 bg-muted shadow-(--shadow-tactile-surface) sm:aspect-3/1 md:aspect-4/1">
        <StationBannerLightbox
          src={station.imageUrl}
          alt={`Estación de Bomberos ${station.displayName}`}
          stationKey={station.stationKey}
          displayName={station.displayName}
        />
      </div>

      {/* Overlapping station crest emblem */}
      <div className="relative z-10 flex items-start justify-between gap-3 pt-3 sm:px-3">
        <StationCrestEmblem
          stationKey={station.stationKey}
          className="-mt-14 ml-3 h-[88px] w-[82px] sm:-mt-16 sm:ml-1 sm:h-[102px] sm:w-[95px]"
        />
      </div>

      {/* Identity, social-style bio info, counts, and Apple Maps-style action row */}
      <div className="mt-4 sm:px-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Estación de Bomberos {station.displayName}
        </h1>

        {hasBioInfo && (
          <dl className="mt-2.5 flex flex-col gap-1.5 text-sm text-muted-foreground">
            {station.address && (
              <div className="flex items-start gap-2">
                <dt className="sr-only">Dirección</dt>
                <MapPinIcon
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground/80"
                  aria-hidden="true"
                />
                <dd className="leading-snug">{station.address}</dd>
              </div>
            )}

            {(station.phoneNumber || station.email) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {station.phoneNumber && (
                  <div className="inline-flex items-center gap-1.5">
                    <dt className="sr-only">Teléfono</dt>
                    <PhoneIcon
                      className="size-4 shrink-0 text-muted-foreground/80"
                      aria-hidden="true"
                    />
                    <dd>
                      <ContactActionMenu
                        kind="phone"
                        value={station.phoneNumber}
                        copied={copiedField === "phone"}
                        onCopy={() => void handleCopy("phone", station.phoneNumber!)}
                        align="start"
                        trigger={
                          <button
                            type="button"
                            className="cursor-pointer transition-colors hover:text-foreground">
                            {copiedField === "phone" ? "Número copiado" : station.phoneNumber}
                          </button>
                        }
                      />
                    </dd>
                  </div>
                )}

                {station.email && (
                  <div className="inline-flex min-w-0 items-center gap-1.5">
                    <dt className="sr-only">Correo electrónico</dt>
                    <EnvelopeSimpleIcon
                      className="size-4 shrink-0 text-muted-foreground/80"
                      aria-hidden="true"
                    />
                    <dd className="min-w-0 truncate">
                      <ContactActionMenu
                        kind="email"
                        value={station.email}
                        copied={copiedField === "email"}
                        onCopy={() => void handleCopy("email", station.email!)}
                        align="start"
                        trigger={
                          <button
                            type="button"
                            className="max-w-full cursor-pointer truncate transition-colors hover:text-foreground">
                            {copiedField === "email" ? "Correo copiado" : station.email}
                          </button>
                        }
                      />
                    </dd>
                  </div>
                )}
              </div>
            )}
          </dl>
        )}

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
            <span className="text-muted-foreground">incidentes en el último año</span>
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

        {/* Apple Maps-style action button row */}
        {hasAnyAction && (
          <div className="mt-4 flex items-stretch gap-2 sm:max-w-lg sm:gap-2.5">
            {hasCoordinates && (
              <Link
                to="/incidentes"
                search={{
                  stations: [String(station.id)],
                  center: formatMapCoordPair(lat, lng),
                  span: formatMapCoordPair(spanDelta, spanDelta)
                }}
                className={primaryActionTileClass}>
                <MapTrifoldIcon
                  className="size-4.5"
                  weight="bold"
                  aria-hidden="true"
                />
                <span className="truncate text-[11px] font-semibold sm:text-xs">Ver en mapa</span>
              </Link>
            )}

            {directionsUrl && (
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryActionTileClass}>
                <ArrowBendUpLeftIcon
                  className="size-4.5"
                  weight="bold"
                  aria-hidden="true"
                />
                <span className="truncate text-[11px] font-semibold sm:text-xs">Cómo llegar</span>
              </a>
            )}

            {station.phoneNumber && (
              <ContactActionMenu
                kind="phone"
                value={station.phoneNumber}
                copied={copiedField === "phone"}
                onCopy={() => void handleCopy("phone", station.phoneNumber!)}
                trigger={
                  <button
                    type="button"
                    className={secondaryActionTileClass}>
                    {copiedField === "phone" ? (
                      <CheckIcon
                        className="size-4.5 text-success"
                        weight="bold"
                        aria-hidden="true"
                      />
                    ) : (
                      <PhoneIcon
                        className="size-4.5"
                        weight="fill"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-[11px] font-semibold sm:text-xs">
                      {copiedField === "phone" ? "Copiado" : "Teléfono"}
                    </span>
                  </button>
                }
              />
            )}

            {station.email && (
              <ContactActionMenu
                kind="email"
                value={station.email}
                copied={copiedField === "email"}
                onCopy={() => void handleCopy("email", station.email!)}
                align="end"
                trigger={
                  <button
                    type="button"
                    className={secondaryActionTileClass}>
                    {copiedField === "email" ? (
                      <CheckIcon
                        className="size-4.5 text-success"
                        weight="bold"
                        aria-hidden="true"
                      />
                    ) : (
                      <EnvelopeSimpleIcon
                        className="size-4.5"
                        weight="fill"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-[11px] font-semibold sm:text-xs">
                      {copiedField === "email" ? "Copiado" : "Correo"}
                    </span>
                  </button>
                }
              />
            )}
          </div>
        )}
      </div>
    </header>
  );
}

export function StationDetailsProfileHeaderSkeleton() {
  return (
    <header>
      <Skeleton className="aspect-2/1 w-full rounded-2xl sm:aspect-3/1 md:aspect-4/1" />
      <div className="relative z-10 flex items-start justify-between gap-3 pt-3 sm:px-3">
        <Skeleton className="-mt-13 ml-3 h-20 w-20 rounded-2xl ring-4 ring-background sm:-mt-15 sm:ml-1 sm:h-24 sm:w-24" />
      </div>
      <div className="mt-4 flex flex-col gap-2.5 sm:px-4">
        <Skeleton className="h-8 w-72 sm:h-9 sm:w-96" />
        <Skeleton className="h-4 w-64" />
        <div className="flex gap-5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="mt-1.5 flex gap-2.5 sm:max-w-lg">
          <Skeleton className="h-14 flex-1 rounded-xl" />
          <Skeleton className="h-14 flex-1 rounded-xl" />
          <Skeleton className="h-14 flex-1 rounded-xl" />
        </div>
      </div>
    </header>
  );
}
