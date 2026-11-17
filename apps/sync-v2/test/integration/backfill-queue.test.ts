import { eq } from "@bomberoscr/db/operators";
import {
  backfillDays,
  backfillItems,
  backfillRuns,
  incidentSyncState
} from "@bomberoscr/db/schema";
import { completeBackfillDay, createBackfillRun } from "@bomberoscr/sync-domain/backfill";
import { createReferenceResolver } from "@bomberoscr/sync-domain/pipeline";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  INCIDENT_ID,
  INTEGRATION,
  type TestDatabase,
  detailsBody,
  eventually,
  fakeSigae,
  listBody,
  openTestDatabase,
  reportBody,
  resetDatabase,
  scriptedSigae,
  seedReferences,
  station,
  unit,
  sigaeFixtureBody
} from "./harness";

import type { Queue, Worker } from "bullmq";
import type Redis from "ioredis";

describe.skipIf(!INTEGRATION)("durable backfill queues", () => {
  let db: TestDatabase;
  let redis: Redis;
  let closeRedis: () => Promise<void>;
  let queues: Queue[] = [];
  let workers: Worker[] = [];
  let workerModule: typeof import("@/workers/backfill.worker");
  let pollModule: typeof import("@/queues/incidentPoll.queue");
  beforeAll(async () => {
    db = await openTestDatabase();
    ({ redis, closeRedis } = await import("@/config/redis"));
    const backfill = await import("@/queues/backfill.queue");
    pollModule = await import("@/queues/incidentPoll.queue");
    workerModule = await import("@/workers/backfill.worker");
    queues = [
      backfill.backfillDiscoveryQueue,
      backfill.backfillSyncQueue,
      pollModule.incidentPollQueue
    ] as Queue[];
  });
  afterAll(async () => {
    await Promise.all(workers.map((worker) => worker.close()));
    await Promise.all(queues.map((queue) => queue.close()));
    await closeRedis();
    await db.$client.end();
  });

  test("rebuilds discovery jobs from the database and completes an empty day", async () => {
    await redis.flushdb();
    const run = await createBackfillRun(db, "2024-01-01", "2024-01-01");
    const sigae = fakeSigae(() => ({
      body: { ...sigaeFixtureBody("ObtenerListaEmergenciasApp"), items: [] }
    }));
    const now = () => new Date();
    const references = createReferenceResolver({ db, sigae: sigae.client });
    await workerModule.reconcileBackfills(db);
    // Lose every queued job before the worker starts; persisted work must be enqueued again.
    await redis.flushdb();
    workers = workerModule.createBackfillWorkers(
      { db, sigae: sigae.client },
      { db, sigae: sigae.client, references, now },
      pollModule.createPollScheduler()
    );
    await workerModule.reconcileBackfills(db);
    await eventually(async () => {
      const [day] = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
      return day?.status === "completed";
    });
    await workerModule.reconcileBackfills(db);
    const [finished] = await db.select().from(backfillRuns).where(eq(backfillRuns.id, run.id));
    expect(finished?.status).toBe("completed");
    await sigae.client.close();
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
  });

  test("force-refreshes a discovered incident and persists its result", async () => {
    await Promise.all(workers.map((worker) => worker.close()));
    workers = [];
    await redis.flushdb();
    await resetDatabase(db);
    await seedReferences(db);
    await db.insert(incidentSyncState).values({ incidentId: INCIDENT_ID, phase: "done" });
    const run = await createBackfillRun(db, "2024-01-02", "2024-01-02");
    const [day] = await db.select().from(backfillDays).where(eq(backfillDays.runId, run.id));
    await completeBackfillDay(db, day!.id, [INCIDENT_ID]);
    const sigae = scriptedSigae();
    sigae.answers = {
      ObtenerDetalleEmergencias: { body: detailsBody() },
      ObtenerBoletaIncidente: { body: reportBody() },
      ObtenerEstacionesAtiendeIncidente: { body: listBody([station()]) },
      ObtenerUnidadesDespachadasIncidente: { body: listBody([unit()]) }
    };
    const now = () => new Date();
    const references = createReferenceResolver({ db, sigae: sigae.client });
    workers = workerModule.createBackfillWorkers(
      { db, sigae: sigae.client },
      { db, sigae: sigae.client, references, now },
      pollModule.createPollScheduler()
    );
    await workerModule.reconcileBackfills(db);
    await eventually(async () => {
      const [item] = await db.select().from(backfillItems).where(eq(backfillItems.runId, run.id));
      return item?.status === "completed";
    });
    expect(
      sigae.calls.filter((call) => call.endpoint === "ObtenerDetalleEmergencias")
    ).toHaveLength(1);
    await workerModule.reconcileBackfills(db);
    const [finished] = await db.select().from(backfillRuns).where(eq(backfillRuns.id, run.id));
    expect(finished?.status).toBe("completed");
    await sigae.client.close();
    await db.delete(backfillRuns).where(eq(backfillRuns.id, run.id));
  });
});
