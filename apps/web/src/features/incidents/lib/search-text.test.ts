import { describe, expect, it } from "vitest";

import { normalizeSearchText } from "@/features/incidents/lib/search-text";

describe("normalizeSearchText", () => {
  it("lowercases and strips diacritics", () => {
    expect(normalizeSearchText("José")).toBe("jose");
    expect(normalizeSearchText("ESTACIÓN CENTRAL")).toBe("estacion central");
    expect(normalizeSearchText("Limón")).toBe("limon");
    expect(normalizeSearchText("Año")).toBe("ano");
  });

  it("keeps text without diacritics as its lowercased form", () => {
    expect(normalizeSearchText("San Jose")).toBe("san jose");
    expect(normalizeSearchText("")).toBe("");
  });
});
