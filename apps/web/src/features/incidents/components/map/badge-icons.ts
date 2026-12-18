import { INCIDENT_GLYPHS, getIncidentGlyphKey } from "@/features/shared/ui/incident-type-icon";
import { getParentIncidentCode, resolveIncidentTypeColor } from "@/lib/incident-type-colors";

import type { MapboxMap } from "./mapbox";

export const DEFAULT_BADGE_ICON_ID = "incident-badge:default:light";
const BADGE_ICON_PREFIX = "incident-badge:";

type Rgb = { r: number; g: number; b: number };

let colorProbeCtx: CanvasRenderingContext2D | null = null;

/** Normalizes any CSS color (including `oklch(...)` from `styles.css`) to `{ r, g, b }` for Canvas & Mapbox GL. */
function cssColorToRgb(cssColor: string): Rgb {
  if (typeof document === "undefined") return { r: 217, g: 119, b: 6 };
  if (!colorProbeCtx) {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    colorProbeCtx = c.getContext("2d", { willReadFrequently: true });
  }
  if (!colorProbeCtx) return { r: 217, g: 119, b: 6 };
  colorProbeCtx.clearRect(0, 0, 1, 1);
  colorProbeCtx.fillStyle = "#d97706";
  colorProbeCtx.fillStyle = cssColor;
  colorProbeCtx.fillRect(0, 0, 1, 1);
  const [r, g, b] = colorProbeCtx.getImageData(0, 0, 1, 1).data;
  return { r: r ?? 217, g: g ?? 119, b: b ?? 6 };
}

function mixRgb(base: Rgb, target: Rgb, amount: number): string {
  const r = Math.round(base.r + (target.r - base.r) * amount);
  const g = Math.round(base.g + (target.g - base.g) * amount);
  const b = Math.round(base.b + (target.b - base.b) * amount);
  return `rgb(${r}, ${g}, ${b})`;
}

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 12, g: 12, b: 15 };

/**
 * Resolves a Mapbox-safe `rgb(...)` label color for an unselected incident marker:
 * slightly brightened on dark/satellite maps so colored labels pop clearly,
 * slightly deepened on light maps for crisp legibility over bright streets.
 */
export function resolveMapLabelColor(code: string | null | undefined, isDarkMap: boolean): string {
  const cssColor = resolveIncidentTypeColor(code);
  const rgb = cssColorToRgb(cssColor);
  return isDarkMap ? mixRgb(rgb, WHITE, 0.28) : mixRgb(rgb, BLACK, 0.16);
}

export function getBadgeIconId(code: string | null | undefined, isDarkMap = false): string {
  const glyph = getIncidentGlyphKey(code);
  const parent = getParentIncidentCode(code) ?? "other";
  const theme = isDarkMap ? "dark" : "light";
  return `${BADGE_ICON_PREFIX}${parent}:${glyph}:${theme}`;
}

function parseIconId(iconId: string): {
  parent: string;
  glyph: ReturnType<typeof getIncidentGlyphKey>;
  isDark: boolean;
} {
  if (!iconId.startsWith(BADGE_ICON_PREFIX)) {
    return { parent: "other", glyph: "warning", isDark: false };
  }
  const rest = iconId.slice(BADGE_ICON_PREFIX.length);
  const [parent = "other", glyph = "warning", theme = "light"] = rest.split(":");
  const validGlyph = glyph in INCIDENT_GLYPHS ? glyph : "warning";
  return {
    parent,
    glyph: validGlyph as ReturnType<typeof getIncidentGlyphKey>,
    isDark: theme === "dark"
  };
}

function drawBadgeImageData(
  parentCode: string,
  glyphKey: ReturnType<typeof getIncidentGlyphKey>,
  isDark: boolean
): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const r = 24;

  const baseCss = resolveIncidentTypeColor(parentCode === "other" ? null : parentCode);
  const baseRgb = cssColorToRgb(baseCss);
  // On dark/satellite maps, lift luminance slightly for luminous discs
  const discBase = isDark
    ? {
        r: Math.round(baseRgb.r + (255 - baseRgb.r) * 0.18),
        g: Math.round(baseRgb.g + (255 - baseRgb.g) * 0.18),
        b: Math.round(baseRgb.b + (255 - baseRgb.b) * 0.18)
      }
    : baseRgb;

  // Soft outer drop shadow + full-bleed top-lit colored disc
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;

  const grad = ctx.createRadialGradient(cx, cy - r * 0.72, r * 0.1, cx, cy, r * 1.15);
  grad.addColorStop(0, mixRgb(discBase, WHITE, 0.44));
  grad.addColorStop(0.58, mixRgb(discBase, WHITE, 0));
  grad.addColorStop(1, mixRgb(discBase, BLACK, 0.2));

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Crisp outer ring (dark charcoal on dark maps, white on light maps)
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = isDark ? "rgba(24, 24, 27, 0.9)" : "rgba(255, 255, 255, 0.96)";
  ctx.stroke();

  // Draw crisp SVG silhouette synchronously via Path2D (supports non-square viewBoxes & fillRule)
  const glyph = INCIDENT_GLYPHS[glyphKey];
  const glyphSize = 26 * (glyph.scale ?? 1);
  const scale = glyphSize / Math.max(glyph.width, glyph.height);
  const glyphColor = isDark ? mixRgb(baseRgb, BLACK, 0.78) : "#ffffff";
  const path = new Path2D(glyph.d);
  ctx.save();
  ctx.translate(cx - (glyph.width * scale) / 2, cy - (glyph.height * scale) / 2);
  ctx.scale(scale, scale);
  if (glyph.strokeWidth) {
    ctx.strokeStyle = glyphColor;
    ctx.lineWidth = glyph.strokeWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fillStyle = glyphColor;
    ctx.fill(path, glyph.fillRule ?? "nonzero");
  }
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

export function registerBadgeIcon(map: MapboxMap, iconId: string) {
  if (map.hasImage(iconId)) return;

  const { parent, glyph, isDark } = parseIconId(iconId);
  const imageData = drawBadgeImageData(parent, glyph, isDark);
  if (!imageData) return;

  try {
    map.addImage(iconId, imageData, { pixelRatio: 2 });
  } catch {
    // Ignore duplicate race
  }
}
