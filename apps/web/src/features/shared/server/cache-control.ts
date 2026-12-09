import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";

export const ONE_MINUTE_SECONDS = 60;

export function buildCacheControlHeader(
  sMaxAgeSeconds: number,
  swrSeconds: number = sMaxAgeSeconds
): string {
  const browserMaxAge = sMaxAgeSeconds <= 60 ? Math.min(sMaxAgeSeconds, 30) : 60;
  return `public, max-age=${browserMaxAge}, s-maxage=${sMaxAgeSeconds}, stale-while-revalidate=${swrSeconds}`;
}

// Only set Cache-Control on RPC replies; SSR document responses depend on the theme cookie.
function isServerFunctionRequest(): boolean {
  return getRequestHeader("x-tsr-serverFn") === "true";
}

export function setServerFnCacheControl(
  sMaxAgeSeconds: number,
  swrSeconds: number = sMaxAgeSeconds
): void {
  if (!isServerFunctionRequest()) {
    return;
  }

  setResponseHeader("Cache-Control", buildCacheControlHeader(sMaxAgeSeconds, swrSeconds));
}
