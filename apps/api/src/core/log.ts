import { errorPayload, problemResponse, withHeaders, type Middleware } from "./http";

export type RequestLogEntry = {
  timestamp: string;
  requestId: string;
  traceId: string | null;
  spanId: string | null;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  clientIp: string;
  userAgent: string | null;
  rateLimitRemaining: number | null;
  error: { message: string; stack?: string } | null;
};

export type RequestLogSink = (entry: RequestLogEntry) => void;

export function writeLogEntry(entry: RequestLogEntry): void {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

export function createLogMiddleware(options: { sink?: RequestLogSink } = {}): Middleware {
  const sink = options.sink ?? writeLogEntry;

  return async (context, next) => {
    const startedAt = performance.now();
    let response: Response;

    try {
      response = await next();
    } catch (error) {
      context.error = error;
      response = problemResponse(context, { status: 500 });
    }

    response = withHeaders(response, { "X-Request-Id": context.requestId });

    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;

    sink({
      timestamp: new Date().toISOString(),
      requestId: context.requestId,
      traceId: context.traceId ?? null,
      spanId: context.spanId ?? null,
      method: context.request.method,
      path: context.url.pathname,
      status: response.status,
      durationMs,
      clientIp: context.clientIp,
      userAgent: context.request.headers.get("user-agent"),
      rateLimitRemaining: context.rateLimitRemaining ?? null,
      error: errorPayload(context.error)
    });

    return response;
  };
}
