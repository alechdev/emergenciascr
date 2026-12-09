import { appendVary, withHeaders, type Middleware } from "./http";

const DEFAULT_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD";
const DEFAULT_ALLOWED_HEADERS = "Content-Type, Authorization";
const DEFAULT_EXPOSED_HEADERS =
  "RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After, X-Request-Id, Deprecation, Link";

function isOriginAllowed(origin: string, allowed: string[]): boolean {
  return allowed.includes("*") || allowed.includes(origin);
}

export function createCorsMiddleware(
  options: {
    origin?: string;
    methods?: string;
    allowedHeaders?: string;
    exposedHeaders?: string;
    maxAgeSeconds?: number;
  } = {}
): Middleware {
  const allowedOrigins = (options.origin ?? "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedHeaders = options.allowedHeaders ?? DEFAULT_ALLOWED_HEADERS;
  const exposedHeaders = options.exposedHeaders ?? DEFAULT_EXPOSED_HEADERS;
  const maxAgeSeconds = options.maxAgeSeconds ?? 86_400;

  return async (context, next) => {
    const origin = context.request.headers.get("origin");
    const allowed = origin ? isOriginAllowed(origin, allowedOrigins) : false;
    const allowOrigin = allowedOrigins.includes("*") ? "*" : allowed && origin ? origin : null;

    if (context.request.method === "OPTIONS") {
      const headers = new Headers({
        "Access-Control-Allow-Methods": options.methods ?? DEFAULT_METHODS,
        "Access-Control-Allow-Headers":
          context.request.headers.get("access-control-request-headers") ?? allowedHeaders,
        "Access-Control-Max-Age": String(maxAgeSeconds)
      });

      if (allowOrigin) {
        headers.set("Access-Control-Allow-Origin", allowOrigin);
      }

      appendVary(headers, "Origin");
      appendVary(headers, "Access-Control-Request-Method");
      appendVary(headers, "Access-Control-Request-Headers");

      return new Response(null, { status: 204, headers });
    }

    const response = await next();
    const headers: Record<string, string> = {
      "Access-Control-Expose-Headers": exposedHeaders
    };

    if (allowOrigin) {
      headers["Access-Control-Allow-Origin"] = allowOrigin;
    }

    const withCors = withHeaders(response, headers);

    if (!allowedOrigins.includes("*")) {
      appendVary(withCors.headers, "Origin");
    }

    return withCors;
  };
}
