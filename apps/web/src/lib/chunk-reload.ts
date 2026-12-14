const RELOAD_KEY_PREFIX = "emergenciascr_chunk_reload:";

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.message.startsWith("Failed to fetch dynamically imported module") ||
    error.message.startsWith("error loading dynamically imported module") ||
    error.message.startsWith("Importing a module script failed") ||
    error.message.includes("Loading chunk")
  );
}

export function reloadOnceForChunkError(key: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const storageKey = `${RELOAD_KEY_PREFIX}${key}`;

  try {
    if (window.sessionStorage.getItem(storageKey)) {
      return false;
    }

    window.sessionStorage.setItem(storageKey, "1");
  } catch {
    return false;
  }

  window.location.reload();
  return true;
}

export function registerPreloadErrorHandler(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handlePreloadError = (event: Event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    const key = payload instanceof Error && payload.message ? payload.message : "vite:preloadError";

    if (reloadOnceForChunkError(key)) {
      event.preventDefault();
    }
  };

  window.addEventListener("vite:preloadError", handlePreloadError);

  return () => {
    window.removeEventListener("vite:preloadError", handlePreloadError);
  };
}
