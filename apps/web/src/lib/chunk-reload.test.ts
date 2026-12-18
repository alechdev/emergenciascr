import { afterEach, describe, expect, it, vi } from "vitest";

import { APP_VERSION_HEADER } from "./app-version";
import {
  isChunkLoadError,
  registerPreloadErrorHandler,
  registerVersionSkewHandler,
  reloadOnceForChunkError
} from "./chunk-reload";

function createMockWindow() {
  const storage = new Map<string, string>();
  const listeners = new Map<string, Set<EventListener>>();
  const reload = vi.fn();
  const fetchMock = vi.fn();

  const mockWindow = {
    location: { origin: "https://emergenciascr.com", reload },
    fetch: fetchMock,
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      }
    },
    addEventListener: (type: string, listener: EventListener) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener);
    },
    dispatch: (type: string, event: Event) => {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    }
  };

  return { mockWindow, reload, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isChunkLoadError", () => {
  it("matches browser dynamic import and chunk load errors", () => {
    expect(
      isChunkLoadError(
        new Error("Failed to fetch dynamically imported module: https://example.com/assets/a.js")
      )
    ).toBe(true);
    expect(isChunkLoadError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true);
  });

  it("ignores unrelated errors", () => {
    expect(isChunkLoadError(new Error("Network timeout"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe("reloadOnceForChunkError", () => {
  it("reloads once per error key and prevents loops on repeat calls", () => {
    const { mockWindow, reload } = createMockWindow();
    vi.stubGlobal("window", mockWindow);

    expect(reloadOnceForChunkError("chunk-a")).toBe(true);
    expect(reloadOnceForChunkError("chunk-a")).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    expect(reloadOnceForChunkError("chunk-b")).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("registerPreloadErrorHandler", () => {
  it("prevents default and reloads once on vite:preloadError", () => {
    const { mockWindow, reload } = createMockWindow();
    vi.stubGlobal("window", mockWindow);

    const unregister = registerPreloadErrorHandler();

    const firstEvent = Object.assign(new Event("vite:preloadError", { cancelable: true }), {
      payload: new Error("Failed to fetch dynamically imported module: /assets/old.js")
    });
    mockWindow.dispatch("vite:preloadError", firstEvent);

    expect(firstEvent.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    const secondEvent = Object.assign(new Event("vite:preloadError", { cancelable: true }), {
      payload: new Error("Failed to fetch dynamically imported module: /assets/old.js")
    });
    mockWindow.dispatch("vite:preloadError", secondEvent);

    expect(secondEvent.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    unregister();
  });
});

describe("registerVersionSkewHandler", () => {
  it("reloads once when a same-origin /_serverFn response has a newer x-app-version", async () => {
    const { mockWindow, reload, fetchMock } = createMockWindow();
    vi.stubGlobal("window", mockWindow);

    const mismatchResponse = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { [APP_VERSION_HEADER]: "0.1.63" }
    });
    fetchMock.mockResolvedValue(mismatchResponse);

    const unregister = registerVersionSkewHandler("0.1.62");

    // First mismatch triggers reload and keeps the promise pending so React doesn't render stale data
    let settled = false;
    void mockWindow.fetch("/_serverFn/getMonthlyIncidents").then(() => {
      settled = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);

    // Repeat mismatch for the same version transition does not loop and resolves normally
    const second = await mockWindow.fetch("/_serverFn/getMonthlyIncidents");
    expect(second).toBe(mismatchResponse);
    expect(reload).toHaveBeenCalledTimes(1);

    unregister();
    expect(mockWindow.fetch).not.toBeUndefined();
  });

  it("ignores matching versions, external URLs, and non-serverFn paths", async () => {
    const { mockWindow, reload, fetchMock } = createMockWindow();
    vi.stubGlobal("window", mockWindow);

    fetchMock.mockResolvedValue(
      new Response("ok", {
        status: 200,
        headers: { [APP_VERSION_HEADER]: "0.1.62" }
      })
    );

    const unregister = registerVersionSkewHandler("0.1.62");

    await mockWindow.fetch("/_serverFn/getMonthlyIncidents");
    expect(reload).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      new Response("ok", {
        status: 200,
        headers: { [APP_VERSION_HEADER]: "0.1.99" }
      })
    );

    await mockWindow.fetch("https://other.example.com/_serverFn/foo");
    await mockWindow.fetch("/media/og");
    expect(reload).not.toHaveBeenCalled();

    unregister();
  });
});
