import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { INCIDENT_GLYPHS, type IncidentGlyphKey } from "@/features/shared/ui/incident-type-icon";
import { getParentIncidentCode, type IncidentParentTypeCode } from "@/lib/incident-type-colors";

export const OG_SIZE = { width: 1200, height: 630 } as const;

export const OG_COLORS = {
  bg: "#121110",
  fg: "#f5f4ef",
  muted: "#9a978e",
  subtle: "#69665f",
  border: "rgba(245, 244, 239, 0.1)",
  primary: "#ef9c38",
  liveRed: "#ef4444"
} as const;

export const INCIDENT_TYPE_OG_HEX: Record<IncidentParentTypeCode, string> = {
  "1": "#e5534b",
  "2": "#4c8ef7",
  "3": "#47b8e0",
  "4": "#d98c3f",
  "5": "#a86cf5",
  "6": "#34b876",
  "7": "#6674f5",
  "8": "#ec5278",
  "9": "#a19c94",
  "10": "#2fb6a4",
  "11": "#8c96a8",
  "98": "#787a82"
};

export function getIncidentTypeOgHex(code: string | null | undefined): string {
  const parent = getParentIncidentCode(code);
  return parent ? INCIDENT_TYPE_OG_HEX[parent] : OG_COLORS.primary;
}

type FontOption = {
  name: string;
  data: ArrayBuffer;
  style: "normal";
  weight: 400 | 500 | 600;
};

type Ring = ReadonlyArray<readonly [number, number]>;
type ProvinceRaw = {
  name: string;
  rings: ReadonlyArray<Ring>;
};
type ProvincesGeoData = {
  bounds: {
    minLon: number;
    maxLon: number;
    minLat: number;
    maxLat: number;
  };
  provinces: ReadonlyArray<ProvinceRaw>;
};

export type ProjectedCostaRicaMap = {
  bounds: ProvincesGeoData["bounds"];
  provincePaths: readonly string[];
  project: (lon: number, lat: number) => { x: number; y: number };
};

type CachedOgAssets = {
  fonts: FontOption[];
  logoDataUrl: string;
  costaRicaMap: ProjectedCostaRicaMap;
};

let cachedAssetsPromise: Promise<CachedOgAssets> | null = null;

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer;
}

function buildProjectedCostaRicaMap(data: ProvincesGeoData): ProjectedCostaRicaMap {
  const { bounds, provinces } = data;
  const meanCos = Math.cos(((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180));
  const lonSpan = (bounds.maxLon - bounds.minLon) * meanCos;
  const latSpan = bounds.maxLat - bounds.minLat;

  // Map silhouette lives calmly on the right third of the 1200x630 canvas
  const mapX = 680;
  const mapY = 55;
  const mapW = 490;
  const mapH = 520;
  const scale = Math.min(mapW / lonSpan, mapH / latSpan);
  const drawW = lonSpan * scale;
  const drawH = latSpan * scale;
  const offsetX = mapX + (mapW - drawW) / 2;
  const offsetY = mapY + (mapH - drawH) / 2;

  const project = (lon: number, lat: number) => ({
    x: offsetX + (lon - bounds.minLon) * meanCos * scale,
    y: offsetY + (bounds.maxLat - lat) * scale
  });

  const provincePaths = provinces.map((province) =>
    province.rings
      .map((ring) => {
        const parts: string[] = [];
        for (let i = 0; i < ring.length; i += 1) {
          const coord = ring[i];
          if (!coord) continue;
          const { x, y } = project(coord[0], coord[1]);
          parts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        parts.push("Z");
        return parts.join(" ");
      })
      .join(" ")
  );

  return { bounds, provincePaths, project };
}

export function loadOgAssets(): Promise<CachedOgAssets> {
  if (!cachedAssetsPromise) {
    cachedAssetsPromise = (async () => {
      const fontsDir = join(process.cwd(), "public", "fonts");
      const assetsDir = join(process.cwd(), "public", "assets");
      const [franziska, allo, plexMono, faviconSvg, hiresProvincesRaw] = await Promise.all([
        readFile(join(fontsDir, "FranziskaWebPro.woff2")),
        readFile(join(fontsDir, "AlloVariableFriendly-latin.woff2")),
        readFile(join(fontsDir, "IBMPlexMono-Medium.woff2")),
        readFile(join(assetsDir, "home-og-favicon.svg")),
        readFile(join(assetsDir, "costa-rica-provinces-hires.json"), "utf8")
      ]);

      const alloBuf = toArrayBuffer(allo);
      const fonts: FontOption[] = [
        { name: "Franziska", data: toArrayBuffer(franziska), style: "normal", weight: 400 },
        { name: "Allo", data: alloBuf, style: "normal", weight: 400 },
        { name: "Allo", data: alloBuf, style: "normal", weight: 500 },
        { name: "Allo", data: alloBuf, style: "normal", weight: 600 },
        { name: "IBM Plex Mono", data: toArrayBuffer(plexMono), style: "normal", weight: 500 }
      ];

      const logoDataUrl = `data:image/svg+xml;base64,${faviconSvg.toString("base64")}`;
      const costaRicaMap = buildProjectedCostaRicaMap(
        JSON.parse(hiresProvincesRaw) as ProvincesGeoData
      );

      return { fonts, logoDataUrl, costaRicaMap };
    })();
  }

  return cachedAssetsPromise;
}

export function buildIncidentBadgeSvgDataUrl(
  glyphKey: IncidentGlyphKey,
  accentHex: string,
  size = 30
): string {
  const glyph = INCIDENT_GLYPHS[glyphKey];
  const glyphSize = size * 0.54 * (glyph.scale ?? 1);
  const scale = glyphSize / Math.max(glyph.width, glyph.height);
  const tx = (size - glyph.width * scale) / 2;
  const ty = (size - glyph.height * scale) / 2;
  const radius = size / 2 - 0.75;

  const glyphMarkup = glyph.strokeWidth
    ? `<path d="${glyph.d}" fill="none" stroke="#ffffff" stroke-width="${glyph.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${glyph.d}" fill="#ffffff"${glyph.fillRule ? ` fill-rule="${glyph.fillRule}"` : ""}/>`;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="${accentHex}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="url(#sheen)"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke="rgba(255,255,255,0.24)" stroke-width="1"/>
      <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(5)})">
        ${glyphMarkup}
      </g>
      <defs>
        <radialGradient id="sheen" cx="50%" cy="12%" r="88%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32"/>
          <stop offset="58%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.2"/>
        </radialGradient>
      </defs>
    </svg>
  `;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Full-bleed minimal obsidian backdrop with a whisper-quiet ambient glow and
 * a full-resolution Costa Rica contour anchored on the right.
 */
export function buildMinimalOgCanvasDataUrl(options: {
  costaRicaMap: ProjectedCostaRicaMap;
  accentHex: string;
  pin?: { latitude: number; longitude: number } | null;
}): string {
  const { costaRicaMap, accentHex, pin = null } = options;
  const { bounds, provincePaths, project } = costaRicaMap;

  const renderedProvinces = provincePaths
    .map(
      (d) =>
        `<path d="${d}" fill="${accentHex}" fill-opacity="0.045" stroke="${accentHex}" stroke-opacity="0.18" stroke-width="1" stroke-linejoin="round"/>`
    )
    .join("");

  let pinMarkup = "";
  if (
    pin &&
    pin.latitude >= bounds.minLat &&
    pin.latitude <= bounds.maxLat &&
    pin.longitude >= bounds.minLon &&
    pin.longitude <= bounds.maxLon
  ) {
    const { x, y } = project(pin.longitude, pin.latitude);
    pinMarkup = `
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="34" fill="${accentHex}" fill-opacity="0.10"/>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16" fill="${accentHex}" fill-opacity="0.20"/>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${accentHex}"/>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="#ffffff"/>
    `;
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
      <rect width="1200" height="630" fill="${OG_COLORS.bg}"/>
      <rect width="1200" height="630" fill="url(#ambient)"/>
      <g>${renderedProvinces}</g>
      <g>${pinMarkup}</g>
      <defs>
        <radialGradient id="ambient" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(940 280) rotate(135) scale(620 480)">
          <stop stop-color="${accentHex}" stop-opacity="0.14"/>
          <stop offset="0.55" stop-color="${accentHex}" stop-opacity="0.035"/>
          <stop offset="1" stop-color="${accentHex}" stop-opacity="0"/>
        </radialGradient>
      </defs>
    </svg>
  `;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
