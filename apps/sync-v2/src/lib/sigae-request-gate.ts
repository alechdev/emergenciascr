import { randomUUID } from "node:crypto";

import type { SigaeRequestGate } from "@bomberoscr/sigae/client";
import type Redis from "ioredis";

/**
 * Admission is atomic across processes. Redis' clock, rather than the local process clock,
 * determines both the sliding request window and lease expiry.
 */
const ADMIT = `
local now = redis.call('TIME')
local ms = now[1] * 1000 + math.floor(now[2] / 1000)
local id, lane = ARGV[1], ARGV[2]
local window, rate, concurrency, lease = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5]), tonumber(ARGV[6])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ms - window)
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ms)
redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', ms)
if lane == 'live' then
  redis.call('ZADD', KEYS[3], ms + 5000, id)
  redis.call('PEXPIRE', KEYS[3], 10000)
end
local waitingLive = redis.call('ZCARD', KEYS[3])
local running = redis.call('ZCARD', KEYS[2])
local count = redis.call('ZCARD', KEYS[1])
local allowed = count < rate and running < concurrency and redis.call('PTTL', KEYS[4]) < 0
-- Keep one in-flight slot for live work and don't grant background work while live waits.
if lane == 'background' and (waitingLive > 0 or running >= concurrency - 1) then allowed = false end
if not allowed then return 0 end
redis.call('ZREM', KEYS[3], id)
redis.call('ZADD', KEYS[1], ms, id)
redis.call('ZADD', KEYS[2], ms + lease, id)
redis.call('PEXPIRE', KEYS[1], window + lease)
redis.call('PEXPIRE', KEYS[2], lease * 2)
redis.call('PEXPIRE', KEYS[3], 10000)
return 1
`;

export interface RequestGateOptions {
  requests: number;
  windowMs: number;
  concurrency: number;
  lane: "live" | "background";
  /** All clients targeting the same SIGAE service must use the same prefix and limits. */
  prefix?: string;
}

export function createSigaeRequestGate(
  redis: Redis,
  options: RequestGateOptions
): SigaeRequestGate {
  const { requests, windowMs, concurrency, lane } = options;
  if (
    ![requests, windowMs, concurrency].every(Number.isSafeInteger) ||
    requests < 1 ||
    windowMs < 1 ||
    concurrency < 2
  ) {
    throw new Error("SIGAE request gate requires positive limits and concurrency of at least two");
  }
  const prefix = options.prefix ?? "sigae:request-gate";
  const keys = [
    `${prefix}:requests`,
    `${prefix}:leases`,
    `${prefix}:live-waiters`,
    `${prefix}:cooldown`
  ];

  return {
    async onResponse(status, retryAfterMs) {
      if (status !== 429) return;
      const cooldown = Math.max(1000, retryAfterMs ?? 5000);
      await redis.eval(
        `
        local current = redis.call('PTTL', KEYS[1])
        if current < tonumber(ARGV[1]) then redis.call('SET', KEYS[1], '1', 'PX', ARGV[1]) end
      `,
        1,
        keys[3]!,
        cooldown
      );
    },
    async acquire(signal, requestTimeoutMs = 15_000) {
      const id = randomUUID();
      // A lease lasts beyond the HTTP deadline even if the process dies before releasing it.
      const leaseMs = Math.max(60_000, requestTimeoutMs + 60_000);
      try {
        while (true) {
          signal?.throwIfAborted();
          const admitted = await redis.eval(
            ADMIT,
            keys.length,
            ...keys,
            id,
            lane,
            windowMs,
            requests,
            concurrency,
            leaseMs
          );
          if (admitted === 1) {
            if (signal?.aborted) {
              await redis.zrem(keys[1]!, id);
              signal.throwIfAborted();
            }
            let released = false;
            return async () => {
              if (released) return;
              released = true;
              await redis.zrem(keys[1]!, id);
            };
          }
          await waitForRetry(signal);
        }
      } finally {
        if (lane === "live") await redis.zrem(keys[2]!, id);
      }
    }
  };
}

function waitForRetry(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, 100);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}
