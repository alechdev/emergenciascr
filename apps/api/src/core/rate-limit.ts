import { context as otelContext, SpanKind, trace, type Tracer } from "@opentelemetry/api";

import { normalizePath, problemResponse, withHeaders, type Middleware } from "./http";
import { endSpan } from "./otel";

export type RateLimitResult = {
  count: number;
  resetAt: number;
};

export interface RateLimitStore {
  readonly backend?: "redis" | "memory";
  hit(key: string, windowMs: number, now: number): Promise<RateLimitResult>;
  close?(): void | Promise<void>;
}

export type RateLimitOptions = {
  store: RateLimitStore;
  limit: number;
  windowSeconds: number;
  prefix?: string;
  bypassPaths?: string[];
  onStoreError?: (error: unknown) => void;
  now?: () => number;
  tracer?: Tracer;
};

export const DEFAULT_RATE_LIMIT_BYPASS_PATHS = ["/api/health", "/api/doc", "/api/reference"];

export function getClientIp(request: Request): string {
  const cfConnectingIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfConnectingIp) return cfConnectingIp;

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

export function createMemoryRateLimitStore(options: { maxKeys?: number } = {}): RateLimitStore {
  const entries = new Map<string, { count: number; resetAt: number }>();
  const maxKeys = options.maxKeys ?? 10_000;

  return {
    backend: "memory",
    hit(key, windowMs, now) {
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const resetAt = windowStart + windowMs;
      const existing = entries.get(key);

      if (!existing || existing.resetAt <= now) {
        entries.set(key, { count: 1, resetAt });
        return Promise.resolve({ count: 1, resetAt });
      }

      existing.count += 1;

      if (entries.size > maxKeys) {
        for (const [entryKey, entry] of entries) {
          if (entry.resetAt <= now) {
            entries.delete(entryKey);
          }
        }
      }

      return Promise.resolve({ count: existing.count, resetAt: existing.resetAt });
    }
  };
}

type RedisClientLike = {
  connect(): Promise<void>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  close(): void;
};

export function createRedisRateLimitStore(options: { url: string }): RateLimitStore {
  let clientPromise: Promise<RedisClientLike> | null = null;

  async function connect(): Promise<RedisClientLike> {
    const { RedisClient } = (await import("bun")) as typeof import("bun");
    const client = new RedisClient(options.url) as unknown as RedisClientLike;
    await client.connect();
    return client;
  }

  async function getClient(): Promise<RedisClientLike> {
    clientPromise ??= connect().catch((error: unknown) => {
      clientPromise = null;
      throw error;
    });

    return clientPromise;
  }

  return {
    backend: "redis",
    async hit(key, windowMs, now) {
      const client = await getClient();
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const redisKey = `${key}:${windowStart}`;
      const count = await client.incr(redisKey);

      if (count === 1) {
        await client.expire(redisKey, Math.max(1, Math.ceil(windowMs / 1000)));
      }

      return { count, resetAt: windowStart + windowMs };
    },
    async close() {
      if (!clientPromise) return;

      const client = await clientPromise.catch(() => null);
      client?.close();
      clientPromise = null;
    }
  };
}

export function createRateLimitMiddleware(options: RateLimitOptions): Middleware {
  const prefix = options.prefix ?? "ratelimit:";
  const windowMs = options.windowSeconds * 1000;
  const bypassPaths = new Set(
    (options.bypassPaths ?? DEFAULT_RATE_LIMIT_BYPASS_PATHS).map(normalizePath)
  );
  const now = options.now ?? Date.now;

  return async (context, next) => {
    if (bypassPaths.has(normalizePath(context.url.pathname))) {
      return next();
    }

    const clientIp = getClientIp(context.request);
    const key = `${prefix}${clientIp}`;
    const currentTime = now();
    const span = options.tracer?.startSpan("rate-limit.check", {
      kind: SpanKind.CLIENT,
      attributes: {
        "db.system": options.store.backend ?? "memory",
        "rate_limit.limit": options.limit
      }
    });

    let result: RateLimitResult;

    try {
      result = span
        ? await otelContext.with(trace.setSpan(otelContext.active(), span), () =>
            options.store.hit(key, windowMs, currentTime)
          )
        : await options.store.hit(key, windowMs, currentTime);
    } catch (error) {
      if (span) endSpan(span, error);
      options.onStoreError?.(error);
      return next();
    }

    const remaining = Math.max(0, options.limit - result.count);
    const resetSeconds = Math.max(0, Math.ceil((result.resetAt - currentTime) / 1000));
    const headers: Record<string, string> = {
      "RateLimit-Limit": String(options.limit),
      "RateLimit-Remaining": String(remaining),
      "RateLimit-Reset": String(resetSeconds)
    };

    context.rateLimitRemaining = remaining;

    if (span) {
      span.setAttributes({
        "rate_limit.allowed": result.count <= options.limit,
        "rate_limit.remaining": remaining
      });
      span.end();
    }

    if (result.count > options.limit) {
      return problemResponse(context, {
        status: 429,
        headers: {
          ...headers,
          "Retry-After": String(Math.max(1, resetSeconds))
        }
      });
    }

    return withHeaders(await next(), headers);
  };
}
