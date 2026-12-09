import type { z } from "zod";

export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

export type ApiContext = {
  request: Request;
  url: URL;
  requestId: string;
  clientIp: string;
  route?: { path: string; method: HttpMethod; hidden?: boolean };
  rateLimitRemaining?: number;
  traceId?: string;
  spanId?: string;
  error?: unknown;
};

export type Middleware = (context: ApiContext, next: () => Promise<Response>) => Promise<Response>;

export type ProblemError = {
  field: string;
  code: string;
  message: string;
};

export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  requestId: string;
  errors?: ProblemError[];
};

export type ProblemContext = Pick<ApiContext, "url" | "requestId">;

export type ProblemResponseOptions = {
  status: number;
  detail?: string;
  errors?: ProblemError[];
  headers?: HeadersInit;
};

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);
const PROBLEM_TYPE_BASE = "https://emergenciascr.com/problems";

const PROBLEM_INFO: Record<number, { slug: string; title: string; detail: string }> = {
  400: {
    slug: "bad-request",
    title: "Bad Request",
    detail: "The request could not be processed."
  },
  404: {
    slug: "not-found",
    title: "Not Found",
    detail: "The requested resource does not exist."
  },
  405: {
    slug: "method-not-allowed",
    title: "Method Not Allowed",
    detail: "The requested method is not allowed for this resource."
  },
  429: {
    slug: "too-many-requests",
    title: "Too Many Requests",
    detail: "Too many requests were sent. Retry later."
  },
  500: {
    slug: "internal-server-error",
    title: "Internal Server Error",
    detail: "An unexpected error occurred."
  }
};

export function withHeaders(response: Response, headers: Record<string, string>): Response {
  const merged = new Headers(response.headers);

  for (const [name, value] of Object.entries(headers)) {
    merged.set(name, value);
  }

  return new Response(NULL_BODY_STATUSES.has(response.status) ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged
  });
}

export function appendVary(headers: Headers, value: string): void {
  const current = headers.get("vary");

  if (!current) {
    headers.set("Vary", value);
    return;
  }

  const values = current.split(",").map((item) => item.trim().toLowerCase());

  if (!values.includes(value.toLowerCase())) {
    headers.set("Vary", `${current}, ${value}`);
  }
}

export function jsonResponse(body: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);

  if (!headers.has("content-type")) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }

  return new Response(JSON.stringify(body), { ...init, headers });
}

export function problemResponse(
  context: ProblemContext,
  options: ProblemResponseOptions
): Response {
  const info = PROBLEM_INFO[options.status] ?? {
    slug: "error",
    title: "Error",
    detail: "The request could not be completed."
  };
  const body: ProblemDetails = {
    type: `${PROBLEM_TYPE_BASE}/${info.slug}`,
    title: info.title,
    status: options.status,
    detail: options.detail ?? info.detail,
    instance: context.url.pathname || "/",
    requestId: context.requestId
  };

  if (options.status === 400 && options.errors && options.errors.length > 0) {
    body.errors = options.errors;
  }

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/problem+json; charset=utf-8");

  if (!headers.has("cache-control")) {
    headers.set("Cache-Control", "no-store");
  }

  return new Response(JSON.stringify(body), { status: options.status, headers });
}

export function validationErrorResponse(error: z.ZodError, context: ProblemContext): Response {
  return problemResponse(context, {
    status: 400,
    detail: "The request contains one or more invalid parameters.",
    errors: error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.map(String).join(".") : "request",
      code: issue.code,
      message: issue.message
    }))
  });
}

export function buildCacheControlHeader(
  sMaxAgeSeconds: number,
  options?: { browserMaxAgeSeconds?: number; swrSeconds?: number | null }
): string {
  const defaultBrowserMaxAge = sMaxAgeSeconds <= 60 ? Math.min(sMaxAgeSeconds, 30) : 60;
  const browserMaxAge = options?.browserMaxAgeSeconds ?? defaultBrowserMaxAge;
  const swr = options?.swrSeconds === undefined ? sMaxAgeSeconds : options.swrSeconds;
  const directives = [`public`, `max-age=${browserMaxAge}`, `s-maxage=${sMaxAgeSeconds}`];

  if (swr !== null) {
    directives.push(`stale-while-revalidate=${swr}`);
  }

  return directives.join(", ");
}

export function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.replace(/\/+$/, "");
  }
  return pathname;
}

export function requestIdFor(request: Request): string {
  const incoming = request.headers.get("x-request-id")?.trim();

  if (incoming && incoming.length <= 128 && /^[\w.:-]+$/.test(incoming)) {
    return incoming;
  }

  return crypto.randomUUID();
}

export function parseQuery(searchParams: URLSearchParams): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};

  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key);
    query[key] = values.length === 1 ? (values[0] as string) : values;
  }

  return query;
}

export function numberFromQueryValue(value: string | null | undefined): number | undefined {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function errorPayload(error: unknown): { message: string; stack?: string } | null {
  if (error === undefined || error === null) return null;

  if (error instanceof Error) {
    return {
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {})
    };
  }

  if (typeof error === "string") {
    return { message: error };
  }

  try {
    return { message: JSON.stringify(error) };
  } catch {
    return { message: String(error) };
  }
}
