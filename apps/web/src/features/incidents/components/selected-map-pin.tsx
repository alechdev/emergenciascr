import { motion, useReducedMotion } from "motion/react";

import { IncidentTypeBadge } from "@/features/shared/ui/incident-type-icon";
import { getIncidentTypeColorVar } from "@/lib/incident-type-colors";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

export function formatIncidentMapLabel(incident: {
  shortTitle?: string | null;
  generalTypeLabel?: string | null;
  typeLabel?: string | null;
}): string {
  const shortTitle = incident.shortTitle?.trim();
  if (shortTitle) return shortTitle;

  const general = incident.generalTypeLabel?.trim() || "";
  const specific =
    incident.typeLabel && incident.typeLabel !== "Tipo no disponible"
      ? incident.typeLabel.trim()
      : "";

  if (general && specific) {
    const gLower = general.toLowerCase();
    const sLower = specific.toLowerCase();
    if (gLower === sLower || sLower.startsWith(gLower)) {
      return specific;
    }
    return `${general}, ${specific}`;
  }

  return specific || general || "Incidente";
}

interface SelectedMapPinProps {
  incident: IncidentListItem;
  isDarkMap?: boolean;
}

/**
 * Selected balloon pin:
 * Glossy circular head with incident type image, smooth pin tip pointing to an anchor dot,
 * balloon-inflate + gentle left-right pendulum wobble animation, and haloed label underneath.
 */
export function SelectedMapPin({ incident, isDarkMap = false }: SelectedMapPinProps) {
  const reducedMotion = useReducedMotion();
  const label = formatIncidentMapLabel(incident);
  const isDark = isDarkMap;
  const colorVar = getIncidentTypeColorVar(incident.typeCode);

  return (
    <div className="pointer-events-none relative flex flex-col items-center select-none">
      {/* Animated balloon anchored at the pin tip (bottom center) */}
      <motion.div
        key={incident.id}
        style={{ transformOrigin: "50% 100%" }}
        initial={reducedMotion ? { scale: 0.92, opacity: 0 } : { scale: 0.45, rotate: 0 }}
        animate={
          reducedMotion
            ? { scale: 1, opacity: 1 }
            : {
                scale: 1,
                rotate: [0, -10, 7, -4, 1.5, 0]
              }
        }
        transition={
          reducedMotion
            ? { duration: 0.16, ease: "easeOut" }
            : {
                scale: {
                  type: "spring",
                  stiffness: 360,
                  damping: 18,
                  mass: 0.75
                },
                rotate: {
                  duration: 0.85,
                  ease: "easeInOut",
                  times: [0, 0.22, 0.44, 0.66, 0.84, 1]
                }
              }
        }
        className="relative flex flex-col items-center drop-shadow-[0_6px_14px_rgba(0,0,0,0.42)] will-change-transform">
        {/* Full-bleed glossy colored balloon bubble */}
        <IncidentTypeBadge
          code={incident.typeCode}
          size="balloon"
          ring="none"
          className="relative z-10 size-14 border-[2.5px]"
          iconClassName="size-7"
          borderColor={isDark ? "#18181b" : "#ffffff"}
        />

        {/* Pin stem / pointer seamlessly joined to the circle */}
        <svg
          width="16"
          height="9"
          viewBox="0 0 16 9"
          fill="none"
          aria-hidden="true"
          className="z-0 -mt-[3px]">
          <path
            d="M1 0C4.2 0 6.2 3.2 8 8.5C9.8 3.2 11.8 0 15 0H1Z"
            fill={isDark ? "#18181b" : "#ffffff"}
          />
          <path
            d="M3.2 0C5.3 0.5 6.8 3 8 6.4C9.2 3 10.7 0.5 12.8 0H3.2Z"
            style={{
              fill: `color-mix(in oklab, ${colorVar} 84%, black)`
            }}
          />
        </svg>
      </motion.div>

      {/* Tiny anchor dot sitting directly on the incident coordinate */}
      <span
        aria-hidden="true"
        className="mt-0.5 size-2.5 rounded-full border-[1.5px] shadow-xs"
        style={{
          backgroundColor: colorVar,
          borderColor: isDark ? "#18181b" : "#ffffff"
        }}
      />

      {/* Outlined label positioned directly below the pin */}
      <motion.span
        key={`label-${incident.id}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="absolute top-full mt-1 line-clamp-3 w-[164px] text-center text-[12px] leading-[1.2] font-semibold tracking-[-0.01em]"
        style={{
          color: isDark ? "#ffffff" : "#18181b",
          textShadow: isDark
            ? "0 0 3px rgba(0,0,0,0.95), 0 1px 2px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.8)"
            : "0 0 3px rgba(255,255,255,0.98), 0 1px 2px rgba(255,255,255,0.98), 0 0 5px rgba(255,255,255,0.9)"
        }}>
        {label}
      </motion.span>
    </div>
  );
}
