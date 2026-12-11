import { describe, expect, it } from "vitest";

import {
  boundsToViewport,
  parseMapCenter,
  parseMapSpan,
  viewportToBounds
} from "@/features/incidents/lib/map-viewport";

describe("incident map viewport params", () => {
  it("parses a center and span pair", () => {
    expect(parseMapCenter("9.93,-84.1")).toEqual({ lat: 9.93, lng: -84.1 });
    expect(parseMapSpan("2.5,3.5")).toEqual({ latDelta: 2.5, lngDelta: 3.5 });
  });

  it("rejects blank coordinate components instead of treating them as zero", () => {
    expect(parseMapCenter(",")).toBeNull();
    expect(parseMapCenter(" , ")).toBeNull();
    expect(parseMapCenter("9.93,")).toBeNull();
    expect(parseMapCenter(", -84.1")).toBeNull();
    expect(parseMapSpan(",")).toBeNull();
    expect(parseMapSpan("2.5, ")).toBeNull();
    expect(parseMapSpan(" ,3.5")).toBeNull();
  });

  it("rejects out-of-range centers and spans", () => {
    expect(parseMapCenter("91,0")).toBeNull();
    expect(parseMapCenter("0,181")).toBeNull();
    expect(parseMapSpan("0,1")).toBeNull();
    expect(parseMapSpan("181,1")).toBeNull();
  });

  it("does not build bounds from a malformed viewport", () => {
    expect(viewportToBounds(",", "1,1")).toBeNull();
    expect(viewportToBounds("9.93,-84.1", ",")).toBeNull();
    expect(viewportToBounds("9.93,-84.1", "2.5,3.5")).toEqual({
      north: 11.18,
      south: 8.68,
      east: -82.35,
      west: -85.85
    });
  });

  it("round-trips bounds through the formatted viewport params", () => {
    const viewport = boundsToViewport({ north: 11.18, south: 8.68, east: -82.35, west: -85.85 });

    expect(parseMapCenter(viewport.center)).toEqual({ lat: 9.93, lng: -84.1 });
    expect(parseMapSpan(viewport.span)).toEqual({ latDelta: 2.5, lngDelta: 3.5 });
  });
});
