import { afterEach, describe, expect, it } from "vitest";

import {
  buildFakeIncidentMapSvg,
  formatFakeMapCoordinates,
  isFakeMediaEnabled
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

  it("renders a soft-black incident map placeholder with the coordinates in white", () => {
    const coordinates = formatFakeMapCoordinates(9.926909670962074, -84.08125555361605);
    expect(coordinates).toBe("9.92691, -84.08126");

    const svg = buildFakeIncidentMapSvg(9.926909670962074, -84.08125555361605);

    expect(svg).toContain('fill="#18181b"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain(">9.92691, -84.08126</text>");
  });
});
