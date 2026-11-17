import { eq } from "@bomberoscr/db/operators";
import { backfillDays, backfillItems, backfillRuns } from "@bomberoscr/db/schema";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { completeBackfillDay, createBackfillRun } from "../../src/backfill";
import { TEST_DATABASE_URL, type TestDatabase, openTestDatabase } from "./harness";

describe.skipIf(!TEST_DATABASE_URL)("backfill run persistence", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await openTestDatabase();
  });
  afterAll(async () => {
    await db?.$client.end();
  });

  test("creates a run and all inclusive days together", async () => {
    const run = await createBackfillRun(db, "2024-02-28", "2024-03-01");
    const days = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
    expect(days.map((row) => row.day).sort()).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
    expect(days.every((row) => row.status === "pending")).toBe(true);
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
    expect(await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id))).toHaveLength(
      0
    );
  });

  test("records unique incidents and completes days atomically and idempotently", async () => {
    const run = await createBackfillRun(db, "2024-01-01", "2024-01-02");
    const days = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
    const first = days[0]!;
    const second = days[1]!;
    await expect(completeBackfillDay(db, first.id, [1, -1])).rejects.toThrow();
    expect(
      await db.select().from(backfillItems).where(eq(backfillItems.runId, run.id))
    ).toHaveLength(0);
    expect(await completeBackfillDay(db, first.id, [1, 2, 2])).toBe(true);
    expect(await completeBackfillDay(db, first.id, [3])).toBe(false);
    expect(await completeBackfillDay(db, second.id, [2, 3])).toBe(true);
    expect(
      (await db.select().from(backfillItems).where(eq(backfillItems.runId, run.id)))
        .map((item) => item.incidentId)
        .sort()
    ).toEqual([1, 2, 3]);
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
  });
});
