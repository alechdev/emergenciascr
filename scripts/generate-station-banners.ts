#!/usr/bin/env bun
/**
 * Generate pre-rendered 2D terrain-relief coverage banners for all operative fire stations.
 *
 * Outputs two light-mode WebP variants per station in apps/web/public/assets/stations/:
 *   - {stationKey}.webp        (2208x552, 4:1 desktop header)
 *   - {stationKey}-mobile.webp (960x480,  2:1 mobile header & cards)
 *
 * Usage:
 *   bun scripts/generate-station-banners.ts [--only 2-0,1-1] [--force] [--workers 4] [--geojson path]
 */

import { spawn } from "bun";
import fs from "node:fs";
import path from "node:path";

import { formatStationName } from "../packages/lib/src/spelling/incident-text";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const STATIONS_JSON = path.join(
  REPO_ROOT,
  "packages",
  "db",
  "scripts",
  "dev",
  "data",
  "stations.json"
);
const WEB_ENV = path.join(REPO_ROOT, "apps", "web", ".env");
const OUT_DIR = path.join(REPO_ROOT, "apps", "web", "public", "assets", "stations");
const CACHE_DIR = "/tmp/emergenciascr-station-banner-cache";

const IDEB_GEOJSON_URL =
  "https://sidebm1.bomberos.go.cr/server/rest/services/Coberturas_Actualizadas3/" +
  "MapServer/0/query?where=1%3D1&outFields=OBJECTID,CODIGO,ESTACION,AREAKM2,BATALLON" +
  "&outSR=4326&f=geojson";

type Variant = "desktop" | "mobile";

const VARIANT_CONFIG: Record<
  Variant,
  {
    width: number;
    height: number;
    dpr: number;
    padding: { top: number; bottom: number; left: number; right: number };
    emblemSafeZone: { width: number; height: number };
  }
> = {
  desktop: {
    width: 1104,
    height: 276,
    dpr: 2,
    padding: { top: 24, bottom: 24, left: 145, right: 65 },
    emblemSafeZone: { width: 140, height: 96 }
  },
  mobile: {
    width: 480,
    height: 240,
    dpr: 2,
    padding: { top: 20, bottom: 24, left: 72, right: 24 },
    emblemSafeZone: { width: 105, height: 82 }
  }
};

function parseArgs() {
  const args = process.argv.slice(2);
  let only: Set<string> | null = null;
  let force = false;
  let workers = 4;
  let geojsonPath: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--only" && args[i + 1]) {
      only = new Set(
        args[++i]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (arg === "--force") {
      force = true;
    } else if (arg === "--workers" && args[i + 1]) {
      workers = Math.max(1, Math.min(8, Number.parseInt(args[++i], 10) || 4));
    } else if (arg === "--geojson" && args[i + 1]) {
      geojsonPath = args[++i];
    }
  }
  return { only, force, workers, geojsonPath };
}

const MAPBOX_TOKEN_ENV_KEYS = [
  "VITE_MAPBOX_TOKEN",
  "MAPBOX_ACCESS_TOKEN",
  "MAPBOX_API_KEY"
] as const;

// `.agents/setup` writes this placeholder; treating it as a token only makes every
// render time out on Mapbox's side.
const MAPBOX_TOKEN_PLACEHOLDER = "local-development";

function normalizeMapboxToken(value: string | undefined): string | null {
  const token = value?.trim();
  if (!token || token === MAPBOX_TOKEN_PLACEHOLDER) return null;
  return token;
}

function readMapboxTokenFromEnvFile(text: string, key: string): string | null {
  const match = text.match(new RegExp(`^\\s*${key}\\s*=\\s*['"]?([^'"\\s]+)`, "m"));
  return normalizeMapboxToken(match?.[1]);
}

function getMapboxToken(): string {
  for (const key of MAPBOX_TOKEN_ENV_KEYS) {
    const token = normalizeMapboxToken(process.env[key]);
    if (token) return token;
  }
  if (fs.existsSync(WEB_ENV)) {
    const text = fs.readFileSync(WEB_ENV, "utf8");
    for (const key of MAPBOX_TOKEN_ENV_KEYS) {
      const token = readMapboxTokenFromEnvFile(text, key);
      if (token) return token;
    }
  }
  throw new Error(
    "Missing VITE_MAPBOX_TOKEN (or MAPBOX_ACCESS_TOKEN/MAPBOX_API_KEY) in the environment or apps/web/.env"
  );
}

async function loadGeojson(overridePath: string | null): Promise<Buffer> {
  if (overridePath && fs.existsSync(overridePath)) {
    return fs.readFileSync(overridePath);
  }
  const cached = path.join(CACHE_DIR, "coberturas.geojson");
  if (fs.existsSync(cached)) {
    return fs.readFileSync(cached);
  }
  console.log("Downloading IDEB station coverage GeoJSON...");
  const resp = await fetch(IDEB_GEOJSON_URL, {
    headers: { "User-Agent": "emergenciascr-banners/1.0" }
  });
  if (!resp.ok) {
    throw new Error(`Failed downloading IDEB GeoJSON: ${resp.status}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cached, buf);
  return buf;
}

const RENDER_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<link href="https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.css" rel="stylesheet" />
<script src="https://api.mapbox.com/mapbox-gl-js/v3.18.1/mapbox-gl.js"></script>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; }
  #map { position: absolute; inset: 0; }
  #comp { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; }
  #overlay { position: absolute; inset: 0; pointer-events: none; z-index: 10; }
  /* Keep Mapbox's logo and attribution visible above the composited map. */
  .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { z-index: 20; }
</style>
</head>
<body>
<div id="map"></div>
<canvas id="comp"></canvas>
<svg id="overlay" xmlns="http://www.w3.org/2000/svg"></svg>
<script>
const params = new URLSearchParams(location.search);
const TARGET_CODE = params.get("code") || "2-0";
const VARIANT = params.get("variant") || "desktop";
const TOKEN = params.get("token");
const PAD_TOP = Number(params.get("pt") || 24);
const PAD_BOT = Number(params.get("pb") || 24);
const PAD_LEFT = Number(params.get("pl") || 145);
const PAD_RIGHT = Number(params.get("pr") || 65);
const SAFE_W = Number(params.get("sw") || 140);
const SAFE_H = Number(params.get("sh") || 96);

mapboxgl.accessToken = TOKEN;

const W = window.innerWidth;
const H = window.innerHeight;
const DPR = window.devicePixelRatio || 2;
const svg = document.getElementById("overlay");
svg.setAttribute("viewBox", "0 0 " + W + " " + H);
svg.setAttribute("width", W);
svg.setAttribute("height", H);

function getRings(geom) {
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}

function getBbox(geom) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of getRings(geom)) {
    for (const ring of poly) {
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return [[minX, minY], [maxX, maxY]];
}

function pointInRing(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeom(lng, lat, geom) {
  for (const poly of getRings(geom)) {
    if (pointInRing(lng, lat, poly[0])) {
      let inHole = false;
      for (let h = 1; h < poly.length; h++) {
        if (pointInRing(lng, lat, poly[h])) { inHole = true; break; }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

const measureCanvas = document.createElement("canvas");
const mctx = measureCanvas.getContext("2d");
function textWidth(str, font) {
  mctx.font = font;
  return mctx.measureText(str).width;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function scaleTextSizeExpr(expr, factor) {
  if (typeof expr === "number") return expr * factor;
  if (Array.isArray(expr)) return ["*", expr, factor];
  if (expr && typeof expr === "object" && Array.isArray(expr.stops)) {
    return {
      ...expr,
      stops: expr.stops.map(([z, val]) => [z, typeof val === "number" ? val * factor : val])
    };
  }
  return expr;
}

function measureMarker(code, label) {
  const compact = VARIANT === "mobile";
  const padX = compact ? 5 : 6;
  const keySize = compact ? 8 : 8.5;
  const nameSize = compact ? 8.8 : 9.5;
  const keyFont = "700 " + keySize + "px ui-monospace, SFMono-Regular, Menlo, monospace";
  const nameFont = "600 " + nameSize + "px -apple-system, BlinkMacSystemFont, Inter, sans-serif";
  const keyW = Math.ceil(textWidth(code, keyFont)) + (compact ? 7 : 8);
  const nameW = Math.ceil(textWidth(label, nameFont));
  const bw = keyW + nameW + padX * 2 - 2;
  const bh = compact ? 17 : 19;
  return { bw, bh, keyW, padX, keySize, nameSize };
}

function computeCenteredBox(x, y, bw, bh) {
  const bx = Math.round(x - bw / 2);
  const by = Math.round(y - bh / 2);
  return { bx, by, box: { x0: bx - 3, y0: by - 3, x1: bx + bw + 3, y1: by + bh + 3 } };
}

function drawFloatingNeighborBadge({ x, y, code, label }) {
  const { bw, bh, keyW, padX, keySize, nameSize } = measureMarker(code, label);
  const { bx, by, box } = computeCenteredBox(x, y, bw, bh);
  const r = 4;

  const accent = "#3f3f46";
  const keyTextCol = "#ffffff";
  const bodyBg = "rgba(255, 255, 255, 0.92)";
  const textCol = "#27272a";
  const borderCol = "rgba(217, 119, 6, 0.55)";

  const g = svgEl("g");
  g.setAttribute("filter", "url(#f1-shadow-neighbor)");

  const x0 = bx, y0 = by, x1 = bx + bw, y1 = by + bh;
  const d = [
    "M", x0 + r, y0,
    "L", x1 - r, y0, "Q", x1, y0, x1, y0 + r,
    "L", x1, y1 - r, "Q", x1, y1, x1 - r, y1,
    "L", x0 + r, y1, "Q", x0, y1, x0, y1 - r,
    "L", x0, y0 + r, "Q", x0, y0, x0 + r, y0,
    "Z"
  ].join(" ");

  const clipId = "clip-" + code.replace(/[^a-zA-Z0-9]/g, "_") + "-" + Math.round(x) + "-" + Math.round(y);
  const clipPath = svgEl("clipPath", { id: clipId });
  clipPath.appendChild(svgEl("path", { d }));
  g.appendChild(clipPath);

  g.appendChild(svgEl("path", { d, fill: bodyBg }));

  const slant = 3;
  const kx1 = x0 + keyW;
  g.appendChild(svgEl("path", {
    d: [
      "M", x0 - 2, y0 - 2,
      "L", kx1 + slant, y0 - 2,
      "L", kx1 - slant, y1 + 2,
      "L", x0 - 2, y1 + 2,
      "Z"
    ].join(" "),
    fill: accent,
    "clip-path": "url(#" + clipId + ")"
  }));

  g.appendChild(svgEl("path", { d, fill: "none", stroke: borderCol, "stroke-width": 1.15 }));

  const keyText = svgEl("text", {
    x: x0 + keyW / 2 - 0.5,
    y: y0 + bh / 2 + (keySize * 0.35),
    "text-anchor": "middle",
    fill: keyTextCol,
    "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
    "font-size": keySize,
    "font-weight": 700,
    "letter-spacing": "-0.02em"
  });
  keyText.textContent = code;
  g.appendChild(keyText);

  const nameText = svgEl("text", {
    x: kx1 + padX - 1,
    y: y0 + bh / 2 + (nameSize * 0.33),
    fill: textCol,
    "font-family": "-apple-system, BlinkMacSystemFont, Inter, sans-serif",
    "font-size": nameSize,
    "font-weight": 600,
    "letter-spacing": "-0.01em"
  });
  nameText.textContent = label;
  g.appendChild(nameText);

  svg.appendChild(g);
  return box;
}

function boxesOverlap(a, b) {
  return !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);
}

(async () => {
  const [geo, stations] = await Promise.all([
    fetch("/coberturas.geojson").then(r => r.json()),
    fetch("/stations.json").then(r => r.json())
  ]);

  const dbByKey = new Map();
  for (const s of stations) {
    if (s.isOperative) dbByKey.set((s.stationKey || "").trim(), s);
  }

  const targetFeat = geo.features.find(f => (f.properties.CODIGO || "").trim() === TARGET_CODE);
  const neighborFeats = geo.features.filter(f => (f.properties.CODIGO || "").trim() !== TARGET_CODE);

  const bbox = getBbox(targetFeat.geometry);
  const centerLng = (bbox[0][0] + bbox[1][0]) / 2;
  const centerLat = (bbox[0][1] + bbox[1][1]) / 2;

  const map = new mapboxgl.Map({
    container: "map",
    style: "mapbox://styles/mapbox/outdoors-v12",
    center: [centerLng, centerLat],
    zoom: 11,
    pitch: 0,
    bearing: 0,
    interactive: false,
    fadeDuration: 0,
    attributionControl: false,
    preserveDrawingBuffer: true
  });

  // Rendered banners ship Mapbox Streets/terrain imagery, so the credit has to be
  // burned into the image rather than hidden.
  map.addControl(new mapboxgl.AttributionControl({ compact: false }), "bottom-right");

  map.on("style.load", () => {
    const styleLayers = map.getStyle().layers || [];
    for (const layer of styleLayers) {
      const id = layer.id;
      if (layer.type !== "symbol") continue;

      if (/road|street|highway|shield|exit|motorway|path|pedestrian|transit|airport-label|ferry|housenum|contour-label/.test(id)) {
        map.setLayoutProperty(id, "visibility", "none");
        continue;
      }

      if (id === "poi-label") {
        map.setFilter(id, [
          "all",
          ["<=", ["coalesce", ["get", "filterrank"], 5], 1],
          ["in", ["get", "class"], ["literal", ["park_like", "airport", "landmark", "medical"]]]
        ]);
      }

      if (/settlement|place|natural-point|water-point|poi-label/.test(id)) {
        const curSize = map.getLayoutProperty(id, "text-size");
        if (curSize !== undefined) {
          map.setLayoutProperty(id, "text-size", scaleTextSizeExpr(curSize, VARIANT === "mobile" ? 1.2 : 1.32));
        }
        map.setPaintProperty(id, "text-opacity", 0.92);
      }
    }

    map.addSource("mapbox-dem", {
      type: "raster-dem",
      url: "mapbox://mapbox.mapbox-terrain-dem-v1",
      tileSize: 512,
      maxzoom: 14
    });

    const firstSymbolId = styleLayers.find(l => l.type === "symbol")?.id;
    map.addLayer({
      id: "terrain-hillshade",
      type: "hillshade",
      source: "mapbox-dem",
      paint: {
        "hillshade-exaggeration": 0.56,
        "hillshade-shadow-color": "#403930",
        "hillshade-highlight-color": "#ffffff",
        "hillshade-accent-color": "#78716c",
        "hillshade-illumination-direction": 315
      }
    }, firstSymbolId);

    map.fitBounds(bbox, {
      padding: { top: PAD_TOP, bottom: PAD_BOT, left: PAD_LEFT, right: PAD_RIGHT },
      maxZoom: 13.5,
      animate: false
    });
  });

  map.on("idle", () => {
    if (document.title === "READY") return;

    const mapCanvas = map.getCanvas();
    const comp = document.getElementById("comp");
    comp.width = W * DPR;
    comp.height = H * DPR;
    const ctx = comp.getContext("2d");

    // 1. Monochrome terrain-relief surroundings
    ctx.save();
    ctx.filter = "grayscale(100%) brightness(1.06) contrast(0.94)";
    ctx.drawImage(mapCanvas, 0, 0, comp.width, comp.height);
    ctx.restore();

    ctx.fillStyle = "rgba(246, 244, 239, 0.28)";
    ctx.fillRect(0, 0, comp.width, comp.height);

    function buildPath(geom) {
      const p2d = new Path2D();
      for (const poly of getRings(geom)) {
        for (const ring of poly) {
          ring.forEach((pt, idx) => {
            const p = map.project(pt);
            if (idx === 0) p2d.moveTo(p.x * DPR, p.y * DPR);
            else p2d.lineTo(p.x * DPR, p.y * DPR);
          });
          p2d.closePath();
        }
      }
      return p2d;
    }

    const strokeW = VARIANT === "mobile" ? 2.2 : 2.6;
    const casingW = VARIANT === "mobile" ? 4.6 : 5.5;

    // 2. Equal-weight solid warm-amber borders for all visible neighbor stations
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash([]);
    const visibleNeighborPaths = [];
    for (const nf of neighborFeats) {
      const nb = getBbox(nf.geometry);
      const pMin = map.project([nb[0][0], nb[1][1]]);
      const pMax = map.project([nb[1][0], nb[0][1]]);
      if (pMax.x < -10 || pMin.x > W + 10 || pMax.y < -10 || pMin.y > H + 10) continue;
      visibleNeighborPaths.push(buildPath(nf.geometry));
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = casingW * DPR;
    for (const nPath of visibleNeighborPaths) ctx.stroke(nPath);

    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = strokeW * DPR;
    for (const nPath of visibleNeighborPaths) ctx.stroke(nPath);
    ctx.restore();

    // 3. Vivid full-color clipped target station with warm amber wash & matching border
    const targetPath = buildPath(targetFeat.geometry);

    ctx.save();
    ctx.shadowColor = "rgba(28, 25, 23, 0.22)";
    ctx.shadowBlur = 14 * DPR;
    ctx.shadowOffsetY = 3 * DPR;
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.fill(targetPath, "evenodd");
    ctx.restore();

    ctx.save();
    ctx.clip(targetPath, "evenodd");
    ctx.filter = "saturate(1.18) contrast(1.06)";
    ctx.drawImage(mapCanvas, 0, 0, comp.width, comp.height);
    ctx.filter = "none";
    ctx.fillStyle = "rgba(217, 119, 6, 0.13)";
    ctx.fillRect(0, 0, comp.width, comp.height);
    ctx.restore();

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = casingW * DPR;
    ctx.stroke(targetPath);

    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = strokeW * DPR;
    ctx.stroke(targetPath);
    ctx.restore();

    // 4. Floating land-centered neighbor badges (NO marker on highlighted station)
    const defs = svgEl("defs");
    defs.innerHTML = \`
      <filter id="f1-shadow-neighbor" x="-25%" y="-25%" width="150%" height="160%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.22" />
      </filter>
    \`;
    svg.appendChild(defs);

    const placedBoxes = [
      { x0: 0, y0: H - SAFE_H, x1: SAFE_W, y1: H }
    ];

    const tMin = map.project([bbox[0][0], bbox[1][1]]);
    const tMax = map.project([bbox[1][0], bbox[0][1]]);

    const visibleCandidates = [];
    for (const nf of neighborFeats) {
      const code = (nf.properties.CODIGO || "").trim();
      const st = dbByKey.get(code);
      if (!st) continue;

      const nb = getBbox(nf.geometry);
      const pMin = map.project([nb[0][0], nb[1][1]]);
      const pMax = map.project([nb[1][0], nb[0][1]]);
      if (pMax.x < 10 || pMin.x > W - 10 || pMax.y < 10 || pMin.y > H - 10) continue;

      const gx0 = Math.max(14, pMin.x);
      const gx1 = Math.min(W - 14, pMax.x);
      const gy0 = Math.max(14, pMin.y);
      const gy1 = Math.min(H - 14, pMax.y);
      if (gx1 - gx0 < 24 || gy1 - gy0 < 20) continue;

      const insidePts = [];
      const steps = 11;
      for (let iy = 0; iy < steps; iy++) {
        for (let ix = 0; ix < steps; ix++) {
          const sx = gx0 + ((ix + 0.5) / steps) * (gx1 - gx0);
          const sy = gy0 + ((iy + 0.5) / steps) * (gy1 - gy0);
          const ll = map.unproject([sx, sy]);
          if (pointInGeom(ll.lng, ll.lat, nf.geometry)) {
            insidePts.push({ x: sx, y: sy });
          }
        }
      }
      if (insidePts.length < 4) continue;

      let avgX = 0, avgY = 0;
      for (const p of insidePts) { avgX += p.x; avgY += p.y; }
      avgX /= insidePts.length;
      avgY /= insidePts.length;
      insidePts.sort((a, b) => Math.hypot(a.x - avgX, a.y - avgY) - Math.hypot(b.x - avgX, b.y - avgY));

      const visibleArea = (insidePts.length / (steps * steps)) * (gx1 - gx0) * (gy1 - gy0);
      visibleCandidates.push({
        code,
        label: st.displayName,
        landPts: insidePts,
        score: visibleArea
      });
    }

    visibleCandidates.sort((a, b) => b.score - a.score);

    function boxHitsTarget(box) {
      const pts = [
        [box.x0 + 4, box.y0 + 4],
        [box.x1 - 4, box.y0 + 4],
        [box.x0 + 4, box.y1 - 4],
        [box.x1 - 4, box.y1 - 4],
        [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2]
      ];
      for (const [px, py] of pts) {
        if (px >= tMin.x && px <= tMax.x && py >= tMin.y && py <= tMax.y) {
          const ll = map.unproject([px, py]);
          if (pointInGeom(ll.lng, ll.lat, targetFeat.geometry)) return true;
        }
      }
      return false;
    }

    for (const cand of visibleCandidates) {
      const { bw, bh } = measureMarker(cand.code, cand.label);
      for (const lpt of cand.landPts.slice(0, 14)) {
        const { box } = computeCenteredBox(lpt.x, lpt.y, bw, bh);
        if (box.x0 < 6 || box.x1 > W - 6 || box.y0 < 6 || box.y1 > H - 6) continue;
        if (placedBoxes.some(b => boxesOverlap(b, box))) continue;
        if (boxHitsTarget(box)) continue;
        const actualBox = drawFloatingNeighborBadge({
          x: lpt.x,
          y: lpt.y,
          code: cand.code,
          label: cand.label
        });
        placedBoxes.push(actualBox);
        break;
      }
    }

    document.title = "READY";
  });
})();
</script>
</body>
</html>`;

interface Job {
  code: string;
  variant: Variant;
  outPath: string;
}

class CdpTab {
  private ws: WebSocket;
  private msgId = 1;
  private pending = new Map<number, (res: any) => void>();

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (ev) => {
      const data = JSON.parse(String(ev.data));
      if (data.id && this.pending.has(data.id)) {
        const fn = this.pending.get(data.id)!;
        this.pending.delete(data.id);
        fn(data);
      }
    });
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = this.msgId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function launchWorkerChrome(debugPort: number) {
  const chrome = spawn({
    cmd: [
      "chromium",
      "--headless=new",
      "--no-sandbox",
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      `--remote-debugging-port=${debugPort}`,
      "--window-size=1104,276",
      "about:blank"
    ],
    stdout: "ignore",
    stderr: "ignore"
  });

  for (let i = 0; i < 50; i++) {
    try {
      const list = (await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) =>
        r.json()
      )) as Array<{ type: string; webSocketDebuggerUrl?: string }>;
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page?.webSocketDebuggerUrl) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener("open", resolve);
          ws.addEventListener("error", reject);
        });
        const tab = new CdpTab(ws);
        await tab.send("Page.enable");
        return { chrome, tab };
      }
    } catch {}
    await Bun.sleep(150);
  }
  chrome.kill();
  throw new Error(`Chromium worker on port ${debugPort} failed to start`);
}

async function main() {
  const { only, force, workers, geojsonPath } = parseArgs();
  const token = getMapboxToken();
  const geoBytes = await loadGeojson(geojsonPath);
  const geo = JSON.parse(geoBytes.toString("utf8"));

  const rawStations = JSON.parse(fs.readFileSync(STATIONS_JSON, "utf8")) as Array<{
    stationKey: string;
    name: string;
    isOperative?: boolean;
  }>;
  const formattedStations = rawStations.map((s) => ({
    ...s,
    displayName: formatStationName(s.name)
  }));
  const stationsBytes = Buffer.from(JSON.stringify(formattedStations));

  const featKeys = new Set<string>(
    geo.features.map((f: any) => String(f.properties.CODIGO || "").trim())
  );
  const operativeKeys = rawStations
    .filter((s) => s.isOperative)
    .map((s) => s.stationKey.trim())
    .sort();

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const jobs: Job[] = [];
  for (const code of operativeKeys) {
    if (only && !only.has(code)) continue;
    if (!featKeys.has(code)) {
      console.warn(`Skipping ${code}: no IDEB coverage polygon`);
      continue;
    }
    for (const variant of ["desktop", "mobile"] as const) {
      const filename = variant === "mobile" ? `${code}-mobile.webp` : `${code}.webp`;
      const outPath = path.join(OUT_DIR, filename);
      if (!force && fs.existsSync(outPath)) continue;
      jobs.push({ code, variant, outPath });
    }
  }

  if (jobs.length === 0) {
    console.log("All requested station banners already exist (use --force to regenerate).");
    return;
  }

  console.log(`Generating ${jobs.length} banner(s) using ${workers} Chromium tab(s) -> ${OUT_DIR}`);

  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return new Response(RENDER_HTML, {
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
      if (url.pathname === "/coberturas.geojson") {
        return new Response(geoBytes, { headers: { "Content-Type": "application/json" } });
      }
      if (url.pathname === "/stations.json") {
        return new Response(stationsBytes, { headers: { "Content-Type": "application/json" } });
      }
      return new Response("Not found", { status: 404 });
    }
  });

  const baseDebugPort = 19500 + Math.floor(Math.random() * 500);

  let nextIdx = 0;
  let completed = 0;
  const errors: string[] = [];

  async function workerLoop(workerId: number) {
    const { chrome, tab } = await launchWorkerChrome(baseDebugPort + workerId);
    let lastVariant: Variant | null = null;

    try {
      while (true) {
        const idx = nextIdx++;
        if (idx >= jobs.length) break;
        const job = jobs[idx];
        const cfg = VARIANT_CONFIG[job.variant];

        try {
          if (lastVariant !== job.variant) {
            await tab.send("Emulation.setDeviceMetricsOverride", {
              width: cfg.width,
              height: cfg.height,
              deviceScaleFactor: cfg.dpr,
              mobile: job.variant === "mobile"
            });
            lastVariant = job.variant;
          }

          const qs = new URLSearchParams({
            code: job.code,
            variant: job.variant,
            token,
            pt: String(cfg.padding.top),
            pb: String(cfg.padding.bottom),
            pl: String(cfg.padding.left),
            pr: String(cfg.padding.right),
            sw: String(cfg.emblemSafeZone.width),
            sh: String(cfg.emblemSafeZone.height)
          });

          await tab.send("Page.navigate", {
            url: `http://127.0.0.1:${server.port}/index.html?${qs}`
          });

          let ready = false;
          for (let wait = 0; wait < 120; wait++) {
            const res = await tab.send("Runtime.evaluate", { expression: "document.title" });
            if (res?.result?.result?.value === "READY") {
              await Bun.sleep(250);
              ready = true;
              break;
            }
            await Bun.sleep(200);
          }
          if (!ready) {
            throw new Error("Timed out waiting for Mapbox idle");
          }

          const shot = await tab.send("Page.captureScreenshot", {
            format: "webp",
            quality: 84
          });
          const buf = Buffer.from(shot.result.data, "base64");
          fs.writeFileSync(job.outPath, buf);

          completed++;
          if (completed % 10 === 0 || completed === jobs.length) {
            console.log(
              `  [${completed}/${jobs.length}] ${job.code} [${job.variant}] (${Math.round(buf.length / 1024)} KB)`
            );
          }
        } catch (err) {
          errors.push(`${job.code} [${job.variant}]: ${String(err)}`);
          console.error(`  ERROR ${job.code} [${job.variant}]:`, err);
        }
      }
    } finally {
      tab.close();
      chrome.kill();
    }
  }

  try {
    const workerCount = Math.min(workers, jobs.length);
    await Promise.all(Array.from({ length: workerCount }, (_, idx) => workerLoop(idx)));
  } finally {
    server.stop();
  }

  if (errors.length > 0) {
    throw new Error(`Finished with ${errors.length} error(s):\n${errors.join("\n")}`);
  }

  const allFiles = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith(".webp"));
  const totalMb =
    allFiles.reduce((acc, f) => acc + fs.statSync(path.join(OUT_DIR, f)).size, 0) / (1024 * 1024);
  console.log(
    `Done! ${allFiles.length} WebP banners in ${OUT_DIR} (${totalMb.toFixed(1)} MB total)`
  );
}

await main();
