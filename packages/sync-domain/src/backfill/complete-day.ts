import { eq } from "@bomberoscr/db/operators";
import { backfillDays, backfillItems } from "@bomberoscr/db/schema";

import type { Database } from "@bomberoscr/db/client";

/** Atomically save discoveries before marking the day complete. Safe to retry. */
export async function completeBackfillDay(
  db: Database,
  dayId: number,
  incidentIds: readonly number[]
) {
  const ids = [...new Set(incidentIds)];
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647)) {
    throw new RangeError("Invalid incident ID in backfill discovery");
  }
  return db.transaction(async (tx) => {
    const [day] = await tx
      .select()
      .from(backfillDays)
      .where(eq(backfillDays.id, dayId))
      .for("update");
    if (!day) throw new Error("Backfill day does not exist");
    if (day.status === "completed") return false;
    for (let offset = 0; offset < ids.length; offset += 500) {
      await tx
        .insert(backfillItems)
        .values(
          ids.slice(offset, offset + 500).map((incidentId) => ({ runId: day.runId, incidentId }))
        )
        .onConflictDoNothing({ target: [backfillItems.runId, backfillItems.incidentId] });
    }
    await tx
      .update(backfillDays)
      .set({ status: "completed", lastError: null, completedAt: new Date() })
      .where(eq(backfillDays.id, dayId));
    return true;
  });
}
