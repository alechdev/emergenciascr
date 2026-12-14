import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isChunkLoadError,
  registerPreloadErrorHandler,
  reloadOnceForChunkError
} from "./chunk-reload";

function createMockWindow() {
  const storage = new Map<string, string>();
  const listeners = new Map<string, Set<EventListener>>();
  const reload = vi.fn();

  const mockWindow = {
    location: { reload },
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

  return { mockWindow, reload };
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
