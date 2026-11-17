import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createSigaeRequestGate } from "@/lib/sigae-request-gate";

const redisUrl = process.env.TEST_REDIS_URL;
const suite = redisUrl ? describe : describe.skip;

suite("SIGAE request gate", () => {
  let redis: Redis;
  const prefix = `test:sigae-gate:${randomUUID()}`;
  beforeAll(() => {
    redis = new Redis(redisUrl!);
  });
  afterAll(async () => {
    await redis.del(`${prefix}:requests`, `${prefix}:leases`, `${prefix}:live-waiters`);
    await redis.quit();
  });

  test("reserves capacity for live requests across clients", async () => {
    const config = { prefix, requests: 20, windowMs: 1000, concurrency: 2 };
    const slow = createSigaeRequestGate(redis, { ...config, lane: "background" });
    const live = createSigaeRequestGate(redis, { ...config, lane: "live" });
    const releaseSlow = await slow.acquire();
    const abort = new AbortController();
    const blockedSlow = slow.acquire(abort.signal);
    const releaseLive = await live.acquire();
    abort.abort();
    await expect(blockedSlow).rejects.toBeDefined();
    await releaseLive();
    await releaseSlow();
  });

  test("shares the rate limit and counts each request", async () => {
    const localPrefix = `${prefix}:rate`;
    const config = {
      prefix: localPrefix,
      requests: 1,
      windowMs: 300,
      concurrency: 2,
      lane: "live" as const
    };
    const first = createSigaeRequestGate(redis, config);
    const second = createSigaeRequestGate(redis, config);
    const release = await first.acquire();
    await release();
    const start = Date.now();
    const releaseNext = await second.acquire();
    expect(Date.now() - start).toBeGreaterThanOrEqual(200);
    await releaseNext();
    await redis.del(
      `${localPrefix}:requests`,
      `${localPrefix}:leases`,
      `${localPrefix}:live-waiters`
    );
  });

  test("admits waiting live requests before background work", async () => {
    const localPrefix = `${prefix}:priority`;
    const config = { prefix: localPrefix, requests: 1, windowMs: 400, concurrency: 2 };
    const live = createSigaeRequestGate(redis, { ...config, lane: "live" });
    const slow = createSigaeRequestGate(redis, { ...config, lane: "background" });
    const releaseInitial = await slow.acquire();
    await releaseInitial();
    const abort = new AbortController();
    let slowAdmitted = false;
    const waitingSlow = slow.acquire(abort.signal).then((release) => {
      slowAdmitted = true;
      return release;
    });
    const releaseLive = await live.acquire();
    expect(slowAdmitted).toBe(false);
    abort.abort();
    await expect(waitingSlow).rejects.toBeDefined();
    await releaseLive();
    await redis.del(
      `${localPrefix}:requests`,
      `${localPrefix}:leases`,
      `${localPrefix}:live-waiters`
    );
  });

  test("shares upstream throttling cooldown across lanes", async () => {
    const localPrefix = `${prefix}:cooldown`;
    const config = { prefix: localPrefix, requests: 20, windowMs: 1000, concurrency: 2 };
    const live = createSigaeRequestGate(redis, { ...config, lane: "live" });
    const slow = createSigaeRequestGate(redis, { ...config, lane: "background" });
    await slow.onResponse?.(429, 1000);
    const abort = new AbortController();
    const waiting = live.acquire(abort.signal);
    setTimeout(() => abort.abort(), 150);
    await expect(waiting).rejects.toBeDefined();
    await redis.del(
      `${localPrefix}:requests`,
      `${localPrefix}:leases`,
      `${localPrefix}:live-waiters`,
      `${localPrefix}:cooldown`
    );
  });
});
