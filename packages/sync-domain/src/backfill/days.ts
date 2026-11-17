/** Inclusive ISO calendar days, independent of the process time zone. */
export function backfillDays(from: string, to: string): string[] {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start > end) throw new RangeError("Backfill start must not be after its end");
  if ((end - start) / 86_400_000 > 36_600) {
    throw new RangeError("Backfill ranges may not exceed 36,601 days");
  }
  const days: string[] = [];
  for (let time = start; time <= end; time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

function parseDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    throw new RangeError("Backfill date must be a valid YYYY-MM-DD date");
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new RangeError("Backfill date must be a valid YYYY-MM-DD date");
  }
  return time;
}
