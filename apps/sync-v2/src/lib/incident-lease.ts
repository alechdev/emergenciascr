import { randomUUID } from "node:crypto";

import type Redis from "ioredis";

const LEASE_MS = 120_000;
const RENEW_MS = 30_000;
const RENEW = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`;
const RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

/** Keep live polls and backfills for the same incident from fetching at the same time. */
export async function withIncidentLease<T>(
  redis: Redis,
  incidentId: number,
  work: () => Promise<T>
): Promise<T> {
  const key = `sigae:incident-lock:${incidentId}`;
  const token = randomUUID();
  while ((await redis.set(key, token, "PX", LEASE_MS, "NX")) !== "OK") {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  let renewing = false;
  const timer = setInterval(() => {
    if (renewing) return;
    renewing = true;
    void redis
      .eval(RENEW, 1, key, token, LEASE_MS)
      .catch(() => {})
      .finally(() => {
        renewing = false;
      });
  }, RENEW_MS);
  timer.unref();
  try {
    return await work();
  } finally {
    clearInterval(timer);
    await redis.eval(RELEASE, 1, key, token);
  }
}
