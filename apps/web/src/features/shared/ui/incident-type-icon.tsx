import { getIncidentTypeColorVar, getParentIncidentCode } from "@/lib/incident-type-colors";
import { cn } from "@/lib/utils";

/**
 * Incident type silhouettes + full-bleed colored badges.
 *
 * Official Phosphor Icons (`fill` weight, 256×256) for the 17 standard categories,
 * plus Material Design Icons (`mdi:snake`, 24×24, Apache 2.0) and Lucide Lab
 * (`lucide-lab:bee`, 24×24, ISC) for Costa Rica's top wildlife dispatches. Stored as pure
 * SVG path data so the exact same icon renders in React (`<svg>`) and synchronously on
 * HTML5 `<canvas>` via `Path2D` for Mapbox GL sprites.
 */

export type IncidentGlyphKey =
  | "fire"
  | "house"
  | "trash"
  | "car"
  | "water"
  | "wind"
  | "tree"
  | "earth"
  | "bolt"
  | "hazmat"
  | "rescue"
  | "snake"
  | "bee"
  | "paw"
  | "medical"
  | "warning"
  | "special"
  | "declined"
  | "ghost";

export type IncidentGlyphDef = {
  viewBox: number;
  d: string;
  scale?: number;
  strokeWidth?: number;
};

export const INCIDENT_GLYPHS: Record<IncidentGlyphKey, IncidentGlyphDef> = {
  fire: {
    viewBox: 256,
    d: "M173.79,51.48a221.25,221.25,0,0,0-41.67-34.34,8,8,0,0,0-8.24,0A221.25,221.25,0,0,0,82.21,51.48C54.59,80.48,40,112.47,40,144a88,88,0,0,0,176,0C216,112.47,201.41,80.48,173.79,51.48ZM96,184c0-27.67,22.53-47.28,32-54.3,9.48,7,32,26.63,32,54.3a32,32,0,0,1-64,0Z"
  },
  house: {
    viewBox: 256,
    d: "M224,120v96a8,8,0,0,1-8,8H160a8,8,0,0,1-8-8V164a4,4,0,0,0-4-4H108a4,4,0,0,0-4,4v52a8,8,0,0,1-8,8H40a8,8,0,0,1-8-8V120a16,16,0,0,1,4.69-11.31l80-80a16,16,0,0,1,22.62,0l80,80A16,16,0,0,1,224,120Z"
  },
  trash: {
    viewBox: 256,
    d: "M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM112,168a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm0-120H96V40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8Z"
  },
  car: {
    viewBox: 256,
    d: "M240,104H229.2L201.42,41.5A16,16,0,0,0,186.8,32H69.2a16,16,0,0,0-14.62,9.5L26.8,104H16a8,8,0,0,0,0,16h8v80a16,16,0,0,0,16,16H64a16,16,0,0,0,16-16v-8h96v8a16,16,0,0,0,16,16h24a16,16,0,0,0,16-16V120h8a8,8,0,0,0,0-16ZM80,152H56a8,8,0,0,1,0-16H80a8,8,0,0,1,0,16Zm120,0H176a8,8,0,0,1,0-16h24a8,8,0,0,1,0,16ZM44.31,104,69.2,48H186.8l24.89,56Z"
  },
  water: {
    viewBox: 256,
    d: "M174,47.75a254.19,254.19,0,0,0-41.45-38.3,8,8,0,0,0-9.18,0A254.19,254.19,0,0,0,82,47.75C54.51,79.32,40,112.6,40,144a88,88,0,0,0,176,0C216,112.6,201.49,79.32,174,47.75Zm9.85,105.59a57.6,57.6,0,0,1-46.56,46.55A8.75,8.75,0,0,1,136,200a8,8,0,0,1-1.32-15.89c16.57-2.79,30.63-16.85,33.44-33.45a8,8,0,0,1,15.78,2.68Z"
  },
  wind: {
    viewBox: 256,
    d: "M120,104H24a8,8,0,0,1-8-8.53A8.17,8.17,0,0,1,24.27,88H112a8,8,0,0,0,8-8.53A8.17,8.17,0,0,0,111.73,72H92.29a4,4,0,0,1-4-4.58A32,32,0,1,1,120,104Zm119.92-2.29a32,32,0,0,0-63.59-2.29,4,4,0,0,0,4,4.58h19.44a8.17,8.17,0,0,1,8.25,7.47,8,8,0,0,1-8,8.53H32.27A8.17,8.17,0,0,0,24,127.47,8,8,0,0,0,32,136H208A32,32,0,0,0,239.92,101.71ZM152,152H40.27A8.17,8.17,0,0,0,32,159.47,8,8,0,0,0,40,168H143.73a8.17,8.17,0,0,1,8.25,7.47,8,8,0,0,1-8,8.53H124.29a4,4,0,0,0-4,4.58A32,32,0,1,0,152,152Z"
  },
  tree: {
    viewBox: 256,
    d: "M128,187.85a72.44,72.44,0,0,0,8,4.62V232a8,8,0,0,1-16,0V192.47A72.44,72.44,0,0,0,128,187.85ZM198.1,62.59a76,76,0,0,0-140.2,0A71.71,71.71,0,0,0,16,127.8C15.9,166,48,199,86.14,200A72.22,72.22,0,0,0,120,192.47V156.94L76.42,135.16a8,8,0,1,1,7.16-14.32L120,139.06V88a8,8,0,0,1,16,0v27.06l36.42-18.22a8,8,0,1,1,7.16,14.32L136,132.94v59.53A72.17,72.17,0,0,0,168,200l1.82,0C208,199,240.11,166,240,127.8A71.71,71.71,0,0,0,198.1,62.59Z"
  },
  earth: {
    viewBox: 256,
    d: "M254.88,195.92l-54.56-92.08A15.87,15.87,0,0,0,186.55,96h0a15.85,15.85,0,0,0-13.76,7.84l-15.64,26.39a4,4,0,0,0,0,4.07l26.8,45.47a8.13,8.13,0,0,1-1.89,10.55,8,8,0,0,1-11.8-2.26L101.79,71.88a16,16,0,0,0-27.58,0L1.11,195.94a8,8,0,0,0,1,9.52A8.23,8.23,0,0,0,8.23,208H247.77a8.29,8.29,0,0,0,6.09-2.55A8,8,0,0,0,254.88,195.92ZM64.43,120,88,80l23.57,40ZM140,52a24,24,0,1,1,24,24A24,24,0,0,1,140,52Z"
  },
  bolt: {
    viewBox: 256,
    d: "M213.85,125.46l-112,120a8,8,0,0,1-13.69-7l14.66-73.33L45.19,143.49a8,8,0,0,1-3-13l112-120a8,8,0,0,1,13.69,7L153.18,90.9l57.63,21.61a8,8,0,0,1,3,12.95Z"
  },
  hazmat: {
    viewBox: 256,
    d: "M221.69,199.77,160,96.92V40h8a8,8,0,0,0,0-16H88a8,8,0,0,0,0,16h8V96.92L34.31,199.77A16,16,0,0,0,48,224H208a16,16,0,0,0,13.72-24.23Zm-90.08-42.91c-15.91-8.05-31.05-12.32-45.22-12.81l24.47-40.8A7.93,7.93,0,0,0,112,99.14V40h32V99.14a7.93,7.93,0,0,0,1.14,4.11L183.36,167C171.4,169.34,154.29,168.34,131.61,156.86Z"
  },
  rescue: {
    viewBox: 256,
    d: "M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24ZM96,128a32,32,0,1,1,32,32A32,32,0,0,1,96,128Zm88.28-67.6L155.79,88.9a47.84,47.84,0,0,0-55.58,0L71.72,60.4a87.83,87.83,0,0,1,112.56,0ZM71.72,195.6l28.49-28.5a47.84,47.84,0,0,0,55.58,0l28.49,28.5a87.83,87.83,0,0,1-112.56,0Z"
  },
  paw: {
    viewBox: 256,
    d: "M240,108a28,28,0,1,1-28-28A28,28,0,0,1,240,108ZM72,108a28,28,0,1,0-28,28A28,28,0,0,0,72,108ZM92,88A28,28,0,1,0,64,60,28,28,0,0,0,92,88Zm72,0a28,28,0,1,0-28-28A28,28,0,0,0,164,88Zm23.12,60.86a35.3,35.3,0,0,1-16.87-21.14,44,44,0,0,0-84.5,0A35.25,35.25,0,0,1,69,148.82,40,40,0,0,0,88,224a39.48,39.48,0,0,0,15.52-3.13,64.09,64.09,0,0,1,48.87,0,40,40,0,0,0,34.73-72Z"
  },
  medical: {
    viewBox: 256,
    d: "M232,108v40a16,16,0,0,1-16,16H164v52a16,16,0,0,1-16,16H108a16,16,0,0,1-16-16V164H40a16,16,0,0,1-16-16V108A16,16,0,0,1,40,92H92V40a16,16,0,0,1,16-16h40a16,16,0,0,1,16,16V92h52A16,16,0,0,1,232,108Z"
  },
  warning: {
    viewBox: 256,
    d: "M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM120,104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm8,88a12,12,0,1,1,12-12A12,12,0,0,1,128,192Z"
  },
  special: {
    viewBox: 256,
    d: "M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.27,47,25.53a8,8,0,0,0,4.2,0c1-.26,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm-37,87.43-30.31,12.12L158.4,163.2a8,8,0,1,1-12.8,9.6L128,149.33,110.4,172.8a8,8,0,1,1-12.8-9.6l17.74-23.65L85,127.43A8,8,0,1,1,91,112.57l29,11.61V96a8,8,0,0,1,16,0v28.18l29-11.61A8,8,0,1,1,171,127.43Z"
  },
  declined: {
    viewBox: 256,
    d: "M200,128a71.69,71.69,0,0,1-15.78,44.91L83.09,71.78A71.95,71.95,0,0,1,200,128ZM56,128a71.95,71.95,0,0,0,116.91,56.22L71.78,83.09A71.69,71.69,0,0,0,56,128Zm180,0A108,108,0,1,1,128,20,108.12,108.12,0,0,1,236,128Zm-20,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z"
  },
  ghost: {
    viewBox: 256,
    d: "M128,24a96.11,96.11,0,0,0-96,96v96a8,8,0,0,0,13.07,6.19l24.26-19.85L93.6,222.19a8,8,0,0,0,10.13,0L128,202.34l24.27,19.85a8,8,0,0,0,10.13,0l24.27-19.85,24.26,19.85A8,8,0,0,0,224,216V120A96.11,96.11,0,0,0,128,24ZM100,128a12,12,0,1,1,12-12A12,12,0,0,1,100,128Zm56,0a12,12,0,1,1,12-12A12,12,0,0,1,156,128Z"
  },
  snake: {
    viewBox: 24,
    d: "M19.5 17H18c1.1 0 2-.9 2-2s-.9-2-2-2V9c0-1 0-2-1.08-2.86c.05-.21.08-.42.08-.64C17 3.57 15 2 12.5 2c-2.26 0-4.12 1.31-4.43 3H6L3.71 2.79L3 3.5l2 2l-2 2l.71.71L6 6h2.07c.31 1.69 2.17 3 4.43 3c.5 0 1-.08 1.43-.2c.04.07.07.14.07.2v4H8c-1.1 0-2 .9-2 2s.9 2 2 2H6.5A2.5 2.5 0 0 0 4 19.5c0 .17 0 .34.05.5H4c-1.1 0-2 .9-2 2h17.5a2.5 2.5 0 0 0 0-5M12 5c-.55 0-1-.45-1-1s.45-1 1-1s1 .45 1 1s-.45 1-1 1"
  },
  bee: {
    viewBox: 24,
    strokeWidth: 2,
    d: "m8 2l1.88 1.88m4.24 0L16 2M9 7V6a3 3 0 1 1 6 0v1M5 7a3 3 0 1 0 2.2 5.1C9.1 10 12 7 12 7s2.9 3 4.8 5.1A3 3 0 1 0 19 7Zm2.56 5h8.87M7.5 17h9M15.5 10.7c.9.9 1.4 2.1 1.5 3.3c0 5.8-5 8-5 8s-5-2.2-5-8c.1-1.2.6-2.4 1.5-3.3"
  }
};

/**
 * Resolves the silhouette glyph key for any SIGAE incident code
 * (checks high-frequency specific overrides first, then falls back to the 12 level-1 parent types).
 */
export function getIncidentGlyphKey(code: string | null | undefined): IncidentGlyphKey {
  const normalized = code?.trim();
  if (!normalized) return "warning";

  // High-frequency specific overrides
  if (normalized === "6.1.1.2.1") return "snake";
  if (normalized.startsWith("6.1.1.1")) return "bee";
  if (normalized.startsWith("6.2")) return "paw";
  if (normalized.startsWith("1.1")) return "house";
  if (normalized.startsWith("1.3")) return "trash";
  if (normalized.startsWith("1.4")) return "car";
  if (normalized.startsWith("5.1")) return "bolt";
  if (normalized === "3.3" || normalized.startsWith("3.3.")) return "tree";

  // Level-1 parent fallbacks
  const parent = getParentIncidentCode(normalized);
  switch (parent) {
    case "1":
      return "fire";
    case "2":
      return "water";
    case "3":
      return "wind";
    case "4":
      return "earth";
    case "5":
      return "hazmat";
    case "6":
      return "rescue";
    case "7":
      return "car";
    case "8":
      return "medical";
    case "9":
      return "warning";
    case "10":
      return "special";
    case "11":
      return "declined";
    case "98":
      return "ghost";
    default:
      return "warning";
  }
}

export function IncidentGlyphSvg({
  code,
  className
}: {
  code: string | null | undefined;
  className?: string;
}) {
  const glyphKey = getIncidentGlyphKey(code);
  const glyph = INCIDENT_GLYPHS[glyphKey];

  return (
    <svg
      viewBox={`0 0 ${glyph.viewBox} ${glyph.viewBox}`}
      fill={glyph.strokeWidth ? "none" : "currentColor"}
      stroke={glyph.strokeWidth ? "currentColor" : undefined}
      strokeWidth={glyph.strokeWidth}
      strokeLinecap={glyph.strokeWidth ? "round" : undefined}
      strokeLinejoin={glyph.strokeWidth ? "round" : undefined}
      aria-hidden="true"
      style={glyph.scale ? { transform: `scale(${glyph.scale})` } : undefined}
      className={className}>
      <path d={glyph.d} />
    </svg>
  );
}

/**
 * Full-bleed glossy circular incident badge:
 * - Entire disc is filled with the incident type's semantic `--incident-type-*` color
 *   with a top-lit radial highlight sheen.
 * - Crisp single-tone silhouette inside: white on saturated light-mode discs,
 *   deep dark-tinted on luminous dark-mode discs.
 */
export function IncidentTypeBadge({
  code,
  size = "md",
  ring = "default",
  borderColor,
  className,
  iconClassName
}: {
  code: string | null | undefined;
  size?: "xs" | "sm" | "md" | "lg" | "balloon";
  ring?: "default" | "dark" | "light" | "none";
  borderColor?: string;
  className?: string;
  iconClassName?: string;
}) {
  const colorVar = getIncidentTypeColorVar(code);

  const sizeClasses = {
    xs: "size-6",
    sm: "size-7",
    md: "size-9",
    lg: "size-10",
    balloon: "size-12"
  }[size];

  const defaultIconClasses = {
    xs: "size-3.5",
    sm: "size-4",
    md: "size-5",
    lg: "size-5",
    balloon: "size-6"
  }[size];

  const ringClasses =
    ring === "none"
      ? ""
      : ring === "dark"
        ? "border-2 border-zinc-900/90"
        : ring === "light"
          ? "border-2 border-white"
          : "border-[1.5px] border-zinc-900/75 dark:border-zinc-900";

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full shadow-xs",
        sizeClasses,
        ringClasses,
        className
      )}
      style={{
        borderColor,
        background: `radial-gradient(120% 95% at 50% 8%, color-mix(in oklab, ${colorVar} 56%, white) 0%, ${colorVar} 58%, color-mix(in oklab, ${colorVar} 82%, black) 100%)`,
        boxShadow:
          "inset 0 1.5px 2px rgba(255,255,255,0.52), inset 0 -1.5px 2.5px rgba(0,0,0,0.22), 0 2px 6px rgba(0,0,0,0.24)"
      }}>
      <IncidentGlyphSvg
        code={code}
        className={cn(
          "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.22)] dark:text-zinc-950/85 dark:drop-shadow-none",
          defaultIconClasses,
          iconClassName
        )}
      />
    </span>
  );
}
