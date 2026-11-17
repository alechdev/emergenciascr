import { backfillDays as daysTable, backfillRuns } from "@bomberoscr/db/schema";

import { backfillDays } from "./days";

import type { Database } from "@bomberoscr/db/client";

/** Create the run and all its calendar days atomically, before scheduling any work. */
export async function createBackfillRun(db: Database, from: string, to: string) {
  const days = backfillDays(from, to);
  return db.transaction(async (tx) => {
    const [run] = await tx.insert(backfillRuns).values({ fromDate: from, toDate: to }).returning();
    if (!run) throw new Error("Backfill run was not created");
    // Keep the number of query parameters bounded for long ranges.
    for (let offset = 0; offset < days.length; offset += 500) {
      await tx
        .insert(daysTable)
        .values(days.slice(offset, offset + 500).map((day) => ({ runId: run.id, day })));
    }
    return run;
  });
}
