import { createPortal } from "react-dom";

import { SelectedMapPin } from "@/features/incidents/components/selected-map-pin";

import type { IncidentListItem } from "@/features/incidents/functions/list-incidents";

export function SelectedIncidentMarkerPortal({
  container,
  incident,
  isDarkMap
}: {
  container: HTMLDivElement | null;
  incident: IncidentListItem | null;
  isDarkMap: boolean;
}) {
  if (!container || !incident) return null;

  return createPortal(
    <SelectedMapPin
      incident={incident}
      isDarkMap={isDarkMap}
    />,
    container
  );
}
