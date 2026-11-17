import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { withIncidentLease } from "@/lib/incident-lease";

const url = process.env.TEST_REDIS_URL;
describe.skipIf(!url)("incident leases", () => {
  let redis: Redis;
  beforeAll(() => {
    redis = new Redis(url!);
  });
  afterAll(async () => {
    await redis.quit();
  });

  test("serializes work for one incident but allows another incident to run", async () => {
    let finish!: () => void;
    let secondStarted = false;
    const running = withIncidentLease(
      redis,
      1900991,
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    while (!finish) await new Promise((resolve) => setTimeout(resolve, 5));
    const waiting = withIncidentLease(redis, 1900991, async () => {
      secondStarted = true;
    });
    await withIncidentLease(redis, 1900992, async () => {});
    expect(secondStarted).toBe(false);
    finish();
    await running;
    await waiting;
    expect(secondStarted).toBe(true);
  });
});
