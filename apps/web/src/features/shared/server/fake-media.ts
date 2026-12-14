const FAKE_TYPE_CODE_RE = /^\d+(?:\.\d+)*$/;

const TYPE_ICON_SIZE = 256;
const MAP_IMAGE_WIDTH = 1280;
const MAP_IMAGE_HEIGHT = 720;

type TypeColorPair = {
  base: string;
  dark: string;
};

// Root incident type codes from the production type catalogue: 1-11, plus 98 (Boleta fantasma).
const TYPE_COLORS: Record<string, TypeColorPair> = {
  "1": { base: "#dc2626", dark: "#7f1d1d" },
  "2": { base: "#2563eb", dark: "#1e3a8a" },
  "3": { base: "#0891b2", dark: "#164e63" },
  "4": { base: "#a16207", dark: "#713f12" },
  "5": { base: "#9333ea", dark: "#581c87" },
  "6": { base: "#16a34a", dark: "#14532d" },
  "7": { base: "#4338ca", dark: "#312e81" },
  "8": { base: "#db2777", dark: "#831843" },
  "9": { base: "#475569", dark: "#1e293b" },
  "10": { base: "#0f766e", dark: "#134e4a" },
  "11": { base: "#c2410c", dark: "#7c2d12" },
  "98": { base: "#71717a", dark: "#27272a" }
};

const DEFAULT_TYPE_COLOR: TypeColorPair = {
  base: "#52525b",
  dark: "#27272a"
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Development mode uses on-demand placeholder media when NODE_ENV isn't "production".
 * Set FAKE_MEDIA=1 to force placeholders (even in production) or FAKE_MEDIA=0 to disable them.
 */
export function isFakeMediaEnabled(): boolean {
  const value = process.env.FAKE_MEDIA?.trim().toLowerCase();
  if (value === "1" || value === "true") return true;
  if (value === "0" || value === "false") return false;

  // Read through an alias so Vite doesn't inline `process.env.NODE_ENV` at build time;
  // local `vite build` + `bun run start` sessions should still default to fake media.
  const env = process.env;
  return env.NODE_ENV !== "production";
}

export function isValidFakeTypeCode(code: string): boolean {
  return FAKE_TYPE_CODE_RE.test(code);
}

export function getFakeTypeColor(code: string): TypeColorPair {
  const rootCode = code.split(".")[0] ?? "";
  return TYPE_COLORS[rootCode] ?? DEFAULT_TYPE_COLOR;
}

function wrapTypeCode(code: string): string[] {
  const segments = code.split(".");
  if (segments.length <= 3) {
    return [code];
  }

  const splitIndex = Math.ceil(segments.length / 2);
  return [segments.slice(0, splitIndex).join("."), segments.slice(splitIndex).join(".")];
}

export function buildFakeTypeImageSvg(code: string): string {
  const { base, dark } = getFakeTypeColor(code);
  const lines = wrapTypeCode(code);
  const longestLine = Math.max(...lines.map((line) => line.length));
  const fontSize = Math.max(30, Math.min(84, Math.round(196 / (longestLine * 0.62))));
  const lineHeight = fontSize * 1.08;
  const firstLineCenterY =
    lines.length === 1
      ? TYPE_ICON_SIZE / 2
      : TYPE_ICON_SIZE / 2 - ((lines.length - 1) * lineHeight) / 2;

  const textLines = lines
    .map((line, index) => {
      const y = Math.round(firstLineCenterY + index * lineHeight + fontSize * 0.35);
      return `<text x="${TYPE_ICON_SIZE / 2}" y="${y}" text-anchor="middle" font-family="Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="-0.01em" fill="#ffffff">${escapeXml(line)}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${TYPE_ICON_SIZE}" height="${TYPE_ICON_SIZE}" viewBox="0 0 ${TYPE_ICON_SIZE} ${TYPE_ICON_SIZE}" role="img" aria-label="${escapeXml(code)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f8fafc"/>
      <stop offset="0.45" stop-color="${base}"/>
      <stop offset="1" stop-color="${dark}"/>
    </linearGradient>
  </defs>
  <circle cx="${TYPE_ICON_SIZE / 2}" cy="${TYPE_ICON_SIZE / 2}" r="124" fill="url(#bg)" stroke="${dark}" stroke-width="4"/>
  ${textLines}
</svg>`;
}

export function formatFakeMapCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function buildFakeIncidentMapSvg(latitude: number, longitude: number): string {
  const coordinates = escapeXml(formatFakeMapCoordinates(latitude, longitude));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_IMAGE_WIDTH}" height="${MAP_IMAGE_HEIGHT}" viewBox="0 0 ${MAP_IMAGE_WIDTH} ${MAP_IMAGE_HEIGHT}" role="img" aria-label="Mapa de ejemplo ${coordinates}">
  <rect width="${MAP_IMAGE_WIDTH}" height="${MAP_IMAGE_HEIGHT}" fill="#18181b"/>
  <text x="${MAP_IMAGE_WIDTH / 2}" y="${MAP_IMAGE_HEIGHT / 2 + 22}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="64" font-weight="600" fill="#ffffff">${coordinates}</text>
</svg>`;
}

export function buildFakeMediaResponse(svg: string): Response {
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
