const MAP_IMAGE_WIDTH = 1280;
const MAP_IMAGE_HEIGHT = 720;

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
