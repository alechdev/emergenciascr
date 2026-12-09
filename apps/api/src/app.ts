import { createApiApp } from "./core/app";
import { createMemoryRateLimitStore, createRedisRateLimitStore } from "./core/rate-limit";
import { env } from "./env";
import { routes } from "./routes";

const rateLimitStore = env.REDIS_URL
  ? createRedisRateLimitStore({ url: env.REDIS_URL })
  : createMemoryRateLimitStore();

export const app = createApiApp({
  routes,
  config: {
    port: env.PORT,
    corsOrigin: env.CORS_ORIGIN,
    rateLimit: {
      limit: env.RATE_LIMIT_MAX,
      windowSeconds: env.RATE_LIMIT_WINDOW_SECONDS,
      prefix: env.RATE_LIMIT_PREFIX,
      store: rateLimitStore
    },
    otel: {
      serviceName: env.OTEL_SERVICE_NAME,
      environment: env.NODE_ENV,
      endpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT
    },
    docs: {
      title: "Emergencias CR API",
      description:
        "Public API for incidents, stations and incident types from Bomberos de Costa Rica.",
      version: "1.0.0",
      servers: [{ url: "/", description: "Emergencias CR API" }],
      referenceTitle: "Emergencias CR API Reference",
      siteName: "Emergencias CR"
    }
  }
});

export default app;
