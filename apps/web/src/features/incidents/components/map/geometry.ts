import type { MapBounds } from "@/features/incidents/lib/map-viewport";

export const HIT_RADIUS_PX = 16; // Plus 8-11px circle radius => ~48-54px effective touch target per HIG

export function isContainedInBounds(inner: MapBounds, outer: MapBounds): boolean {
  return (
    inner.north <= outer.north &&
    inner.south >= outer.south &&
    inner.east <= outer.east &&
    inner.west >= outer.west
  );
}

export type ScreenBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export function isPointInBox(point: { x: number; y: number }, box: ScreenBox): boolean {
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

export function circleIntersectsBox(
  cx: number,
  cy: number,
  radius: number,
  box: ScreenBox
): boolean {
  const nearestX = Math.max(box.left, Math.min(cx, box.right));
  const nearestY = Math.max(box.top, Math.min(cy, box.bottom));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= radius * radius;
}

export function getSelectedExclusionBoxes(
  anchorPt: { x: number; y: number },
  label: string
): [ScreenBox, ScreenBox] {
  // SelectedMapPin balloon bubble (56px circle + stem) above anchorPt
  const balloonBox: ScreenBox = {
    left: anchorPt.x - 36,
    right: anchorPt.x + 36,
    top: anchorPt.y - 76,
    bottom: anchorPt.y + 8
  };

  // SelectedMapPin centered multi-line label below anchorPt
  const chars = label.length;
  const lines = Math.min(3, Math.max(1, Math.ceil(chars / 22)));
  const halfWidth = Math.min(88, Math.max(48, Math.ceil((chars / lines) * 3.8) + 12));
  const height = lines * 16 + 12;
  const labelBox: ScreenBox = {
    left: anchorPt.x - halfWidth,
    right: anchorPt.x + halfWidth,
    top: anchorPt.y + 4,
    bottom: anchorPt.y + 4 + height
  };

  return [balloonBox, labelBox];
}
