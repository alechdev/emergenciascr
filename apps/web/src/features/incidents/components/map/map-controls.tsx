import {
  CompassIcon,
  GlobeHemisphereWestIcon,
  MapTrifoldIcon,
  NavigationArrowIcon
} from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

import type { MapStyleMode } from "@/features/incidents/lib/map-viewport";

export function MapControls({
  styleMode,
  locating,
  hasUserLocation,
  showDynamicCompass,
  mapBearing,
  onToggleStyle,
  onLocateMe,
  onResetNorth
}: {
  styleMode: MapStyleMode;
  locating: boolean;
  hasUserLocation: boolean;
  showDynamicCompass: boolean;
  mapBearing: number;
  onToggleStyle: () => void;
  onLocateMe: () => void;
  onResetNorth: () => void;
}) {
  // Apple Maps-style floating top-right control stack (mobile & desktop)
  return (
    <div className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] right-3 z-20 flex flex-col gap-2 sm:top-[6.25rem] sm:right-2.5">
      <div className="flex flex-col overflow-hidden rounded-2xl border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150">
        <button
          type="button"
          onClick={onToggleStyle}
          aria-label={
            styleMode === "standard" ? "Cambiar a vista satélite" : "Cambiar a mapa estándar"
          }
          title={styleMode === "standard" ? "Vista satélite" : "Mapa estándar"}
          className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center text-foreground transition-colors hover:bg-accent/70 active:bg-accent sm:size-9">
          {styleMode === "standard" ? (
            <GlobeHemisphereWestIcon className="size-4.5" />
          ) : (
            <MapTrifoldIcon className="size-4.5 text-primary" />
          )}
        </button>

        <div className="h-px bg-border/60" />

        <button
          type="button"
          onClick={onLocateMe}
          disabled={locating}
          aria-label="Centrar en mi ubicación"
          title="Mi ubicación"
          className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center text-foreground transition-colors hover:bg-accent/70 active:bg-accent disabled:opacity-60 sm:size-9">
          <NavigationArrowIcon
            className={cn("size-4.5", locating && "animate-pulse text-primary")}
            weight={hasUserLocation ? "fill" : "regular"}
          />
        </button>
      </div>

      {showDynamicCompass && (
        <button
          type="button"
          onClick={onResetNorth}
          aria-label="Restablecer orientación al norte"
          title="Restablecer norte"
          className="inline-flex size-11 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-border/80 bg-card/88 bg-linear-to-b from-white/[0.05] to-transparent text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl backdrop-saturate-150 transition-colors hover:bg-accent/70 sm:size-9">
          <CompassIcon
            className="size-5 text-primary"
            style={{ transform: `rotate(${-mapBearing}deg)` }}
          />
        </button>
      )}
    </div>
  );
}

export function MapStatusNotices({
  mapReady,
  isPending,
  locationNotice,
  isError
}: {
  mapReady: boolean;
  isPending: boolean;
  locationNotice: string | null;
  isError: boolean;
}) {
  return (
    <>
      {/* Top-center status & error pills — never hidden behind desktop sidebar or mobile sheet */}
      {(isPending || locationNotice) && mapReady && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-border/80 bg-card/90 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl sm:top-4">
          {locationNotice ?? "Actualizando incidentes..."}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-destructive/40 bg-card/95 px-4 py-1.5 text-xs font-medium text-foreground shadow-(--shadow-tactile-surface) backdrop-blur-xl sm:top-4">
          No se pudieron cargar los incidentes.
        </div>
      )}
    </>
  );
}
