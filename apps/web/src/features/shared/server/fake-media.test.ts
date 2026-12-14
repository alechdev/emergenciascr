import { afterEach, describe, expect, it } from "vitest";

import {
  buildFakeIncidentMapSvg,
  buildFakeTypeImageSvg,
  formatFakeMapCoordinates,
  getFakeTypeColor,
  isFakeMediaEnabled,
  isValidFakeTypeCode
} from "@/features/shared/server/fake-media";

describe("fake media placeholders", () => {
  const originalFakeMedia = process.env.FAKE_MEDIA;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalFakeMedia === undefined) {
      delete process.env.FAKE_MEDIA;
    } else {
      process.env.FAKE_MEDIA = originalFakeMedia;
    }

    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("enables fake media by default outside production and respects FAKE_MEDIA overrides", () => {
    delete process.env.FAKE_MEDIA;
    process.env.NODE_ENV = "development";
    expect(isFakeMediaEnabled()).toBe(true);

    process.env.NODE_ENV = "production";
    expect(isFakeMediaEnabled()).toBe(false);

    process.env.FAKE_MEDIA = "1";
    expect(isFakeMediaEnabled()).toBe(true);

    process.env.NODE_ENV = "development";
    process.env.FAKE_MEDIA = "0";
    expect(isFakeMediaEnabled()).toBe(false);
  });

  it("validates dotted numeric incident type codes", () => {
    expect(isValidFakeTypeCode("6")).toBe(true);
    expect(isValidFakeTypeCode("6.1.1.2.1")).toBe(true);
    expect(isValidFakeTypeCode("11.1")).toBe(true);
    expect(isValidFakeTypeCode("")).toBe(false);
    expect(isValidFakeTypeCode("6..1")).toBe(false);
    expect(isValidFakeTypeCode("6.a")).toBe(false);
    expect(isValidFakeTypeCode("../6")).toBe(false);
  });

  it("colors incident type icons by their root type", () => {
    expect(getFakeTypeColor("6.1.1.2.1")).toEqual(getFakeTypeColor("6"));
    expect(getFakeTypeColor("1.2.1")).not.toEqual(getFakeTypeColor("2.1.1"));
    expect(getFakeTypeColor("98.1")).toEqual(getFakeTypeColor("98"));
  });

  it("renders a circular white-to-parent-color icon with the incident type code", () => {
    const svg = buildFakeTypeImageSvg("6.1.1.2.1");

    expect(svg).toContain('width="256"');
    expect(svg).toContain('height="256"');
    expect(svg).toContain('fill="url(#bg)"');
    expect(svg).toContain('stop-color="#f8fafc"');
    expect(svg).toContain('stop-color="#16a34a"');
    expect(svg).toContain('stop-color="#14532d"');
    expect(svg).toContain(">6.1.1</text>");
    expect(svg).toContain(">2.1</text>");
  });

  it("renders a soft-black incident map placeholder with the coordinates in white", () => {
    const coordinates = formatFakeMapCoordinates(9.926909670962074, -84.08125555361605);
    expect(coordinates).toBe("9.92691, -84.08126");

    const svg = buildFakeIncidentMapSvg(9.926909670962074, -84.08125555361605);

    expect(svg).toContain('fill="#18181b"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain(">9.92691, -84.08126</text>");
  });
});
