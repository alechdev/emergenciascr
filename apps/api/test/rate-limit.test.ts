import { describe, expect, it, vi } from "vitest";

import {
  createMemoryRateLimitStore,
  createRateLimitMiddleware,
  getClientIp,
  type RateLimitStore
} from "../src/core/rate-limit";
import { createContext } from "./helpers";

function run(middleware: ReturnType<typeof createRateLimitMiddleware>, request: Request) {
  return middleware(createContext(request), async () => new Response("ok", { status: 200 }));
}

function requestFor(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${path}`, { headers });
}

describe("getClientIp", () => {
  it("prefers Cf-Connecting-Ip over the other forwarding headers", () => {
    const request = new Request("http://localhost/", {
      headers: {
        "cf-connecting-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2, 3.3.3.3",
        "x-real-ip": "4.4.4.4"
      }
    });

    expect(getClientIp(request)).toBe("1.1.1.1");
  });

  it("uses the first X-Forwarded-For address", () => {
    const request = new Request("http://localhost/", {
      headers: { "x-forwarded-for": "5.5.5.5, 6.6.6.6" }
    });

    expect(getClientIp(request)).toBe("5.5.5.5");
  });

  it("falls back to X-Real-Ip and then unknown", () => {
    expect(
      getClientIp(new Request("http://localhost/", { headers: { "x-real-ip": "7.7.7.7" } }))
    ).toBe("7.7.7.7");
    expect(getClientIp(new Request("http://localhost/"))).toBe("unknown");
  });
});

describe("rate limit middleware", () => {
  it("keys requests by the resolved client IP with the configured prefix", async () => {
    const keys: string[] = [];
    const store: RateLimitStore = {
      hit(key) {
        keys.push(key);
        return Promise.resolve({ count: 1, resetAt: 1000 });
      }
    };
    const middleware = createRateLimitMiddleware({
      store,
      limit: 10,
      windowSeconds: 60,
      prefix: "custom:",
      now: () => 0
    });

    await run(
      middleware,
      requestFor("/", {
        "cf-connecting-ip": "1.1.1.1",
        "x-forwarded-for": "2.2.2.2"
      })
    );

    expect(keys).toEqual(["custom:1.1.1.1"]);
  });

  it("returns 429 with Retry-After after the limit and resets on the next window", async () => {
    let now = 0;
    const middleware = createRateLimitMiddleware({
      store: createMemoryRateLimitStore(),
      limit: 2,
      windowSeconds: 60,
      now: () => now
    });
    const request = () => requestFor("/api/incidents", { "cf-connecting-ip": "9.9.9.9" });

    const first = await run(middleware, request());
    expect(first.status).toBe(200);
    expect(first.headers.get("ratelimit-limit")).toBe("2");
    expect(first.headers.get("ratelimit-remaining")).toBe("1");
    expect(first.headers.get("ratelimit-reset")).toBe("60");

    const second = await run(middleware, request());
    expect(second.status).toBe(200);
    expect(second.headers.get("ratelimit-remaining")).toBe("0");

    const third = await run(middleware, request());
    const body = await third.json();
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBe("60");
    expect(third.headers.get("ratelimit-remaining")).toBe("0");
    expect(third.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect(body).toMatchObject({
      type: "https://emergenciascr.com/problems/too-many-requests",
      title: "Too Many Requests",
      status: 429,
      instance: "/api/incidents",
      requestId: "test-request"
    });

    now = 60_000;

    const nextWindow = await run(middleware, request());
    expect(nextWindow.status).toBe(200);
    expect(nextWindow.headers.get("ratelimit-remaining")).toBe("1");
  });

  it("skips the health, document and reference paths", async () => {
    const hit = vi.fn<RateLimitStore["hit"]>(() => Promise.resolve({ count: 1, resetAt: 60_000 }));
    const middleware = createRateLimitMiddleware({
      store: { hit },
      limit: 1,
      windowSeconds: 60
    });

    for (const path of ["/api/health", "/api/doc", "/api/reference"]) {
      const response = await run(middleware, requestFor(path));
      expect(response.status).toBe(200);
    }

    expect(hit).not.toHaveBeenCalled();
  });

  it("fails open when the store errors", async () => {
    const errors: unknown[] = [];
    const error = new Error("redis down");
    const middleware = createRateLimitMiddleware({
      store: { hit: () => Promise.reject(error) },
      limit: 1,
      windowSeconds: 60,
      onStoreError: (cause) => errors.push(cause)
    });

    const response = await run(middleware, requestFor("/api/incidents"));

    expect(response.status).toBe(200);
    expect(errors).toEqual([error]);
  });
});
