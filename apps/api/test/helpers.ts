import { createApiApp, type ApiApp, type ApiAppConfig } from "../src/core/app";

import type { ApiContext } from "../src/core/http";
import type { RouteDefinition } from "../src/core/route";

export function createTestApp(
  routes: readonly RouteDefinition[],
  overrides: Partial<ApiAppConfig> = {}
): ApiApp {
  return createApiApp({
    routes,
    config: {
      port: 0,
      corsOrigin: "*",
      rateLimit: { limit: 100, windowSeconds: 60, ...overrides.rateLimit },
      otel: { serviceName: "api-test", environment: "test" },
      docs: {
        title: "API test",
        description: "API test",
        version: "0.0.0",
        referenceTitle: "Emergencias CR API Reference",
        siteName: "Emergencias CR"
      },
      ...overrides
    }
  });
}

export function createContext(request: Request, overrides: Partial<ApiContext> = {}): ApiContext {
  return {
    request,
    url: new URL(request.url),
    requestId: "test-request",
    clientIp: "127.0.0.1",
    ...overrides
  };
}
