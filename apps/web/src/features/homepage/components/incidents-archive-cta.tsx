import { formatCostaRicaDate } from "@emergenciascr/lib/costa-rica-time";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";

import { incidentArchiveSummaryQueryOptions } from "@/features/homepage/functions/get-incident-archive-summary";
import {
  INCIDENT_GLYPHS,
  IncidentGlyphSvg,
  type IncidentGlyphKey
} from "@/features/shared/ui/incident-type-icon";
import { resolveIncidentTypeColor } from "@/lib/incident-type-colors";

const numberFormatter = new Intl.NumberFormat("es-CR");

type FallingIconDef = {
  glyph: IncidentGlyphKey;
  typeCode: string;
};

const FALLING_ICON_POOL: readonly FallingIconDef[] = [
  { glyph: "fire", typeCode: "1" },
  { glyph: "house", typeCode: "1" },
  { glyph: "water", typeCode: "2" },
  { glyph: "wind", typeCode: "3" },
  { glyph: "tree", typeCode: "3" },
  { glyph: "earth", typeCode: "4" },
  { glyph: "bolt", typeCode: "5" },
  { glyph: "hazmat", typeCode: "5" },
  { glyph: "rescue", typeCode: "6" },
  { glyph: "snake", typeCode: "6" },
  { glyph: "bee", typeCode: "6" },
  { glyph: "paw", typeCode: "6" },
  { glyph: "car", typeCode: "7" },
  { glyph: "medical", typeCode: "8" },
  { glyph: "special", typeCode: "10" }
];

type Particle = {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  driftPhase: number;
  angle: number;
  angularVelocity: number;
  opacity: number;
  iconIndex: number;
};

function createParticle(width: number, height: number, scatterY: boolean): Particle {
  // 3 depth layers: back (smaller, slower, fainter) → front (larger, slightly faster)
  const depth = Math.random();
  const size = 24 + depth * 20;
  const speedY = 16 + depth * 26;
  const spinDir = Math.random() < 0.5 ? -1 : 1;
  const angularVelocity = spinDir * (0.22 + Math.random() * 0.52);

  return {
    x: Math.random() * width,
    y: scatterY ? Math.random() * (height + size * 2) - size : -size - Math.random() * 60,
    size,
    speedY,
    driftAmp: 8 + Math.random() * 16,
    driftFreq: 0.35 + Math.random() * 0.55,
    driftPhase: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI * 2,
    angularVelocity,
    opacity: 0.22 + depth * 0.26,
    iconIndex: Math.floor(Math.random() * FALLING_ICON_POOL.length)
  };
}

function buildSpriteCanvas(def: FallingIconDef, isDark: boolean): HTMLCanvasElement {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const cx = size / 2;
  const cy = size / 2;
  const r = 26;
  const color = resolveIncidentTypeColor(def.typeCode);

  // Soft tinted badge disc
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  // Subtle top highlight inside the disc
  const sheen = ctx.createRadialGradient(cx, cy - r * 0.65, 2, cx, cy, r);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.34)");
  sheen.addColorStop(0.6, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(0, 0, 0, 0.18)");
  ctx.fillStyle = sheen;
  ctx.fill();

  // Draw the vector glyph inside
  const glyph = INCIDENT_GLYPHS[def.glyph];
  const glyphSize = 28 * (glyph.scale ?? 1);
  const scale = glyphSize / Math.max(glyph.width, glyph.height);
  const fg = isDark ? "rgba(10, 10, 14, 0.82)" : "rgba(255, 255, 255, 0.96)";
  const path = new Path2D(glyph.d);

  ctx.save();
  ctx.translate(cx - (glyph.width * scale) / 2, cy - (glyph.height * scale) / 2);
  ctx.scale(scale, scale);
  if (glyph.strokeWidth) {
    ctx.strokeStyle = fg;
    ctx.lineWidth = glyph.strokeWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fillStyle = fg;
    ctx.fill(path, glyph.fillRule ?? "nonzero");
  }
  ctx.restore();

  return canvas;
}

function FallingIncidentIconsCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = canvas.clientWidth || 800;
    let height = canvas.clientHeight || 360;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const syncCanvasSize = () => {
      width = canvas.clientWidth || 800;
      height = canvas.clientHeight || 360;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    syncCanvasSize();

    let isDark = document.documentElement.classList.contains("dark");
    let sprites = FALLING_ICON_POOL.map((def) => buildSpriteCanvas(def, isDark));

    const targetCount = () => Math.max(14, Math.min(28, Math.round(width / 38)));
    let particles: Particle[] = Array.from({ length: targetCount() }, () =>
      createParticle(width, height, true)
    );

    const drawFrame = (dtSec: number, elapsedSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!p) continue;

        if (dtSec > 0) {
          p.y += p.speedY * dtSec;
          p.angle += p.angularVelocity * dtSec;

          if (p.y - p.size > height + 16) {
            particles[i] = createParticle(width, height, false);
            continue;
          }
        }

        const driftX = Math.sin(elapsedSec * p.driftFreq + p.driftPhase) * p.driftAmp;
        const sprite = sprites[p.iconIndex];
        if (!sprite) continue;

        // Soft fade-in at the very top and fade-out near the bottom edge
        const topFade = Math.min(1, Math.max(0, (p.y + p.size * 0.5) / 60));
        const bottomFade = Math.min(1, Math.max(0, (height - p.y + p.size * 0.4) / 70));
        const alpha = p.opacity * topFade * bottomFade;
        if (alpha <= 0.01) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x + driftX, p.y);
        ctx.rotate(p.angle);
        ctx.drawImage(sprite, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
    };

    let rafId = 0;
    let isVisible = true;
    let lastTime = performance.now();
    let elapsedSec = 0;

    const tick = (now: number) => {
      const dtSec = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsedSec += dtSec;
      drawFrame(dtSec, elapsedSec);
      if (isVisible && !prefersReducedMotion) {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (prefersReducedMotion) {
      drawFrame(0, 0);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      const desired = targetCount();
      if (particles.length < desired) {
        while (particles.length < desired) {
          particles.push(createParticle(width, height, true));
        }
      } else if (particles.length > desired) {
        particles = particles.slice(0, desired);
      }
      if (prefersReducedMotion) drawFrame(0, elapsedSec);
    });
    resizeObserver.observe(canvas);

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? true;
        if (visible === isVisible) return;
        isVisible = visible;
        if (isVisible && !prefersReducedMotion) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(tick);
        } else {
          cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.05 }
    );
    visibilityObserver.observe(canvas);

    const themeObserver = new MutationObserver(() => {
      const nextDark = document.documentElement.classList.contains("dark");
      if (nextDark === isDark) return;
      isDark = nextDark;
      sprites = FALLING_ICON_POOL.map((def) => buildSpriteCanvas(def, isDark));
      if (prefersReducedMotion) drawFrame(0, elapsedSec);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"]
    });

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      themeObserver.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full blur-[1.5px]"
      style={{
        maskImage:
          "radial-gradient(ellipse 68% 64% at 50% 52%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.72) 55%, rgba(0,0,0,0.95) 100%)",
        WebkitMaskImage:
          "radial-gradient(ellipse 68% 64% at 50% 52%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.72) 55%, rgba(0,0,0,0.95) 100%)"
      }}
    />
  );
}

export function IncidentsArchiveCta() {
  const { data } = useQuery({
    ...incidentArchiveSummaryQueryOptions(),
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000
  });

  const formattedTotal = useMemo(() => {
    if (!data?.totalIncidents) return null;
    return numberFormatter.format(data.totalIncidents);
  }, [data?.totalIncidents]);

  const oldestMonthYear = useMemo(() => {
    if (!data?.oldestIncidentTimestamp) return null;
    return formatCostaRicaDate(data.oldestIncidentTimestamp, {
      month: "long",
      year: "numeric"
    }).toLowerCase();
  }, [data?.oldestIncidentTimestamp]);

  return (
    <section
      aria-labelledby="archive-cta-heading"
      className="my-10 sm:my-12 lg:my-14">
      <div className="relative isolate overflow-hidden rounded-3xl border border-primary/25 bg-card px-6 py-14 text-center shadow-[0_24px_70px_-34px_color-mix(in_oklab,var(--primary)_42%,transparent)] sm:px-12 sm:py-16 dark:border-primary/30 dark:bg-zinc-950/95">
        {/* Top-down atmospheric primary wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(115% 88% at 50% -14%, color-mix(in oklab, var(--primary) 34%, transparent) 0%, color-mix(in oklab, var(--primary) 10%, transparent) 44%, transparent 76%)"
          }}
        />

        {/* Subtle halftone dot texture across the upper glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35 dark:opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(color-mix(in oklab, var(--primary) 55%, currentColor) 1px, transparent 1px)",
            backgroundSize: "14px 14px",
            maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, transparent 70%)",
            WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, transparent 70%)"
          }}
        />

        {/* Crisp luminous top hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-primary/70 to-transparent"
        />

        {/* Falling, softly out-of-focus incident type icons with 2D tumble physics */}
        <FallingIncidentIconsCanvas />

        {/* Centered foreground content */}
        <div className="relative z-10 mx-auto flex max-w-xl flex-col items-center">
          <div
            aria-hidden="true"
            className="mb-6 flex size-14 items-center justify-center rounded-2xl border border-primary/35 bg-linear-to-b from-primary/28 to-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_12px_28px_-10px_color-mix(in_oklab,var(--primary)_60%,transparent)] backdrop-blur-md dark:border-primary/40 dark:from-primary/35 dark:to-primary/12 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_32px_-8px_rgba(0,0,0,0.65)]">
            <IncidentGlyphSvg
              code="1"
              className="size-7 drop-shadow-[0_2px_6px_color-mix(in_oklab,var(--primary)_55%,transparent)]"
            />
          </div>

          <h2
            id="archive-cta-heading"
            className="font-heading text-3xl font-semibold tracking-tight text-balance text-foreground sm:text-4xl">
            Explora el historial completo
          </h2>

          <p className="mt-3 max-w-md text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base">
            {formattedTotal && oldestMonthYear ? (
              <>
                Emergencias CR registra{" "}
                <span
                  className="font-semibold text-foreground tabular-nums"
                  suppressHydrationWarning>
                  {formattedTotal}
                </span>{" "}
                incidentes desde{" "}
                <span
                  className="font-medium text-foreground"
                  suppressHydrationWarning>
                  {oldestMonthYear}
                </span>
                . Buscá por mapa, estación, fecha o tipo de emergencia.
              </>
            ) : (
              "Consultá el archivo completo de emergencias atendidas en Costa Rica por mapa, estación, fecha o tipo de incidente."
            )}
          </p>

          <Link
            to="/incidentes"
            className="group mt-7 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_-8px_color-mix(in_oklab,var(--primary)_70%,transparent)] transition-[transform,background-color,box-shadow] duration-150 hover:bg-primary/92 active:scale-[0.98]">
            <span>Explorar incidentes</span>
            <ArrowRightIcon
              className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
