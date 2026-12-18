import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import { isKnownDate } from "@emergenciascr/lib/missing-date";
import { CustomChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { useEffect, useMemo, useRef, useState } from "react";

import { SectionHeading } from "@/features/incidents/components/details/section-heading";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle
} from "@/features/shared/ui/dialog";
import "@/features/shared/ui/echarts/chart";
import { escapeTooltipHtml, tooltipRow, tooltipShell } from "@/features/shared/ui/echarts/tooltip";
import { Skeleton } from "@/features/shared/ui/skeleton";
import { Route } from "@/routes/_dashboard/incidentes/$slug";

import type { EChartsType } from "echarts/core";

echarts.use([CustomChart, GridComponent, TooltipComponent]);

type VehicleTimeData = ReturnType<typeof Route.useLoaderData>["responseTimes"][number];

type PhaseKey = "response" | "onScene" | "return";

type WaterfallSegment = {
  phase: PhaseKey;
  startMs: number;
  endMs: number;
  durationSeconds: number;
  isEnRoute?: boolean;
};

type WaterfallRow = {
  vehicle: VehicleTimeData;
  startMs: number;
  endMs: number;
  segments: WaterfallSegment[];
};

const PHASE_META: Record<PhaseKey, { label: string; cssVar: string; fallback: string }> = {
  response: { label: "Respuesta", cssVar: "--chart-1", fallback: "#facc15" },
  onScene: { label: "En escena", cssVar: "--chart-2", fallback: "#f59e0b" },
  return: { label: "Regreso", cssVar: "--chart-3", fallback: "#ea580c" }
};

const PHASE_ORDER: readonly PhaseKey[] = ["response", "onScene", "return"];
const AXIS_FONT_FAMILY = '"Allo", system-ui, sans-serif';

function formatSecondsToHMS(seconds: number): string {
  if (seconds <= 0) return "0s";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

  return parts.join(" ");
}

function formatClock(dateString: string | null): string {
  if (!isKnownDate(dateString)) return "N/A";
  return formatCostaRicaDate(dateString, "paddedTime");
}

function formatAxisClock(ms: number, includeSeconds: boolean): string {
  return formatCostaRicaDate(ms, {
    hour: "numeric",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: true
  });
}

function parseTimestampMs(value: string | null): number | null {
  if (!isKnownDate(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function resolveCssVar(el: HTMLElement, cssVar: string, fallback: string): string {
  const raw = getComputedStyle(el).getPropertyValue(cssVar).trim();
  if (!raw) return fallback;
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext("2d");
  if (!ctx) return raw;
  ctx.fillStyle = fallback;
  ctx.fillStyle = raw;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  if (a === 0) return fallback;
  return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

function createHatchedPattern(strokeColor: string): HTMLCanvasElement {
  const size = 10;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, size + 2);
    ctx.lineTo(size + 2, -2);
    ctx.moveTo(-2, 2);
    ctx.lineTo(2, -2);
    ctx.moveTo(size - 2, size + 2);
    ctx.lineTo(size + 2, size - 2);
    ctx.stroke();
  }
  return canvas;
}

function buildWaterfallData(vehicles: VehicleTimeData[], incidentTimestamp: string) {
  const fallbackAnchorMs = parseTimestampMs(incidentTimestamp) ?? Date.now();
  const rows: WaterfallRow[] = [];

  for (const vehicle of vehicles) {
    if (vehicle.totalTimeSeconds <= 0 && !vehicle.isEnRoute) continue;

    const dispatchedMs = parseTimestampMs(vehicle.dispatchedTime);
    const arrivalMs = parseTimestampMs(vehicle.arrivalTime);
    const departureMs = parseTimestampMs(vehicle.departureTime);

    const startMs = dispatchedMs ?? arrivalMs ?? departureMs ?? fallbackAnchorMs;
    const segments: WaterfallSegment[] = [];
    let cursorMs = startMs;

    if (vehicle.responseTimeSeconds > 0) {
      const endMs = cursorMs + vehicle.responseTimeSeconds * 1000;
      segments.push({
        phase: "response",
        startMs: cursorMs,
        endMs,
        durationSeconds: vehicle.responseTimeSeconds
      });
      cursorMs = endMs;
    }

    if (vehicle.onSceneTimeSeconds > 0) {
      const segStart = arrivalMs != null && arrivalMs >= cursorMs ? arrivalMs : cursorMs;
      const endMs = segStart + vehicle.onSceneTimeSeconds * 1000;
      segments.push({
        phase: "onScene",
        startMs: segStart,
        endMs,
        durationSeconds: vehicle.onSceneTimeSeconds
      });
      cursorMs = endMs;
    }

    if (vehicle.returnTimeSeconds > 0) {
      const segStart = departureMs != null && departureMs >= cursorMs ? departureMs : cursorMs;
      const endMs = segStart + vehicle.returnTimeSeconds * 1000;
      segments.push({
        phase: "return",
        startMs: segStart,
        endMs,
        durationSeconds: vehicle.returnTimeSeconds
      });
      cursorMs = endMs;
    } else if (vehicle.isEnRoute) {
      const segStart = departureMs != null && departureMs >= cursorMs ? departureMs : cursorMs;
      const nowMs = Date.now();
      const endMs = Math.max(nowMs, segStart + 60_000);
      segments.push({
        phase: "return",
        startMs: segStart,
        endMs,
        durationSeconds: Math.max(0, Math.round((endMs - segStart) / 1000)),
        isEnRoute: true
      });
      cursorMs = endMs;
    }

    if (segments.length === 0) continue;

    rows.push({
      vehicle,
      startMs: segments[0]?.startMs ?? startMs,
      endMs: cursorMs,
      segments
    });
  }

  // Chronological order: earliest dispatched unit at top, reinforcements staggered below
  rows.sort(
    (a, b) => a.startMs - b.startMs || a.vehicle.totalTimeSeconds - b.vehicle.totalTimeSeconds
  );

  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const row of rows) {
    if (row.startMs < minMs) minMs = row.startMs;
    if (row.endMs > maxMs) maxMs = row.endMs;
  }

  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    return { rows: [], minMs: fallbackAnchorMs, maxMs: fallbackAnchorMs + 60_000 };
  }

  const span = Math.max(maxMs - minMs, 60_000);
  return {
    rows,
    minMs,
    maxMs: maxMs + Math.round(span * 0.03)
  };
}

export function VehicleResponseTimes() {
  const { incident, responseTimes } = Route.useLoaderData();
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const lastOpenedAtRef = useRef(0);

  const { rows, minMs, maxMs } = useMemo(
    () => buildWaterfallData(responseTimes, incident.incidentTimestamp),
    [responseTimes, incident.incidentTimestamp]
  );

  const selectedRow = useMemo(
    () => rows.find((row) => row.vehicle.id === selectedVehicleId) ?? null,
    [rows, selectedVehicleId]
  );

  const handleSelectVehicle = (id: number) => {
    lastOpenedAtRef.current = performance.now();
    // Defer past touchend so the browser's synthesized click does not land on the Dialog backdrop
    window.setTimeout(() => {
      setSelectedVehicleId(id);
    }, 0);
  };

  if (rows.length === 0) {
    return (
      <section aria-labelledby="tiempos">
        <SectionHeading
          id="tiempos"
          title="Tiempos de respuesta"
        />
        <p className="mt-4 text-sm text-muted-foreground">No hay datos de tiempo disponibles.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="tiempos">
      <SectionHeading
        id="tiempos"
        title="Tiempos de respuesta"
      />

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {PHASE_ORDER.map((phase) => (
          <span
            key={phase}
            className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: `var(${PHASE_META[phase].cssVar})` }}
            />
            <span>{PHASE_META[phase].label}</span>
          </span>
        ))}
      </div>

      <VehicleWaterfallChart
        rows={rows}
        minMs={minMs}
        maxMs={maxMs}
        selectedVehicleId={selectedVehicleId}
        onSelectVehicle={handleSelectVehicle}
      />

      <p className="mt-1 text-center text-xs text-muted-foreground/80">
        Tocá una unidad para ver las horas exactas
      </p>

      <VehicleDetailDialog
        row={selectedRow}
        onOpenChange={(open, reason) => {
          if (open) return;
          // Ignore ghost clicks synthesized right after touchend on mobile
          if (reason === "outside-press" && performance.now() - lastOpenedAtRef.current < 400) {
            return;
          }
          setSelectedVehicleId(null);
        }}
      />
    </section>
  );
}

function VehicleWaterfallChart({
  rows,
  minMs,
  maxMs,
  selectedVehicleId,
  onSelectVehicle
}: {
  rows: WaterfallRow[];
  minMs: number;
  maxMs: number;
  selectedVehicleId: number | null;
  onSelectVehicle: (vehicleId: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartInstance, setChartInstance] = useState<EChartsType | null>(null);
  const [containerWidth, setContainerWidth] = useState(640);
  const [themeRevision, setThemeRevision] = useState(0);
  const [fontRevision, setFontRevision] = useState(0);

  const onSelectRef = useRef(onSelectVehicle);
  onSelectRef.current = onSelectVehicle;

  // Initialize ECharts instance + ResizeObserver + theme/font listeners
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    setChartInstance(chart);
    setContainerWidth(el.clientWidth || 640);

    const resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      if (width > 0) setContainerWidth(width);
      if (!chart.isDisposed()) chart.resize();
    });
    resizeObserver.observe(el);

    const themeObserver = new MutationObserver(() => {
      setThemeRevision((n) => n + 1);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"]
    });

    let cancelled = false;
    if (typeof document !== "undefined" && "fonts" in document) {
      void Promise.all([document.fonts.load('12px "Allo"'), document.fonts.ready]).then(() => {
        if (!cancelled) setFontRevision((n) => n + 1);
      });
    }

    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      themeObserver.disconnect();
      if (!chart.isDisposed()) chart.dispose();
      setChartInstance(null);
    };
  }, []);

  // Click / tap handler across the full row (bars + label + empty track) to open vehicle detail dialog
  useEffect(() => {
    if (!chartInstance || chartInstance.isDisposed()) return;

    const zr = chartInstance.getZr();
    const handleZrClick = (event: { offsetX: number; offsetY: number }) => {
      const point = chartInstance.convertFromPixel({ gridIndex: 0 }, [
        event.offsetX,
        event.offsetY
      ]);
      if (!Array.isArray(point)) return;
      const rowIdx = Math.round(point[1] ?? -1);
      const row = rows[rowIdx];
      if (row) {
        onSelectRef.current(row.vehicle.id);
      }
    };

    zr.on("click", handleZrClick);
    return () => {
      if (!chartInstance.isDisposed()) {
        zr.off("click", handleZrClick);
      }
    };
  }, [chartInstance, rows]);

  // Push chart option whenever data, selection, viewport width, theme, or fonts change
  useEffect(() => {
    if (!chartInstance || chartInstance.isDisposed()) return;
    const el = containerRef.current;
    if (!el) return;

    const isCompact = containerWidth < 520;
    const isMobile =
      containerWidth < 640 ||
      (typeof window !== "undefined" && window.matchMedia("(hover: none)").matches);
    const spanMs = maxMs - minMs;
    const includeSeconds = spanMs < 5 * 60 * 1000;

    const colors: Record<PhaseKey, string> = {
      response: resolveCssVar(el, PHASE_META.response.cssVar, PHASE_META.response.fallback),
      onScene: resolveCssVar(el, PHASE_META.onScene.cssVar, PHASE_META.onScene.fallback),
      return: resolveCssVar(el, PHASE_META.return.cssVar, PHASE_META.return.fallback)
    };
    const mutedFg = resolveCssVar(el, "--muted-foreground", "#71717a");
    const borderColor = resolveCssVar(el, "--border", "rgba(128,128,128,0.2)");
    const enRoutePattern = createHatchedPattern(colors.return);

    const categories = rows.map((row) => row.vehicle.vehicle);
    const segmentItems: Array<{
      value: [number, number, number];
      rowIndex: number;
      vehicleId: number;
      phase: PhaseKey;
      isEnRoute: boolean;
    }> = [];

    rows.forEach((row, rowIndex) => {
      for (const seg of row.segments) {
        segmentItems.push({
          value: [rowIndex, seg.startMs, seg.endMs],
          rowIndex,
          vehicleId: row.vehicle.id,
          phase: seg.phase,
          isEnRoute: Boolean(seg.isEnRoute)
        });
      }
    });

    const barHeight = isCompact ? 11 : 12;
    const maxLabelWidth = isCompact ? 76 : 112;
    const longestLabelLen = Math.max(...categories.map((c) => c.length), 4);
    const gridLeft = Math.min(
      Math.max(longestLabelLen * 7.5 + 16, isCompact ? 56 : 68),
      maxLabelWidth + 14
    );

    chartInstance.setOption(
      {
        animationDuration: 320,
        animationEasing: "cubicOut",
        textStyle: {
          fontFamily: AXIS_FONT_FAMILY
        },
        grid: {
          top: 12,
          bottom: 28,
          left: gridLeft,
          right: isCompact ? 12 : 16,
          containLabel: false
        },
        tooltip: {
          show: !isMobile,
          trigger: "item",
          confine: true,
          backgroundColor: "transparent",
          borderWidth: 0,
          padding: 0,
          extraCssText: "box-shadow:none;pointer-events:none;",
          formatter: (params: unknown) => {
            const p = params as { data?: { rowIndex?: number } };
            const row = typeof p.data?.rowIndex === "number" ? rows[p.data.rowIndex] : undefined;
            if (!row) return "";

            const v = row.vehicle;
            const title = v.station ? `${v.vehicle} · ${v.station}` : v.vehicle;
            const subtitle = `${formatClock(v.dispatchedTime)} → ${
              v.isEnRoute ? "En camino" : formatClock(v.departureTime)
            } · Total ${formatSecondsToHMS(v.totalTimeSeconds)}`;

            const body = PHASE_ORDER.map((phase) => {
              const seconds =
                phase === "response"
                  ? v.responseTimeSeconds
                  : phase === "onScene"
                    ? v.onSceneTimeSeconds
                    : v.returnTimeSeconds;
              const valueText =
                phase === "return" && v.isEnRoute ? "En camino" : formatSecondsToHMS(seconds);
              const swatch = `<div class="h-2.5 w-2.5 shrink-0 rounded-[2px]" style="background:${escapeTooltipHtml(`var(${PHASE_META[phase].cssVar})`)}"></div>`;
              return tooltipRow({
                indicatorHtml: swatch,
                labelText: PHASE_META[phase].label,
                valueText,
                dimmed: seconds === 0 && !(phase === "return" && v.isEnRoute) ? " opacity-45" : ""
              });
            }).join("");

            return tooltipShell({
              label: title,
              subtitle,
              body,
              roundness: "lg",
              variant: "frosted-glass"
            });
          }
        },
        xAxis: {
          type: "time",
          min: minMs,
          max: maxMs,
          splitNumber: isCompact ? 3 : 5,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: {
            show: true,
            lineStyle: {
              type: "dashed",
              color: borderColor,
              opacity: 0.45
            }
          },
          axisLabel: {
            color: mutedFg,
            fontSize: 12,
            fontFamily: AXIS_FONT_FAMILY,
            margin: 10,
            hideOverlap: true,
            formatter: (value: number) => formatAxisClock(value, includeSeconds)
          }
        },
        yAxis: {
          type: "category",
          inverse: true,
          data: categories,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            color: mutedFg,
            fontSize: 12,
            fontFamily: AXIS_FONT_FAMILY,
            margin: 10,
            width: maxLabelWidth,
            overflow: "truncate",
            ellipsis: "…"
          }
        },
        series: [
          {
            type: "custom",
            name: "Tiempos",
            cursor: "pointer",
            renderItem: (params: unknown, api: unknown) => {
              const p = params as {
                dataIndex: number;
                coordSys: { x: number; y: number; width: number; height: number };
              };
              const a = api as {
                value: (idx: number) => number;
                coord: (val: [number, number]) => [number, number];
              };

              const item = segmentItems[p.dataIndex];
              if (!item) return null;

              const rowIdx = a.value(0);
              const startPt = a.coord([a.value(1), rowIdx]);
              const endPt = a.coord([a.value(2), rowIdx]);

              const rawWidth = Math.max(endPt[0] - startPt[0], 4);
              const gap = rawWidth > 6 ? 1.5 : 0;
              const x = startPt[0] + gap / 2;
              const width = Math.max(rawWidth - gap, 3);
              const y = startPt[1] - barHeight / 2;

              const isDimmed = selectedVehicleId !== null && item.vehicleId !== selectedVehicleId;
              const baseColor = colors[item.phase];

              const rectShape = echarts.graphic.clipRectByRect(
                { x, y, width, height: barHeight },
                {
                  x: p.coordSys.x,
                  y: p.coordSys.y,
                  width: p.coordSys.width,
                  height: p.coordSys.height
                }
              );

              if (!rectShape) return null;

              return {
                type: "rect",
                shape: {
                  ...rectShape,
                  r: 4
                },
                style: item.isEnRoute
                  ? {
                      fill: { image: enRoutePattern, repeat: "repeat" },
                      stroke: baseColor,
                      lineWidth: 1.25,
                      opacity: isDimmed ? 0.3 : 0.95
                    }
                  : {
                      fill: baseColor,
                      opacity: isDimmed ? 0.3 : 0.95,
                      shadowBlur: isDimmed ? 0 : 8,
                      shadowColor: baseColor
                    }
              };
            },
            encode: {
              x: [1, 2],
              y: 0
            },
            data: segmentItems
          }
        ]
      },
      true
    );
  }, [
    chartInstance,
    rows,
    minMs,
    maxMs,
    selectedVehicleId,
    containerWidth,
    themeRevision,
    fontRevision
  ]);

  const rowHeight = 36;
  const chartHeight = Math.max(120, 44 + rows.length * rowHeight);

  return (
    <div
      ref={containerRef}
      style={{ height: chartHeight }}
      className="mt-3 w-full"
    />
  );
}

function VehicleDetailDialog({
  row,
  onOpenChange
}: {
  row: WaterfallRow | null;
  onOpenChange: (open: boolean, reason?: string) => void;
}) {
  const vehicle = row?.vehicle;
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
  } | null>(null);

  useEffect(() => {
    if (!row) {
      setDragOffsetY(0);
      setIsDragging(false);
      dragRef.current = null;
    }
  }, [row]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    dragRef.current = {
      startY: touch.clientY,
      lastY: touch.clientY,
      lastTime: performance.now(),
      velocityY: 0
    };
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    const touch = e.touches[0];
    if (!state || !touch) return;

    const now = performance.now();
    const dt = Math.max(1, now - state.lastTime);
    state.velocityY = (touch.clientY - state.lastY) / dt;
    state.lastY = touch.clientY;
    state.lastTime = now;

    const deltaY = touch.clientY - state.startY;
    if (deltaY > 0) {
      setDragOffsetY(deltaY);
    } else {
      // Subtle upward rubber-band without triggering page scroll
      setDragOffsetY(Math.round(deltaY * 0.15));
    }
  };

  const handleTouchEnd = () => {
    const state = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);

    if (!state) return;
    const deltaY = state.lastY - state.startY;
    if (deltaY > 72 || state.velocityY > 0.45) {
      setDragOffsetY(0);
      onOpenChange(false, "swipe-dismiss");
      return;
    }
    setDragOffsetY(0);
  };

  return (
    <Dialog
      open={row !== null}
      onOpenChange={(open, details) => onOpenChange(open, details.reason)}>
      <DialogPopup
        className="overscroll-contain max-sm:touch-none sm:max-w-md"
        style={
          dragOffsetY !== 0 || isDragging
            ? {
                transform: `translateY(${dragOffsetY}px)`,
                transition: isDragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
              }
            : undefined
        }
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}>
        {vehicle && (
          <>
            <div
              aria-hidden="true"
              className="flex justify-center pt-2.5 pb-0.5 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
            </div>

            <DialogHeader className="max-sm:pt-3">
              <DialogTitle className="pe-8 leading-snug break-words">{vehicle.vehicle}</DialogTitle>
              <DialogDescription>
                {vehicle.station} · Duración total{" "}
                <span className="font-medium text-foreground tabular-nums">
                  {formatSecondsToHMS(vehicle.totalTimeSeconds)}
                </span>
              </DialogDescription>
            </DialogHeader>

            <DialogPanel
              scrollFade={false}
              className="space-y-4 max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <dl className="grid grid-cols-3 gap-3 rounded-xl border border-border/70 bg-muted/35 p-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Despacho</dt>
                  <dd className="mt-1 font-medium text-foreground tabular-nums">
                    {formatClock(vehicle.dispatchedTime)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Llegada</dt>
                  <dd className="mt-1 font-medium text-foreground tabular-nums">
                    {formatClock(vehicle.arrivalTime)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Retiro</dt>
                  <dd className="mt-1 font-medium text-foreground tabular-nums">
                    {vehicle.isEnRoute ? "En camino" : formatClock(vehicle.departureTime)}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                {PHASE_ORDER.map((phase) => {
                  const seconds =
                    phase === "response"
                      ? vehicle.responseTimeSeconds
                      : phase === "onScene"
                        ? vehicle.onSceneTimeSeconds
                        : vehicle.returnTimeSeconds;
                  const valueText =
                    phase === "return" && vehicle.isEnRoute
                      ? "En camino"
                      : formatSecondsToHMS(seconds);

                  return (
                    <div
                      key={phase}
                      className="flex items-center justify-between gap-4 text-sm">
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-[3px]"
                          style={{ backgroundColor: `var(${PHASE_META[phase].cssVar})` }}
                        />
                        {PHASE_META[phase].label}
                      </span>
                      <span className="font-medium text-foreground tabular-nums">{valueText}</span>
                    </div>
                  );
                })}
              </div>
            </DialogPanel>
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}

export function VehicleResponseTimesSkeleton() {
  return (
    <section>
      <Skeleton className="mb-3 h-7 w-56" />
      <div className="mb-4 flex gap-4">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="space-y-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4">
            <Skeleton className="h-4 w-14" />
            <Skeleton className="h-3 flex-1 rounded" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default VehicleResponseTimes;
