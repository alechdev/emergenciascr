import { describe, expect, it } from "vitest";

import { projectMobileLonLat } from "@/features/homepage/components/costa-rica-preview-map";
import {
  MOBILE_CALLOUT_SLOTS,
  MOBILE_H,
  MOBILE_MAP_BOTTOM,
  MOBILE_MAP_PAD_X,
  MOBILE_MAP_TOP,
  MOBILE_MIN_PIN_SPACING,
  MOBILE_W,
  assignMobileCalloutSlots,
  polylinesIntersect,
  segmentIntersectsRect,
  separateOverlappingPoints
} from "@/features/homepage/lib/mobile-map-layout";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runLayout(coords: Array<[number, number]>) {
  const projected = coords.map(([lon, lat], id) => ({
    id,
    ...projectMobileLonLat(lon, lat)
  }));
  const separated = separateOverlappingPoints(projected, MOBILE_MIN_PIN_SPACING, {
    minX: MOBILE_MAP_PAD_X,
    maxX: MOBILE_W - MOBILE_MAP_PAD_X,
    minY: MOBILE_MAP_TOP + 8,
    maxY: MOBILE_MAP_BOTTOM - 8
  });
  return { separated, callouts: assignMobileCalloutSlots(separated) };
}

function assertValidLayout(coords: Array<[number, number]>, label: string) {
  const { separated, callouts } = runLayout(coords);

  // 1. All pins stay inside the mobile map safe bounds & don't overlap
  for (let i = 0; i < separated.length; i += 1) {
    const a = separated[i]!;
    expect(a.x, `${label}: pin ${i} x in bounds`).toBeGreaterThanOrEqual(MOBILE_MAP_PAD_X - 0.01);
    expect(a.x, `${label}: pin ${i} x in bounds`).toBeLessThanOrEqual(
      MOBILE_W - MOBILE_MAP_PAD_X + 0.01
    );
    expect(a.y, `${label}: pin ${i} y in bounds`).toBeGreaterThanOrEqual(MOBILE_MAP_TOP + 7.99);
    expect(a.y, `${label}: pin ${i} y in bounds`).toBeLessThanOrEqual(MOBILE_MAP_BOTTOM - 7.99);

    for (let j = i + 1; j < separated.length; j += 1) {
      const b = separated[j]!;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      expect(dist, `${label}: pins ${i}&${j} min spacing`).toBeGreaterThanOrEqual(
        MOBILE_MIN_PIN_SPACING - 1.5
      );
    }
  }

  // 2. All callouts stay within [0, MOBILE_W] × [0, MOBILE_H] and use unique slots
  const usedSlots = new Set<string>();
  for (const { slot } of callouts) {
    expect(usedSlots.has(slot.id), `${label}: unique slot ${slot.id}`).toBe(false);
    usedSlots.add(slot.id);
    expect(slot.x).toBeGreaterThanOrEqual(0);
    expect(slot.x + slot.w).toBeLessThanOrEqual(MOBILE_W);
    expect(slot.y).toBeGreaterThanOrEqual(0);
    expect(slot.y + slot.h).toBeLessThanOrEqual(MOBILE_H);
  }

  // 3. Zero crossing leader polylines and zero leader lines passing behind another callout pill
  let crossings = 0;
  let boxOcclusions = 0;
  for (let i = 0; i < callouts.length; i += 1) {
    const ci = callouts[i]!;
    const segsI = ci.segments;

    for (let j = i + 1; j < callouts.length; j += 1) {
      const cj = callouts[j]!;
      const segsJ = cj.segments;
      if (polylinesIntersect(segsI, segsJ)) crossings += 1;
    }

    for (let k = 0; k < callouts.length; k += 1) {
      if (k === i) continue;
      const otherSlot = callouts[k]!.slot;
      if (segsI.some(([a, b]) => segmentIntersectsRect(a, b, otherSlot))) {
        boxOcclusions += 1;
      }
    }
  }

  return { crossings, boxOcclusions };
}

describe("mobile-map-layout stress tests", () => {
  it("keeps all 5 perimeter slots mutually non-overlapping and clear of header/CTA corners", () => {
    const titleRect = { x: 0, y: 0, w: 190, h: 32 };
    const ctaRect = { x: 0, y: 468, w: 260, h: 56 };

    const rectsOverlap = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number }
    ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    for (let i = 0; i < MOBILE_CALLOUT_SLOTS.length; i += 1) {
      const a = MOBILE_CALLOUT_SLOTS[i]!;
      expect(rectsOverlap(a, titleRect), `${a.id} vs title`).toBe(false);
      expect(rectsOverlap(a, ctaRect), `${a.id} vs CTA`).toBe(false);
      for (let j = i + 1; j < MOBILE_CALLOUT_SLOTS.length; j += 1) {
        const b = MOBILE_CALLOUT_SLOTS[j]!;
        expect(rectsOverlap(a, b), `${a.id} vs ${b.id}`).toBe(false);
      }
    }
  });

  it("handles extreme adversarial clusters with zero crossings and zero box occlusions", () => {
    const scenarios: Array<{ name: string; coords: Array<[number, number]> }> = [
      {
        name: "5 identical coordinates in downtown San José",
        coords: [
          [-84.09, 9.93],
          [-84.09, 9.93],
          [-84.09, 9.93],
          [-84.09, 9.93],
          [-84.09, 9.93]
        ]
      },
      {
        name: "5 tight GAM incidents (San José / Heredia / Alajuela / Cartago)",
        coords: [
          [-84.09, 9.93],
          [-84.12, 9.99],
          [-84.21, 10.01],
          [-83.92, 9.86],
          [-84.05, 9.91]
        ]
      },
      {
        name: "5 incidents in Guanacaste (northwest corner)",
        coords: [
          [-85.44, 10.63],
          [-85.59, 10.45],
          [-85.45, 10.14],
          [-85.64, 10.91],
          [-85.11, 10.43]
        ]
      },
      {
        name: "5 incidents in Limón (Caribbean coast)",
        coords: [
          [-83.03, 9.99],
          [-83.51, 10.21],
          [-83.78, 10.21],
          [-82.76, 9.65],
          [-83.62, 10.35]
        ]
      },
      {
        name: "5 incidents in Zona Sur / Osa (southeast)",
        coords: [
          [-83.7, 9.37],
          [-83.53, 8.54],
          [-83.17, 8.64],
          [-82.96, 8.65],
          [-82.94, 8.82]
        ]
      },
      {
        name: "single incident",
        coords: [[-84.09, 9.93]]
      },
      {
        name: "3 incidents across the country",
        coords: [
          [-85.44, 10.63],
          [-84.09, 9.93],
          [-83.03, 9.99]
        ]
      }
    ];

    for (const scenario of scenarios) {
      const { crossings, boxOcclusions } = assertValidLayout(scenario.coords, scenario.name);
      expect(crossings, `${scenario.name}: crossings`).toBe(0);
      expect(boxOcclusions, `${scenario.name}: box occlusions`).toBe(0);
    }
  });

  it("achieves zero crossings and zero box occlusions across 500 randomized Costa Rica trials", () => {
    const rand = mulberry32(42);
    let totalCrossings = 0;
    let totalOcclusions = 0;

    for (let trial = 0; trial < 500; trial += 1) {
      const count = 1 + (trial % 5);
      const coords: Array<[number, number]> = [];
      for (let i = 0; i < count; i += 1) {
        // 70% weighted toward GAM, 30% anywhere in mainland Costa Rica
        if (rand() < 0.7) {
          coords.push([-84.35 + rand() * 0.55, 9.75 + rand() * 0.38]);
        } else {
          coords.push([-85.65 + rand() * 2.8, 8.45 + rand() * 2.55]);
        }
      }
      const { crossings, boxOcclusions } = assertValidLayout(coords, `trial-${trial}`);
      totalCrossings += crossings;
      totalOcclusions += boxOcclusions;
    }

    expect(totalCrossings).toBe(0);
    expect(totalOcclusions).toBe(0);
  });
});
