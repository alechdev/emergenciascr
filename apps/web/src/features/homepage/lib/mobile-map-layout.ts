export type Point2D = {
  x: number;
  y: number;
};

export type MobileCalloutSlot = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
};

export const MOBILE_W = 360;
export const MOBILE_H = 524;
export const MOBILE_MAP_TOP = 92;
export const MOBILE_MAP_BOTTOM = 344;
export const MOBILE_MAP_PAD_X = 12;
export const MOBILE_MIN_PIN_SPACING = 28;
const SEPARATION_ITERATIONS = 32;

// 5 verified non-overlapping, viewport-safe perimeter callout slots for mobile (360×524).
// Top slots stay strictly above MOBILE_MAP_TOP (92) and bottom slots stay strictly below
// MOBILE_MAP_BOTTOM (344), so no pin anywhere in Costa Rica can ever sit inside a callout pill.
// Leaves (0..190, 0..32) clear for "Últimos incidentes" and (0..260, 468..524) clear for the bottom CTA.
export const MOBILE_CALLOUT_SLOTS: ReadonlyArray<MobileCalloutSlot> = [
  // Top-left (cleanly below text-lg "Últimos incidentes" heading)
  { id: "tl", x: 0, y: 38, w: 152, h: 40, anchorX: 108, anchorY: 78 },
  // Top-right (Caribbean void)
  { id: "tr", x: 204, y: 26, w: 156, h: 40, anchorX: 236, anchorY: 66 },
  // Lower-right (strictly below Osa / Talamanca)
  { id: "mr", x: 204, y: 358, w: 156, h: 40, anchorX: 232, anchorY: 358 },
  // Bottom-center (staggered below lower-left & lower-right, above bottom-left CTA)
  { id: "bc", x: 104, y: 412, w: 156, h: 40, anchorX: 182, anchorY: 412 },
  // Lower-left (Pacific void, strictly below Nicoya & above bottom-left CTA)
  { id: "bl", x: 0, y: 358, w: 150, h: 40, anchorX: 118, anchorY: 358 }
];

export function separateOverlappingPoints<T extends Point2D>(
  points: T[],
  minSpacing: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): T[] {
  if (points.length < 2) return points;

  const adjusted = points.map((p) => ({ ...p }));

  for (let iter = 0; iter < SEPARATION_ITERATIONS; iter += 1) {
    let moved = false;
    for (let i = 0; i < adjusted.length; i += 1) {
      for (let j = i + 1; j < adjusted.length; j += 1) {
        const a = adjusted[i];
        const b = adjusted[j];
        if (!a || !b) continue;

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);

        if (dist < minSpacing) {
          if (dist < 0.01) {
            const angle = (i * 2.39996 + j * 1.1) % (Math.PI * 2);
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            dist = 1;
          }
          const push = (minSpacing - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;

          a.x = Math.min(bounds.maxX, Math.max(bounds.minX, a.x - ux * push));
          a.y = Math.min(bounds.maxY, Math.max(bounds.minY, a.y - uy * push));
          b.x = Math.min(bounds.maxX, Math.max(bounds.minX, b.x + ux * push));
          b.y = Math.min(bounds.maxY, Math.max(bounds.minY, b.y + uy * push));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  return adjusted;
}

export type LeaderSegment = readonly [Point2D, Point2D];

function buildElbowSegments(
  pin: Point2D,
  slot: MobileCalloutSlot,
  elbowRatio: number
): LeaderSegment[] {
  const anchor: Point2D = { x: slot.anchorX, y: slot.anchorY };
  if (elbowRatio <= 0) {
    return [[pin, anchor]];
  }
  const midY = pin.y + (slot.anchorY - pin.y) * elbowRatio;
  const elbow: Point2D = { x: pin.x, y: midY };
  return [
    [pin, elbow],
    [elbow, anchor]
  ];
}

export function getLeaderSegments(pin: Point2D, slot: MobileCalloutSlot): LeaderSegment[] {
  return buildElbowSegments(pin, slot, 0.55);
}

export function segmentsToSvgPath(segments: ReadonlyArray<LeaderSegment>): string {
  if (segments.length === 0) return "";
  const first = segments[0]!;
  const parts = [`M${first[0].x.toFixed(1)},${first[0].y.toFixed(1)}`];
  for (const [, end] of segments) {
    parts.push(`L${end.x.toFixed(1)},${end.y.toFixed(1)}`);
  }
  return parts.join(" ");
}

export function buildLeaderPath(pin: Point2D, slot: MobileCalloutSlot): string {
  return segmentsToSvgPath(getLeaderSegments(pin, slot));
}

export function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const orient = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }

  return false;
}

export function polylinesIntersect(
  segsA: ReadonlyArray<LeaderSegment>,
  segsB: ReadonlyArray<LeaderSegment>
): boolean {
  for (const [a1, a2] of segsA) {
    for (const [b1, b2] of segsB) {
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

export function segmentIntersectsRect(a: Point2D, b: Point2D, rect: MobileCalloutSlot): boolean {
  const tl: Point2D = { x: rect.x, y: rect.y };
  const tr: Point2D = { x: rect.x + rect.w, y: rect.y };
  const br: Point2D = { x: rect.x + rect.w, y: rect.y + rect.h };
  const bl: Point2D = { x: rect.x, y: rect.y + rect.h };

  // Also check if either endpoint (excluding exact boundary) is strictly inside rect
  const inside = (p: Point2D) =>
    p.x > rect.x + 0.5 &&
    p.x < rect.x + rect.w - 0.5 &&
    p.y > rect.y + 0.5 &&
    p.y < rect.y + rect.h - 0.5;

  if (inside(a) || inside(b)) return true;

  return (
    segmentsIntersect(a, b, tl, tr) ||
    segmentsIntersect(a, b, tr, br) ||
    segmentsIntersect(a, b, br, bl) ||
    segmentsIntersect(a, b, bl, tl)
  );
}

function pointToSegmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const ELBOW_RATIOS = [0.55, 0.25, 0] as const;

// Exact minimum-cost, zero-crossing assignment of up to 5 mobile pins to the 5 perimeter slots.
// Evaluates the actual rendered elbow polylines for crossings and box occlusions,
// falling back to an earlier elbow or straight leader if the default 0.55 elbow would clip another pill.
export function assignMobileCalloutSlots<T extends Point2D>(
  pins: T[]
): Array<{ pin: T; slot: MobileCalloutSlot; segments: LeaderSegment[]; path: string }> {
  const activePins = pins.slice(0, MOBILE_CALLOUT_SLOTS.length);
  const n = activePins.length;
  if (n === 0) return [];

  const slots = MOBILE_CALLOUT_SLOTS;
  const used = Array.from({ length: slots.length }, () => false);
  const current = Array.from({ length: n }, () => 0);
  let bestAssign: number[] | null = null;
  let bestSegments: LeaderSegment[][] | null = null;
  let bestScore = Infinity;

  // Precompute candidate routes per (pin, slot): vertical-first elbows, straight, and horizontal-first fallback
  const candidateRoutes: Array<Array<LeaderSegment[][]>> = activePins.map((pin) =>
    slots.map((slot) => [
      ...ELBOW_RATIOS.map((ratio) => buildElbowSegments(pin, slot, ratio)),
      [
        [pin, { x: slot.anchorX, y: pin.y }],
        [
          { x: slot.anchorX, y: pin.y },
          { x: slot.anchorX, y: slot.anchorY }
        ]
      ]
    ])
  );

  function evaluate() {
    let score = 0;
    const chosenSegs: LeaderSegment[][] = [];

    // Pick the cleanest route for each (pin, slot) that avoids other assigned slots
    for (let i = 0; i < n; i += 1) {
      const pin = activePins[i]!;
      const slotIdx = current[i]!;
      const slot = slots[slotIdx]!;
      score += Math.hypot(pin.x - slot.anchorX, pin.y - slot.anchorY);

      const routes = candidateRoutes[i]![slotIdx]!;
      let picked = routes[0]!;
      let pickedPenalty = Infinity;

      for (let r = 0; r < routes.length; r += 1) {
        const segs = routes[r]!;
        let penalty = r * 5; // slight preference for default 0.55 architectural elbow

        for (let k = 0; k < n; k += 1) {
          if (k === i) continue;
          const other = activePins[k]!;
          for (const [s1, s2] of segs) {
            const d = pointToSegmentDistance(other, s1, s2);
            if (d < 16) {
              penalty += (16 - d) * 40;
            }
          }

          const otherSlot = slots[current[k]!]!;
          for (const [s1, s2] of segs) {
            if (segmentIntersectsRect(s1, s2, otherSlot)) {
              penalty += 50_000;
            }
          }
        }

        if (penalty < pickedPenalty) {
          pickedPenalty = penalty;
          picked = segs;
        }
      }

      score += pickedPenalty;
      chosenSegs.push(picked);
    }

    // Heavily penalize any crossing between rendered polylines
    for (let i = 0; i < n; i += 1) {
      const segsI = chosenSegs[i]!;
      for (let j = i + 1; j < n; j += 1) {
        const segsJ = chosenSegs[j]!;
        if (polylinesIntersect(segsI, segsJ)) {
          score += 100_000;
        }
      }
    }

    if (score < bestScore) {
      bestScore = score;
      bestAssign = [...current];
      bestSegments = chosenSegs;
    }
  }

  function permute(depth: number) {
    if (depth === n) {
      evaluate();
      return;
    }
    for (let s = 0; s < slots.length; s += 1) {
      if (used[s]) continue;
      used[s] = true;
      current[depth] = s;
      permute(depth + 1);
      used[s] = false;
    }
  }

  permute(0);

  return (bestAssign ?? []).map((slotIdx, pinIdx) => {
    const segs = bestSegments?.[pinIdx] ?? getLeaderSegments(activePins[pinIdx]!, slots[slotIdx]!);
    return {
      pin: activePins[pinIdx]!,
      slot: slots[slotIdx]!,
      segments: segs,
      path: segmentsToSvgPath(segs)
    };
  });
}
