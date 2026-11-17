import { eq } from "@bomberoscr/db/operators";
import { backfillDays, backfillRuns } from "@bomberoscr/db/schema";
import { completeBackfillDay } from "@bomberoscr/sync-domain/backfill";

import type { Database } from "@bomberoscr/db/client";
import type { SigaeClient } from "@bomberoscr/sigae/client";

export interface BackfillDiscoveryDeps {
  db: Database;
  sigae: Pick<SigaeClient, "getIncidentsBetween">;
}

/** Discover one Costa Rica calendar day and commit the resulting IDs before scheduling them. */
export async function discoverBackfillDay(deps: BackfillDiscoveryDeps, dayId: number) {
  const [row] = await deps.db
    .select({ day: backfillDays.day, status: backfillDays.status, runStatus: backfillRuns.status })
    .from(backfillDays)
    .innerJoin(backfillRuns, eq(backfillDays.runId, backfillRuns.id))
    .where(eq(backfillDays.id, dayId));
  if (!row) throw new Error("Backfill day does not exist");
  if (
    (row.status !== "pending" && row.status !== "running") ||
    (row.runStatus !== "pending" && row.runStatus !== "running")
  ) {
    return { skipped: true, discovered: 0 };
  }

  // Noon in Costa Rica is the same calendar date in every process time zone.
  const date = new Date(`${row.day}T12:00:00-06:00`);
  const result = await deps.sigae.getIncidentsBetween({ from: date, to: date });
  if (result.isErr()) throw result.error;
  if (result.value.kind === "upstream_error") {
    throw new Error(`SIGAE discovery failed (code ${result.value.code})`);
  }
  // SIGAE reports an empty day as not_found.
  const ids =
    result.value.kind === "ok"
      ? result.value.data.items.map((incident) => incident.idBoletaIncidente)
      : [];
  const completed = await completeBackfillDay(deps.db, dayId, ids);
  return { skipped: !completed, discovered: completed ? new Set(ids).size : 0 };
}
