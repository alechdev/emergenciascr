import { useId } from "react";

import { cn } from "@/lib/utils";

interface StationCrestEmblemProps {
  stationKey: string;
  className?: string;
}

const OUTER_RING_PATH =
  "M42 3 L77 14 C79 15 80 17 80 19 L80 48 C80 68 62 80 42 87 C22 80 4 68 4 48 L4 19 C4 17 5 15 7 14 Z";
const SHIELD_PATH =
  "M42 8 L73 18 C74.5 18.5 75.5 20 75.5 21.5 L75.5 47.5 C75.5 64.5 59.5 75.5 42 82 C24.5 75.5 8.5 64.5 8.5 47.5 L8.5 21.5 C8.5 20 9.5 18.5 11 18 Z";
const INNER_BEVEL_PATH =
  "M42 13 L69 21.5 C70 22 70.5 22.8 70.5 23.8 L70.5 47 C70.5 61.5 56.5 71 42 76.5 C27.5 71 13.5 61.5 13.5 47 L13.5 23.8 C13.5 22.8 14 22 15 21.5 Z";

/** Widest key that still fits inside the shield's inner bevel, in viewBox units. */
const CREST_TEXT_MAX_WIDTH = 54;
/** Monospace glyphs advance roughly 0.6em, so the key width scales with the font size. */
const CREST_MONOSPACE_GLYPH_WIDTH = 0.6;
const CREST_MAX_FONT_SIZE = 25;

export function StationCrestEmblem({ stationKey, className }: StationCrestEmblemProps) {
  const gradientId = useId();
  const keyText = stationKey.trim();
  const fontSize = Math.min(
    CREST_MAX_FONT_SIZE,
    CREST_TEXT_MAX_WIDTH / (keyText.length * CREST_MONOSPACE_GLYPH_WIDTH)
  );

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center drop-shadow-[0_4px_10px_rgba(180,83,9,0.28)]",
        className
      )}>
      <svg
        viewBox="0 0 84 90"
        className="h-full w-full overflow-visible"
        role="img"
        aria-label={`Clave de estación ${keyText}`}>
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            y1="0"
            x2="0"
            y2="1">
            <stop
              offset="0%"
              stopColor="#ea8c22"
            />
            <stop
              offset="100%"
              stopColor="#c25e04"
            />
          </linearGradient>
        </defs>
        <path
          d={OUTER_RING_PATH}
          fill="var(--background)"
        />
        <path
          d={SHIELD_PATH}
          fill={`url(#${gradientId})`}
        />
        <path
          d={INNER_BEVEL_PATH}
          fill="none"
          stroke="rgba(255, 255, 255, 0.34)"
          strokeWidth="1.4"
        />
        <text
          x="42"
          y="46"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize={fontSize}
          fontWeight="800"
          letterSpacing="-0.04em"
          className="font-mono">
          {keyText}
        </text>
      </svg>
    </div>
  );
}
