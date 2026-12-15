import type Redis from "ioredis";

export interface QuotaCheckResult {
  allowed: boolean;
  count: number;
  limit: number;
}

export interface DailyQuotaLimiter {
  tryConsume(): Promise<QuotaCheckResult>;
}

const KEY_TTL_SECONDS = 48 * 60 * 60;

/** YYYY-MM-DD in Costa Rica time (UTC-6, no DST). */
function costaRicaDateKey(now: Date): string {
  const crTime = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  return crTime.toISOString().slice(0, 10);
}

export function createRedisDailyQuotaLimiter(
  redis: Redis,
  options: {
    limit: number;
    keyPrefix?: string;
    now?: () => Date;
  }
): DailyQuotaLimiter {
  const prefix = options.keyPrefix ?? "geocoding:google:daily";
  const now = options.now ?? (() => new Date());

  return {
    async tryConsume(): Promise<QuotaCheckResult> {
      if (options.limit <= 0) {
        return { allowed: false, count: 0, limit: options.limit };
      }
      const key = `${prefix}:${costaRicaDateKey(now())}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, KEY_TTL_SECONDS);
      }
      if (count > options.limit) {
        return { allowed: false, count, limit: options.limit };
      }
      return { allowed: true, count, limit: options.limit };
    }
  };
}

export function createMemoryDailyQuotaLimiter(limit: number): DailyQuotaLimiter {
  let count = 0;
  return {
    async tryConsume(): Promise<QuotaCheckResult> {
      if (limit <= 0 || count >= limit) {
        return { allowed: false, count, limit };
      }
      count += 1;
      return { allowed: true, count, limit };
    }
  };
}
