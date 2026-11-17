import { describe, expect, test } from "vitest";

import { backfillDays } from "../../src/backfill";

describe("backfill calendar days", () => {
  test("splits inclusive ranges across leap days and years", () => {
    expect(backfillDays("2024-02-28", "2024-03-01")).toEqual([
      "2024-02-28",
      "2024-02-29",
      "2024-03-01"
    ]);
    expect(backfillDays("2025-12-31", "2026-01-01")).toEqual(["2025-12-31", "2026-01-01"]);
    expect(backfillDays("2026-01-01", "2026-12-31")).toHaveLength(365);
  });

  test("rejects invalid and reversed dates", () => {
    for (const [from, to] of [
      ["2025-02-29", "2025-03-01"],
      ["2026-1-01", "2026-01-01"],
      ["2026-01-02", "2026-01-01"]
    ]) {
      expect(() => backfillDays(from!, to!)).toThrow(RangeError);
    }
  });
});
