import { WarningIcon } from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

import provincesData from "@/data/costa-rica-provinces.json";
import {
  MOBILE_H,
  MOBILE_MAP_BOTTOM,
  MOBILE_MAP_PAD_X,
  MOBILE_MAP_TOP,
  MOBILE_MIN_PIN_SPACING,
  MOBILE_W,
  assignMobileCalloutSlots,
  separateOverlappingPoints
} from "@/features/homepage/lib/mobile-map-layout";
import { cn } from "@/lib/utils";

export type HeroMapPing = {
  id: number;
  slug: string;
  title: string;
  stationName: string | null;
  imageUrl?: string | null;
  latitude: number;
  longitude: number;
  isOpen?: boolean;
};

function formatStationLabel(stationName: string | null | undefined): string {
  const trimmed = stationName?.trim();
  if (!trimmed) return "Sin estación";
  return /^estación\b/i.test(trimmed) ? trimmed : `Estación ${trimmed}`;
}

type Ring = ReadonlyArray<readonly [number, number]>;
type ProvinceRaw = {
  name: string;
  rings: ReadonlyArray<Ring>;
};

const CR_BOUNDS = provincesData.bounds;
const PROVINCES_RAW = provincesData.provinces as ReadonlyArray<ProvinceRaw>;

const VIEW_W = 640;
const VIEW_H = 500;
const PAD = 24;
const MIN_PIN_SPACING = 36;

const MEAN_COS = Math.cos(((CR_BOUNDS.minLat + CR_BOUNDS.maxLat) / 2) * (Math.PI / 180));
const LON_SPAN = (CR_BOUNDS.maxLon - CR_BOUNDS.minLon) * MEAN_COS;
const LAT_SPAN = CR_BOUNDS.maxLat - CR_BOUNDS.minLat;

// Desktop projection
const SCALE = Math.min((VIEW_W - PAD * 2) / LON_SPAN, (VIEW_H - PAD * 2) / LAT_SPAN);
const DRAW_W = LON_SPAN * SCALE;
const DRAW_H = LAT_SPAN * SCALE;
const OFFSET_X = (VIEW_W - DRAW_W) / 2;
const OFFSET_Y = (VIEW_H - DRAW_H) / 2;

function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  return {
    x: OFFSET_X + (lon - CR_BOUNDS.minLon) * MEAN_COS * SCALE,
    y: OFFSET_Y + (CR_BOUNDS.maxLat - lat) * SCALE
  };
}

// Mobile projection (map centered between top & bottom callout bands)
const MOBILE_SCALE = Math.min(
  (MOBILE_W - MOBILE_MAP_PAD_X * 2) / LON_SPAN,
  (MOBILE_MAP_BOTTOM - MOBILE_MAP_TOP) / LAT_SPAN
);
const MOBILE_DRAW_W = LON_SPAN * MOBILE_SCALE;
const MOBILE_DRAW_H = LAT_SPAN * MOBILE_SCALE;
const MOBILE_OFFSET_X = (MOBILE_W - MOBILE_DRAW_W) / 2;
const MOBILE_OFFSET_Y = MOBILE_MAP_TOP + (MOBILE_MAP_BOTTOM - MOBILE_MAP_TOP - MOBILE_DRAW_H) / 2;

export function projectMobileLonLat(lon: number, lat: number): { x: number; y: number } {
  return {
    x: MOBILE_OFFSET_X + (lon - CR_BOUNDS.minLon) * MEAN_COS * MOBILE_SCALE,
    y: MOBILE_OFFSET_Y + (CR_BOUNDS.maxLat - lat) * MOBILE_SCALE
  };
}

function ringToPath(
  ring: Ring,
  projector: (lon: number, lat: number) => { x: number; y: number }
): string {
  const parts: string[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const coord = ring[i];
    if (!coord) continue;
    const { x, y } = projector(coord[0], coord[1]);
    parts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i];
    const pj = ring[j];
    if (!pi || !pj) continue;
    const xi = pi[0];
    const yi = pi[1];
    const xj = pj[0];
    const yj = pj[1];
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

const PROVINCE_SHAPES = PROVINCES_RAW.map((province) => ({
  name: province.name,
  rings: province.rings,
  d: province.rings.map((ring) => ringToPath(ring, projectLonLat)).join(" "),
  mobileD: province.rings.map((ring) => ringToPath(ring, projectMobileLonLat)).join(" ")
}));

function findProvinceName(lon: number, lat: number): string | null {
  for (const province of PROVINCE_SHAPES) {
    for (const ring of province.rings) {
      if (pointInRing(lon, lat, ring)) {
        return province.name;
      }
    }
  }
  return null;
}

const GLOSSY_BUBBLE_STYLE = {
  background: "radial-gradient(circle at 35% 22%, #ffffff 0%, #f7f2e8 68%, #e6dccb 100%)",
  boxShadow: "inset 0 2px 3px rgba(255,255,255,0.85), inset 0 -2px 4px rgba(0,0,0,0.08)"
} as const;

export function CostaRicaPreviewMap({
  pings = [],
  activeIncidentId = null,
  onActiveIncidentChange,
  className
}: {
  pings?: HeroMapPing[];
  activeIncidentId?: number | null;
  onActiveIncidentChange?: (id: number | null) => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const projectedDesktopPings = useMemo(() => {
    const raw: Array<HeroMapPing & { x: number; y: number; province: string | null }> = [];
    for (const ping of pings) {
      if (
        ping.latitude < CR_BOUNDS.minLat ||
        ping.latitude > CR_BOUNDS.maxLat ||
        ping.longitude < CR_BOUNDS.minLon ||
        ping.longitude > CR_BOUNDS.maxLon
      ) {
        continue;
      }
      const { x, y } = projectLonLat(ping.longitude, ping.latitude);
      raw.push({
        ...ping,
        x,
        y,
        province: findProvinceName(ping.longitude, ping.latitude)
      });
    }

    return separateOverlappingPoints(raw, MIN_PIN_SPACING, {
      minX: PAD,
      maxX: VIEW_W - PAD,
      minY: PAD,
      maxY: VIEW_H - PAD
    }).map((p) => ({
      ...p,
      pctX: (p.x / VIEW_W) * 100,
      pctY: (p.y / VIEW_H) * 100
    }));
  }, [pings]);

  const mobileCallouts = useMemo(() => {
    const raw: Array<HeroMapPing & { x: number; y: number }> = [];
    for (const ping of pings) {
      if (
        ping.latitude < CR_BOUNDS.minLat ||
        ping.latitude > CR_BOUNDS.maxLat ||
        ping.longitude < CR_BOUNDS.minLon ||
        ping.longitude > CR_BOUNDS.maxLon
      ) {
        continue;
      }
      const { x, y } = projectMobileLonLat(ping.longitude, ping.latitude);
      raw.push({ ...ping, x, y });
    }

    const separated = separateOverlappingPoints(raw, MOBILE_MIN_PIN_SPACING, {
      minX: MOBILE_MAP_PAD_X,
      maxX: MOBILE_W - MOBILE_MAP_PAD_X,
      minY: MOBILE_MAP_TOP + 8,
      maxY: MOBILE_MAP_BOTTOM - 8
    });

    return assignMobileCalloutSlots(separated);
  }, [pings]);

  const activePing = useMemo(
    () => projectedDesktopPings.find((p) => p.id === activeIncidentId) ?? null,
    [projectedDesktopPings, activeIncidentId]
  );

  return (
    <div
      className={cn("relative flex items-center justify-center", className)}
      onMouseLeave={() => onActiveIncidentChange?.(null)}>
      {/* MOBILE (< lg): Costa Rica map with smart non-crossing perimeter callout bubbles */}
      <div className="relative w-full max-w-[440px] lg:hidden">
        <svg
          viewBox={`0 0 ${MOBILE_W} ${MOBILE_H}`}
          role="img"
          aria-label="Mapa de Costa Rica con los últimos despachos"
          className="h-auto w-full select-none">
          {/* 7 provinces — single clean base green with subtle mobile borders */}
          <g strokeLinejoin="round">
            {PROVINCE_SHAPES.map((province) => (
              <path
                key={`m-${province.name}`}
                d={province.mobileD}
                className="fill-primary/18 stroke-primary/18 dark:fill-primary/22 dark:stroke-primary/20"
                strokeWidth={0.75}
              />
            ))}
          </g>

          {/* Smart non-crossing elbow leader lines from markers to callout bubbles */}
          <g
            fill="none"
            className="stroke-foreground/30 dark:stroke-foreground/35"
            strokeWidth={1.15}
            strokeLinecap="round"
            strokeLinejoin="round">
            {mobileCallouts.map(({ pin, slot, path }) => (
              <g key={`leader-${pin.id}`}>
                <path d={path} />
                <circle
                  cx={slot.anchorX}
                  cy={slot.anchorY}
                  r={2.2}
                  className="fill-foreground/45 stroke-none"
                />
              </g>
            ))}
          </g>
        </svg>

        {/* Mobile glossy marker badges + clickable perimeter callout bubbles */}
        <div className="pointer-events-none absolute inset-0">
          {mobileCallouts.map(({ pin, slot }) => (
            <div key={`m-item-${pin.id}`}>
              {/* Marker badge on the map */}
              <Link
                to="/incidentes/$slug"
                params={{ slug: pin.slug }}
                aria-label={`${pin.title}${pin.stationName ? ` — ${pin.stationName}` : ""}`}
                style={{
                  left: `${(pin.x / MOBILE_W) * 100}%`,
                  top: `${(pin.y / MOBILE_H) * 100}%`
                }}
                className="pointer-events-auto absolute z-10 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full">
                <span
                  aria-hidden="true"
                  style={GLOSSY_BUBBLE_STYLE}
                  className="flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-zinc-900/75 shadow-[0_2px_6px_rgba(0,0,0,0.28)] dark:border-zinc-900">
                  {pin.imageUrl ? (
                    <img
                      src={pin.imageUrl}
                      alt=""
                      aria-hidden="true"
                      className="size-4 object-contain"
                      draggable={false}
                    />
                  ) : (
                    <span className="size-2 rounded-full bg-amber-600" />
                  )}
                </span>
              </Link>

              {/* Perimeter callout bubble */}
              <Link
                to="/incidentes/$slug"
                params={{ slug: pin.slug }}
                style={{
                  left: `${(slot.x / MOBILE_W) * 100}%`,
                  top: `${(slot.y / MOBILE_H) * 100}%`,
                  width: `${(slot.w / MOBILE_W) * 100}%`
                }}
                className="pointer-events-auto absolute z-20 flex flex-col justify-center rounded-xl border border-border/80 bg-card bg-linear-to-b from-white/[0.03] to-transparent px-2.5 py-1.5 shadow-(--shadow-tactile-surface) transition-[border-color,box-shadow] not-dark:bg-clip-padding active:border-primary/50 active:shadow-(--shadow-tactile-pressed)">
                <span className="truncate text-[11px] leading-tight font-semibold tracking-tight text-foreground">
                  {pin.title}
                </span>
                <span className="mt-0.5 truncate text-[10px] leading-tight text-muted-foreground">
                  {formatStationLabel(pin.stationName)}
                </span>
              </Link>
            </div>
          ))}
        </div>
      </div>

      {/* DESKTOP (lg+): Large centered map synced bidirectionally with floating toast stack */}
      <div className="relative hidden w-full max-w-[840px] lg:block">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="Mapa interactivo de Costa Rica con los últimos despachos"
          className="h-auto w-full select-none">
          {/* 7 provinces — single clean base green with crisp hairline borders */}
          <g strokeLinejoin="round">
            {PROVINCE_SHAPES.map((province) => {
              const isProvinceActive = activePing?.province === province.name;
              return (
                <path
                  key={province.name}
                  d={province.d}
                  className={cn(
                    "transition-colors duration-150",
                    isProvinceActive
                      ? "fill-primary/28 stroke-primary/48 dark:fill-primary/34 dark:stroke-primary/50"
                      : "fill-primary/18 stroke-primary/32 dark:fill-primary/22 dark:stroke-primary/34"
                  )}
                  strokeWidth={1.15}
                />
              );
            })}
          </g>
        </svg>

        {/* Interactive badge bubbles & Apple Maps-style active balloon pin (matching /incidentes) */}
        <div className="pointer-events-none absolute inset-0">
          {projectedDesktopPings.map((ping) => {
            const isActive = ping.id === activeIncidentId;
            const isDimmed = activeIncidentId !== null && !isActive;

            return (
              <div
                key={ping.id}
                style={{
                  left: `${ping.pctX}%`,
                  top: `${ping.pctY}%`
                }}
                className={cn(
                  "absolute -translate-x-1/2 -translate-y-1/2",
                  isActive ? "z-30" : "z-10"
                )}>
                <button
                  type="button"
                  aria-label={`${ping.title}${ping.stationName ? ` — ${ping.stationName}` : ""}`}
                  onMouseEnter={() => onActiveIncidentChange?.(ping.id)}
                  onMouseLeave={() => onActiveIncidentChange?.(null)}
                  onFocus={() => onActiveIncidentChange?.(ping.id)}
                  onBlur={() => onActiveIncidentChange?.(null)}
                  onClick={() => {
                    void navigate({ to: "/incidentes/$slug", params: { slug: ping.slug } });
                  }}
                  className={cn(
                    "pointer-events-auto relative flex size-9 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                    isActive && "z-30"
                  )}>
                  {isActive ? (
                    <>
                      {/* Active coordinate anchor dot */}
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full border-[1.5px] border-white shadow-xs dark:border-zinc-900"
                        style={{
                          backgroundColor: ping.isOpen ? "#ef4444" : "#d97706"
                        }}
                      />

                      {/* Glossy balloon pin anchored above the coordinate */}
                      <motion.div
                        key={`balloon-${ping.id}`}
                        aria-hidden="true"
                        style={{ transformOrigin: "50% 100%" }}
                        initial={
                          reducedMotion ? { scale: 0.92, opacity: 0 } : { scale: 0.5, rotate: 0 }
                        }
                        animate={
                          reducedMotion
                            ? { scale: 1, opacity: 1 }
                            : {
                                scale: 1,
                                rotate: [0, -9, 6, -3, 1, 0]
                              }
                        }
                        transition={
                          reducedMotion
                            ? { duration: 0.14, ease: "easeOut" }
                            : {
                                scale: {
                                  type: "spring",
                                  stiffness: 380,
                                  damping: 19,
                                  mass: 0.72
                                },
                                rotate: {
                                  duration: 0.75,
                                  ease: "easeInOut",
                                  times: [0, 0.22, 0.44, 0.66, 0.84, 1]
                                }
                              }
                        }
                        className="pointer-events-none absolute bottom-1/2 left-1/2 mb-1 flex -translate-x-1/2 flex-col items-center drop-shadow-[0_6px_14px_rgba(0,0,0,0.34)] will-change-transform">
                        <div
                          className="relative z-10 flex size-12 items-center justify-center rounded-full border-2 border-white p-2 dark:border-zinc-900"
                          style={GLOSSY_BUBBLE_STYLE}>
                          {ping.imageUrl ? (
                            <img
                              src={ping.imageUrl}
                              alt=""
                              aria-hidden="true"
                              className="size-7 object-contain"
                              draggable={false}
                            />
                          ) : (
                            <WarningIcon
                              className="size-6 text-amber-600"
                              weight="fill"
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        <svg
                          width="14"
                          height="8"
                          viewBox="0 0 16 9"
                          fill="none"
                          aria-hidden="true"
                          className="z-0 -mt-[3px]">
                          <path
                            d="M1 0C4.2 0 6.2 3.2 8 8.5C9.8 3.2 11.8 0 15 0H1Z"
                            className="fill-white dark:fill-zinc-900"
                          />
                          <path
                            d="M3.2 0C5.3 0.5 6.8 3 8 6.4C9.2 3 10.7 0.5 12.8 0H3.2Z"
                            fill="#e6dccb"
                          />
                        </svg>
                      </motion.div>
                    </>
                  ) : (
                    /* Idle glossy badge bubble (matching /incidentes badge-icons.ts) */
                    <span
                      aria-hidden="true"
                      style={GLOSSY_BUBBLE_STYLE}
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-zinc-900/75 shadow-[0_2px_6px_rgba(0,0,0,0.28)] transition-[opacity,transform] duration-150 dark:border-zinc-900",
                        isDimmed ? "scale-90 opacity-45" : "opacity-100"
                      )}>
                      {ping.imageUrl ? (
                        <img
                          src={ping.imageUrl}
                          alt=""
                          aria-hidden="true"
                          className="size-5 object-contain"
                          draggable={false}
                        />
                      ) : (
                        <span className="size-2 rounded-full bg-amber-600" />
                      )}
                    </span>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Crisp HTML callout positioned below the active balloon */}
        {activePing ? (
          <div
            aria-hidden="true"
            style={{
              left: `${Math.min(80, Math.max(20, activePing.pctX))}%`,
              top: `${activePing.pctY}%`
            }}
            className="pointer-events-none absolute z-40 mt-3 max-w-[220px] -translate-x-1/2 rounded-xl border border-border/80 bg-popover bg-linear-to-b from-white/[0.03] to-transparent px-2.5 py-1.5 text-xs text-popover-foreground shadow-(--shadow-tactile) not-dark:bg-clip-padding">
            <p className="truncate font-semibold">{activePing.title}</p>
            {activePing.stationName ? (
              <p className="truncate text-[11px] text-muted-foreground">
                {formatStationLabel(activePing.stationName)}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
