import { eq } from "@bomberoscr/db/operators";
import { backfillDays, backfillItems, backfillRuns } from "@bomberoscr/db/schema";
import { createBackfillRun } from "@bomberoscr/sync-domain/backfill";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { discoverBackfillDay } from "@/services/backfill-discovery.service";

import {
  INTEGRATION,
  type TestDatabase,
  fakeSigae,
  openTestDatabase,
  sigaeFixtureBody
} from "./harness";

describe.skipIf(!INTEGRATION)("backfill daily discovery", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await openTestDatabase();
  });
  afterAll(async () => {
    await db?.$client.end();
  });

  test("queries one Costa Rica day and saves its incidents", async () => {
    const run = await createBackfillRun(db, "2024-02-29", "2024-02-29");
    const [day] = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
    const upstream = fakeSigae(() => ({ body: sigaeFixtureBody("ObtenerListaEmergenciasApp") }));
    const result = await discoverBackfillDay({ db, sigae: upstream.client }, day!.id);
    expect(result.discovered).toBeGreaterThan(0);
    expect(upstream.calls[0]?.params).toMatchObject({
      FechaDesde: "2024-02-29",
      FechaHasta: "2024-02-29"
    });
    expect(
      await db.select().from(backfillItems).where(eq(backfillItems.runId, run.id))
    ).toHaveLength(result.discovered);
    expect(
      (await db.select().from(backfillDays).where(eq(backfillDays.id, day!.id)))[0]?.status
    ).toBe("completed");
    await upstream.client.close();
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
  });

  test("does not complete a day after a failed upstream request", async () => {
    const run = await createBackfillRun(db, "2024-01-01", "2024-01-01");
    const [day] = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
    const upstream = fakeSigae(() => ({ status: 500 }));
    await expect(discoverBackfillDay({ db, sigae: upstream.client }, day!.id)).rejects.toThrow();
    expect(
      (await db.select().from(backfillDays).where(eq(backfillDays.id, day!.id)))[0]?.status
    ).toBe("pending");
    await upstream.client.close();
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
  });
});
