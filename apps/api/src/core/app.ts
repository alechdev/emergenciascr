import { createCompressionMiddleware } from "./compress";
import { createCorsMiddleware } from "./cors";
import {
  errorPayload,
  jsonResponse,
  normalizePath,
  parseQuery,
  problemResponse,
  requestIdFor,
  validationErrorResponse,
  withHeaders,
  type ApiContext,
  type Middleware
} from "./http";
import { createLogMiddleware, type RequestLogSink } from "./log";
import {
  buildOpenApiDocument,
  renderReferenceHtml,
  type OpenApiConfig,
  type OpenApiDocument
} from "./openapi";
import { createOtel, type OtelOptions } from "./otel";
import {
  createMemoryRateLimitStore,
  createRateLimitMiddleware,
  getClientIp,
  type RateLimitStore
} from "./rate-limit";

import type { RouteContext, RouteDefinition } from "./route";
import type { Tracer } from "@opentelemetry/api";

const DOCUMENT_PATH = "/api/doc";
const REFERENCE_PATH = "/api/reference";

export type ApiAppConfig = {
  port: number;
  corsOrigin: string;
  rateLimit: {
    limit: number;
    windowSeconds: number;
    prefix?: string;
    store?: RateLimitStore;
    bypassPaths?: string[];
    onStoreError?: (error: unknown) => void;
  };
  otel: OtelOptions;
  docs: OpenApiConfig;
  logger?: RequestLogSink;
};

export type ApiApp = {
  fetch: (request: Request) => Promise<Response>;
  listen: (options?: { port?: number; hostname?: string }) => ReturnType<typeof Bun.serve>;
  routes: readonly RouteDefinition[];
  getOpenApiDocument: () => OpenApiDocument;
  telemetry: { tracer: Tracer | null };
  close: () => Promise<void>;
};

type CompiledRoute = {
  route: RouteDefinition;
  segments: string[];
};

function compileRoutes(routes: readonly RouteDefinition[]): CompiledRoute[] {
  return routes.map((route) => ({
    route,
    segments: route.path.split("/").filter(Boolean)
  }));
}

function decodePath(pathname: string): string[] | null {
  try {
    return pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return null;
  }
}

function matchRoutes(
  compiled: readonly CompiledRoute[],
  pathSegments: readonly string[]
): Array<{ route: RouteDefinition; params: Record<string, string> }> {
  const matches: Array<{ route: RouteDefinition; params: Record<string, string> }> = [];

  for (const { route, segments } of compiled) {
    if (segments.length !== pathSegments.length) continue;

    const params: Record<string, string> = {};
    let matched = true;

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index] as string;
      const value = pathSegments[index] as string;

      if (segment.startsWith(":")) {
        params[segment.slice(1)] = value;
        continue;
      }

      if (segment !== value) {
        matched = false;
        break;
      }
    }

    if (matched) {
      matches.push({ route, params });
    }
  }

  return matches;
}

function allowedMethods(routes: readonly RouteDefinition[]): string[] {
  const methods = new Set<string>();

  for (const route of routes) {
    methods.add(route.method);
    if (route.method === "GET") methods.add("HEAD");
  }

  return Array.from(methods);
}

function withRouteHeaders(response: Response, route: RouteDefinition): Response {
  if (!route.headers) return response;
  return withHeaders(response, route.headers);
}

export function createApiApp(options: {
  routes: readonly RouteDefinition[];
  config: ApiAppConfig;
}): ApiApp {
  const { routes, config } = options;
  const compiled = compileRoutes(routes);
  const document = buildOpenApiDocument(routes, config.docs);
  const referenceHtml = renderReferenceHtml(config.docs);
  const rateLimitStore = config.rateLimit.store ?? createMemoryRateLimitStore();

  const otel = createOtel(config.otel);
  const log = createLogMiddleware({ sink: config.logger });
  const cors = createCorsMiddleware({ origin: config.corsOrigin });
  const rateLimit = createRateLimitMiddleware({
    store: rateLimitStore,
    limit: config.rateLimit.limit,
    windowSeconds: config.rateLimit.windowSeconds,
    prefix: config.rateLimit.prefix,
    bypassPaths: config.rateLimit.bypassPaths,
    tracer: otel.tracer ?? undefined,
    onStoreError:
      config.rateLimit.onStoreError ??
      ((error) => {
        console.warn(
          JSON.stringify({
            level: "warn",
            message: "Rate limit store unavailable, failing open.",
            error: errorPayload(error)?.message
          })
        );
      })
  });
  const compression = createCompressionMiddleware({ tracer: otel.tracer ?? undefined });

  const pipeline: Middleware[] = [otel.middleware, log, cors, rateLimit, compression];

  const handleRoute = async (
    context: ApiContext,
    routesToMatch: readonly CompiledRoute[]
  ): Promise<Response> => {
    const pathSegments = decodePath(context.url.pathname);

    if (!pathSegments) {
      return problemResponse(context, {
        status: 400,
        detail: "The request path is not valid."
      });
    }

    const candidates = matchRoutes(routesToMatch, pathSegments);

    if (candidates.length === 0) {
      return problemResponse(context, { status: 404 });
    }

    const method = context.request.method === "HEAD" ? "GET" : context.request.method;
    const matched = candidates.find(({ route }) => route.method === method);

    if (!matched) {
      return problemResponse(context, {
        status: 405,
        headers: {
          Allow: allowedMethods(candidates.map(({ route }) => route)).join(", "),
          ...candidates[0]?.route.headers
        }
      });
    }

    context.route = {
      path: matched.route.path,
      method: matched.route.method,
      hidden: matched.route.hidden
    };

    let params: Record<string, unknown> = matched.params;

    if (matched.route.params) {
      const parsed = matched.route.params.safeParse(matched.params);

      if (!parsed.success) {
        return withRouteHeaders(validationErrorResponse(parsed.error, context), matched.route);
      }

      params = parsed.data as Record<string, unknown>;
    }

    let query: Record<string, unknown> = parseQuery(context.url.searchParams);

    if (matched.route.query) {
      const parsed = matched.route.query.safeParse(query);

      if (!parsed.success) {
        return withRouteHeaders(validationErrorResponse(parsed.error, context), matched.route);
      }

      query = parsed.data as Record<string, unknown>;
    }

    const routeContext: RouteContext = {
      ...context,
      params,
      query,
      json: jsonResponse
    };

    let response: Response;

    try {
      response = await matched.route.handler(routeContext);
    } catch (error) {
      context.error = error;
      response = problemResponse(context, { status: 500 });
    }

    response = withRouteHeaders(response, matched.route);

    if (matched.route.cacheControl && !response.headers.has("cache-control")) {
      response = withHeaders(response, { "Cache-Control": matched.route.cacheControl });
    }

    return response;
  };

  const handle = async (context: ApiContext): Promise<Response> => {
    const path = normalizePath(context.url.pathname);
    const isRead = context.request.method === "GET" || context.request.method === "HEAD";

    if (isRead && path === DOCUMENT_PATH) {
      return jsonResponse(document, {
        headers: { "Cache-Control": "public, max-age=60, s-maxage=300" }
      });
    }

    if (isRead && path === REFERENCE_PATH) {
      return new Response(referenceHtml, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=60, s-maxage=300"
        }
      });
    }

    if (isRead && path === "/api") {
      return new Response(null, { status: 302, headers: { Location: REFERENCE_PATH } });
    }

    return handleRoute(context, compiled);
  };

  const runPipeline = async (context: ApiContext): Promise<Response> => {
    const dispatch = async (index: number): Promise<Response> => {
      const middleware = pipeline[index];

      if (!middleware) {
        return handle(context);
      }

      return middleware(context, () => dispatch(index + 1));
    };

    return dispatch(0);
  };

  const fetchHandler = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const context: ApiContext = {
      request,
      url,
      requestId: requestIdFor(request),
      clientIp: getClientIp(request)
    };
    const response = await runPipeline(context);

    if (request.method === "HEAD") {
      return new Response(null, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers
      });
    }

    return response;
  };

  return {
    fetch: fetchHandler,
    listen: (listenOptions = {}) =>
      Bun.serve({
        port: listenOptions.port ?? config.port,
        hostname: listenOptions.hostname ?? "0.0.0.0",
        fetch: (request) => fetchHandler(request)
      }),
    routes,
    getOpenApiDocument: () => document,
    telemetry: { tracer: otel.tracer },
    close: async () => {
      await otel.shutdown();
      await rateLimitStore.close?.();
    }
  };
}
