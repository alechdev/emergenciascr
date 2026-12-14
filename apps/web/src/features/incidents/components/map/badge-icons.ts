import type { MapboxMap } from "./mapbox";

export const DEFAULT_BADGE_ICON_ID = "incident-badge:default";
const BADGE_ICON_PREFIX = "incident-badge:";

export function getBadgeIconId(imageUrl: string | null | undefined): string {
  return imageUrl ? `${BADGE_ICON_PREFIX}${imageUrl}` : DEFAULT_BADGE_ICON_ID;
}

const loadedImageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadIconImage(url: string): Promise<HTMLImageElement | null> {
  const cached = loadedImageCache.get(url);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

  loadedImageCache.set(url, promise);
  return promise;
}

function drawBadgeImageData(img: HTMLImageElement | null): ImageData | null {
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

  // Soft outer drop shadow
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  // Glossy top-lit warm cream circle (gives high contrast to colorful incident icons on both light & dark maps)
  const grad = ctx.createRadialGradient(cx - 5, cy - 8, 3, cx, cy, r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.68, "#f7f2e8");
  grad.addColorStop(1, "#e6dccb");

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Crisp outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(24, 24, 27, 0.78)";
  ctx.stroke();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const iconBox = 30;
    const scale = Math.min(iconBox / img.naturalWidth, iconBox / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  } else {
    // Clean amber fallback dot
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fillStyle = "#d97706";
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

export function registerBadgeIcon(map: MapboxMap, iconId: string) {
  if (map.hasImage(iconId)) return;

  // Register a synchronous fallback immediately so Mapbox never emits missing-image warnings
  const fallback = drawBadgeImageData(null);
  if (fallback) {
    try {
      map.addImage(iconId, fallback, { pixelRatio: 2 });
    } catch {
      // Ignore duplicate race
    }
  }

  if (iconId === DEFAULT_BADGE_ICON_ID || !iconId.startsWith(BADGE_ICON_PREFIX)) {
    return;
  }

  const url = iconId.slice(BADGE_ICON_PREFIX.length);
  void loadIconImage(url).then((img) => {
    if (!img) return;
    const imageData = drawBadgeImageData(img);
    if (!imageData) return;
    try {
      if (map.hasImage(iconId)) {
        map.updateImage(iconId, imageData);
      } else {
        map.addImage(iconId, imageData, { pixelRatio: 2 });
      }
    } catch {
      // Ignore if map was removed or style changed
    }
  });
}
