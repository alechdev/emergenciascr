import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";

export const ONE_MINUTE_SECONDS = 60;

// Only set Cache-Control on RPC replies; SSR document responses depend on the theme cookie.
function isServerFunctionRequest(): boolean {
  return getRequestHeader("x-tsr-serverFn") === "true";
}

export function setServerFnCacheControl(ttlSeconds: number, swrSeconds: number = ttlSeconds): void {
  if (!isServerFunctionRequest()) {
    return;
  }

  setResponseHeader(
    "Cache-Control",
    `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}, stale-while-revalidate=${swrSeconds}`
  );
}
