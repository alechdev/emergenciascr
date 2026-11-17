import { and, eq, sql } from "@bomberoscr/db/operators";
import { backfillDays, backfillItems, backfillRuns } from "@bomberoscr/db/schema";
import { describeError } from "@bomberoscr/sync-domain/pipeline";

import { redis } from "@/config/redis";
import { withIncidentLease } from "@/lib/incident-lease";
import { createWorker } from "@/lib/jobs";
import { nextPollFor } from "@/lib/schedule";
import {
  BACKFILL_DISCOVERY_JOB,
  BACKFILL_SYNC_JOB,
  backfillDiscoveryQueue,
  backfillSyncQueue
} from "@/queues/backfill.queue";
import {
  discoverBackfillDay,
  type BackfillDiscoveryDeps
} from "@/services/backfill-discovery.service";
import { pollIncident, type PollDeps } from "@/services/incidentPoll.service";

import type { PollScheduler } from "@/queues/incidentPoll.queue";
import type { Database } from "@bomberoscr/db/client";

const PAGE_SIZE = 50;
const MAX_PENDING_ITEMS = 2000;

/** Rebuild missing Redis jobs from PostgreSQL; bounded pages keep a large run manageable. */
export async function reconcileBackfills(db: Database) {
  await db
    .update(backfillRuns)
    .set({ status: "running", startedAt: new Date() })
    .where(eq(backfillRuns.status, "pending"));

  const items = await db
    .select({ id: backfillItems.id })
    .from(backfillItems)
    .innerJoin(backfillRuns, eq(backfillItems.runId, backfillRuns.id))
    .where(and(eq(backfillRuns.status, "running"), eq(backfillItems.status, "pending")))
    .orderBy(backfillItems.id)
    .limit(PAGE_SIZE);
  if (items.length) {
    await backfillSyncQueue.addBulk(
      items.map(({ id }) => ({
        name: BACKFILL_SYNC_JOB,
        data: { itemId: id },
        opts: { jobId: `backfill-item-${id}` }
      }))
    );
  }

  const backlog = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(backfillItems)
    .innerJoin(backfillRuns, eq(backfillItems.runId, backfillRuns.id))
    .where(and(eq(backfillRuns.status, "running"), eq(backfillItems.status, "pending")));
  if ((backlog[0]?.count ?? 0) < MAX_PENDING_ITEMS) {
    const days = await db
      .select({ id: backfillDays.id })
      .from(backfillDays)
      .innerJoin(backfillRuns, eq(backfillDays.runId, backfillRuns.id))
      .where(and(eq(backfillRuns.status, "running"), eq(backfillDays.status, "pending")))
      .orderBy(backfillDays.id)
      .limit(PAGE_SIZE);
    if (days.length) {
      await backfillDiscoveryQueue.addBulk(
        days.map(({ id }) => ({
          name: BACKFILL_DISCOVERY_JOB,
          data: { dayId: id },
          opts: { jobId: `backfill-day-${id}` }
        }))
      );
    }
  }

  // A failed/partial day or incident makes the terminal run unsuccessful, but does not
  // prevent the remaining independent work from finishing.
  await db.execute(sql`
    update backfill_runs r
    set status = case when
      exists (select 1 from backfill_days d where d."runId" = r.id and d.status = 'failed') or
      exists (select 1 from backfill_items i where i."runId" = r.id and i.status in ('failed', 'partial'))
      then 'failed' else 'completed' end,
      "finishedAt" = now()
    where r.status = 'running'
      and not exists (select 1 from backfill_days d where d."runId" = r.id and d.status in ('pending', 'running'))
      and not exists (select 1 from backfill_items i where i."runId" = r.id and i.status in ('pending', 'running'))
  `);
}

export function createBackfillWorkers(
  discovery: BackfillDiscoveryDeps,
  poll: PollDeps,
  scheduler: PollScheduler
) {
  const days = createWorker<{ dayId: number }, void>(
    backfillDiscoveryQueue.name,
    async (job) => {
      if (job.name !== BACKFILL_DISCOVERY_JOB) return;
      const { dayId } = job.data;
      try {
        await discovery.db
          .update(backfillDays)
          .set({ attempts: sql`${backfillDays.attempts} + 1` })
          .where(and(eq(backfillDays.id, dayId), eq(backfillDays.status, "pending")));
        await discoverBackfillDay(discovery, dayId);
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await discovery.db
            .update(backfillDays)
            .set({ status: "failed", lastError: describeError(error) })
            .where(and(eq(backfillDays.id, dayId), eq(backfillDays.status, "pending")));
        }
        throw error;
      }
    },
    { concurrency: 1 }
  );

  const items = createWorker<{ itemId: number }, void>(
    backfillSyncQueue.name,
    async (job) => {
      if (job.name !== BACKFILL_SYNC_JOB) return;
      const { itemId } = job.data;
      const [item] = await poll.db
        .select({
          incidentId: backfillItems.incidentId,
          status: backfillItems.status,
          runStatus: backfillRuns.status
        })
        .from(backfillItems)
        .innerJoin(backfillRuns, eq(backfillItems.runId, backfillRuns.id))
        .where(eq(backfillItems.id, itemId));
      if (!item || item.status !== "pending" || item.runStatus !== "running") return;
      try {
        await poll.db
          .update(backfillItems)
          .set({ attempts: sql`${backfillItems.attempts} + 1` })
          .where(and(eq(backfillItems.id, itemId), eq(backfillItems.status, "pending")));
        const outcome = await withIncidentLease(redis, item.incidentId, () =>
          pollIncident(poll, { incidentId: item.incidentId, jobId: job.id, force: true })
        );
        if (
          outcome.kind === "failed" ||
          outcome.kind === "not_found" ||
          (outcome.kind === "skipped" && outcome.reason !== "superseded by a newer poll")
        ) {
          throw new Error(outcome.reason ?? `Sync ${outcome.kind}`);
        }
        const next = nextPollFor(outcome.syncState);
        if (next) await scheduler.schedule([{ incidentId: item.incidentId, at: next }]);
        await poll.db
          .update(backfillItems)
          .set({
            status: outcome.kind === "partial" ? "partial" : "completed",
            lastError: outcome.kind === "partial" ? outcome.reason : null,
            completedAt: new Date()
          })
          .where(and(eq(backfillItems.id, itemId), eq(backfillItems.status, "pending")));
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          await poll.db
            .update(backfillItems)
            .set({ status: "failed", lastError: describeError(error) })
            .where(and(eq(backfillItems.id, itemId), eq(backfillItems.status, "pending")));
        }
        throw error;
      }
    },
    { concurrency: 1 }
  );

  return [days, items];
}
