/**
 * Centralized semantic color tokens and short labels for Bomberos SIGAE
 * level-1 incident types. The actual light/dark oklch values live in `src/styles.css`
 * (`--incident-type-*`) so charts, map layers, badges, and UI elements share one source of truth.
 */

export const INCIDENT_PARENT_TYPE_CODES = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "98"
] as const;

export type IncidentParentTypeCode = (typeof INCIDENT_PARENT_TYPE_CODES)[number];

const KNOWN_PARENT_CODES = new Set<string>(INCIDENT_PARENT_TYPE_CODES);

export const INCIDENT_TYPE_SHORT_LABELS: Record<IncidentParentTypeCode, string> = {
  "1": "Fuego",
  "2": "Agua",
  "3": "Aire",
  "4": "Tierra",
  "5": "Fisicoquímicas",
  "6": "Rescates",
  "7": "Transporte",
  "8": "Pre-hospitalaria",
  "9": "Otros",
  "10": "Especiales",
  "11": "Declinados",
  "98": "Boleta fantasma"
};

/** Extracts the level-1 parent code from any SIGAE incident code (e.g. `"6.1.1"` -> `"6"`). */
export function getParentIncidentCode(
  code: string | null | undefined
): IncidentParentTypeCode | null {
  if (!code) return null;
  const root = code.trim().split(".")[0] ?? "";
  return KNOWN_PARENT_CODES.has(root) ? (root as IncidentParentTypeCode) : null;
}

/** Returns the CSS custom property name (e.g. `--incident-type-6`) for an incident code. */
export function getIncidentTypeColorToken(code: string | null | undefined): string {
  const parent = getParentIncidentCode(code);
  return parent ? `--incident-type-${parent}` : "--incident-type-other";
}

/** Returns `var(--incident-type-*)` for use in CSS, SVG, or ECharts `ChartConfig`. */
export function getIncidentTypeColorVar(code: string | null | undefined): string {
  return `var(${getIncidentTypeColorToken(code)})`;
}

/** Returns a concise Spanish label for charts/badges, falling back to `fallbackName`. */
export function getIncidentTypeShortLabel(
  code: string | null | undefined,
  fallbackName = "Otros"
): string {
  const parent = getParentIncidentCode(code);
  return parent ? INCIDENT_TYPE_SHORT_LABELS[parent] : fallbackName;
}

/**
 * Resolves the active light/dark computed CSS color string on the client
 * (useful for Mapbox GL paint properties or raw `<canvas>` drawing).
 */
export function resolveIncidentTypeColor(
  code: string | null | undefined,
  element?: Element | null
): string {
  const token = getIncidentTypeColorToken(code);
  if (typeof window === "undefined") return `var(${token})`;
  const target = element ?? document.documentElement;
  return getComputedStyle(target).getPropertyValue(token).trim() || `var(${token})`;
}
