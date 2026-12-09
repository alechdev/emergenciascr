import { createMiddleware } from "@tanstack/react-start";

export const otelRequestMiddleware = createMiddleware({ type: "request" }).server(
  async ({ request, next }) => {
    const { traceWebRequest } = await import("./otel-server");

    return traceWebRequest(request, async () => next());
  }
);

export const otelServerFnMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next, method, serverFnMeta }) => {
    const { serverFnMode, traceServerFn } = await import("./otel-server");

    return traceServerFn({
      call: next,
      method,
      mode: serverFnMode(),
      serverFnMeta
    });
  }
);
