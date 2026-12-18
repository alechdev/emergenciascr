import { APP_VERSION, APP_VERSION_HEADER } from "@/lib/app-version";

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

function isSameOriginServerFnRequest(input: RequestInfo | URL): boolean {
  if (typeof window === "undefined") return false;
  try {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl, window.location.origin);
    return (
      url.origin === window.location.origin &&
      (url.pathname === "/_serverFn" || url.pathname.startsWith("/_serverFn/"))
    );
  } catch {
    return false;
  }
}

export function registerVersionSkewHandler(clientVersion: string = APP_VERSION): () => void {
  if (typeof window === "undefined" || !clientVersion || clientVersion === "dev") {
    return () => {};
  }

  const originalFetch = window.fetch.bind(window);

  const wrappedFetch: typeof window.fetch = async (input, init) => {
    const response = await originalFetch(input, init);

    if (isSameOriginServerFnRequest(input)) {
      const serverVersion = response.headers.get(APP_VERSION_HEADER)?.trim();
      if (serverVersion && serverVersion !== clientVersion) {
        if (reloadOnceForChunkError(`version-skew:${clientVersion}->${serverVersion}`)) {
          // Hold the promise while the page reloads so React never renders mismatched data
          return new Promise<Response>(() => {});
        }
      }
    }

    return response;
  };

  window.fetch = wrappedFetch;

  return () => {
    if (window.fetch === wrappedFetch) {
      window.fetch = originalFetch;
    }
  };
}
