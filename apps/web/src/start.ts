import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createStart } from "@tanstack/react-start";

import {
  otelRequestMiddleware,
  otelServerFnMiddleware
} from "@/features/shared/server/otel-middleware";
import { appVersionRequestMiddleware } from "@/features/shared/server/version-middleware";
import { routeTree } from "@/routeTree.gen";

export type WebRouteKind = "page" | "server_fn" | "media" | "sitemap" | "other";

export type WebRoute = {
  route: string;
  kind: WebRouteKind;
};

const routeMatcher = createRouter({
  routeTree,
  context: { queryClient: new QueryClient() }
});

function normalizeRoute(route: string): string {
  return route.length > 1 ? route.replace(/\/+$/, "") : route;
}

export function resolveWebRoute(pathname: string): WebRoute {
  if (pathname === "/_serverFn" || pathname.startsWith("/_serverFn/")) {
    return { route: "/_serverFn", kind: "server_fn" };
  }

  const [, routeParams, foundRoute] = routeMatcher.getMatchedRoutes(pathname);

  if (!foundRoute || routeParams["**"] !== undefined) {
    return { route: "/*", kind: "other" };
  }

  const route = normalizeRoute(foundRoute.fullPath);

  if (route.startsWith("/media/")) return { route, kind: "media" };
  if (route.startsWith("/sitemap")) return { route, kind: "sitemap" };
  if (foundRoute.options.component) return { route, kind: "page" };

  return { route, kind: "other" };
}

export const startInstance = createStart(() => ({
  requestMiddleware: [appVersionRequestMiddleware, otelRequestMiddleware],
  functionMiddleware: [otelServerFnMiddleware]
}));
