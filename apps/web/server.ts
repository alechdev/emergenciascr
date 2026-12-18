import { instrumentPgPool, type QueryablePool } from "@emergenciascr/otel/pg";
import { initOtel } from "@emergenciascr/otel/sdk";
import { extname, join, normalize, sep } from "node:path";
import { Pool } from "pg";

import startServer from "./dist/server/server.js";
import packageJson from "./package.json";

const BASE_PATH = "";
const PORT = Number(process.env.PORT ?? 3000);

const startFetch =
  ("fetch" in startServer && typeof startServer.fetch === "function"
    ? startServer.fetch
    : undefined) ??
  ("default" in startServer &&
  typeof startServer.default === "object" &&
  startServer.default !== null &&
  "fetch" in startServer.default &&
  typeof startServer.default.fetch === "function"
    ? startServer.default.fetch
    : undefined);

if (!startFetch) {
  throw new Error("Missing fetch handler in dist/server/server.js");
}

const otel = initOtel({
  serviceName: process.env.OTEL_SERVICE_NAME || "emergenciascr-web",
  serviceVersion: packageJson.version,
  environment: process.env.NODE_ENV || "development",
  endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT
});

if (otel.tracer) {
  instrumentPgPool(Pool.prototype as unknown as QueryablePool, otel.tracer);
}

const clientRoot = normalize(join(import.meta.dir, "dist", "client"));
const clientRootWithSep = clientRoot.endsWith(sep) ? clientRoot : `${clientRoot}${sep}`;

function normalizeBasePathRequest(request: Request): Request {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return request;
  }

  const url = new URL(request.url);

  // TanStack Start canonicalizes the base path root to `BASE_PATH/`.
  // Serve the bare base path as that same document to avoid an external redirect hop.
  if (url.pathname !== BASE_PATH) {
    return request;
  }

  url.pathname = `${BASE_PATH}/`;
  return new Request(url.toString(), request);
}

function toStaticRelativePath(pathname: string): string | null {
  let relativePath = pathname;

  if (relativePath.startsWith(`${BASE_PATH}/`)) {
    relativePath = relativePath.slice(BASE_PATH.length + 1);
  } else if (relativePath.startsWith("/")) {
    relativePath = relativePath.slice(1);
  }

  if (!relativePath || !extname(relativePath)) {
    return null;
  }

  return relativePath;
}

function resolveStaticFilePath(pathname: string): string | null {
  const relativePath = toStaticRelativePath(pathname);

  if (!relativePath) {
    return null;
  }

  const filePath = normalize(join(clientRoot, relativePath));

  if (!(filePath === clientRoot || filePath.startsWith(clientRootWithSep))) {
    return null;
  }

  return filePath;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://api.mapbox.com https://u.emergenciascr.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://api.mapbox.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com https://u.emergenciascr.com https://cloudflareinsights.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'"
].join("; ");

function setSecurityHeaders(headers: Headers): void {
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");

  const contentType = headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  }
}

function applySecurityHeaders(response: Response): Response {
  try {
    setSecurityHeaders(response.headers);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    setSecurityHeaders(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
}

const server = Bun.serve({
  port: PORT,
  async fetch(request) {
    const normalizedRequest = normalizeBasePathRequest(request);
    const url = new URL(normalizedRequest.url);

    // Static assets are served before TanStack Start, so they never create spans.
    const staticFilePath = resolveStaticFilePath(url.pathname);

    if (staticFilePath) {
      const file = Bun.file(staticFilePath);

      if (await file.exists()) {
        const headers = new Headers();

        if (url.pathname.includes("/assets/") || url.pathname.startsWith("/fonts/")) {
          headers.set("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          headers.set("Cache-Control", "public, max-age=3600");
        }

        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(file, { headers });
      }

      // Stale hashed build assets from an older deploy should fail fast as 404
      // instead of falling through to TanStack Start SSR.
      if (url.pathname.includes("/assets/")) {
        return new Response("Not Found", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });
      }
    }

    try {
      const response = await startFetch(normalizedRequest);
      return applySecurityHeaders(response);
    } catch (error) {
      console.error("Unhandled frontend request error", {
        path: url.pathname,
        method: request.method,
        error
      });

      return new Response("Internal Server Error", {
        status: 500,
        headers: {
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
    }
  }
});

console.log(`web listening on http://0.0.0.0:${PORT}`);

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  try {
    await server.stop();
    await otel.shutdown();
    console.log(`web stopped (${signal})`);
    process.exit(0);
  } catch (error) {
    console.error("Unhandled frontend shutdown error", { signal, error });
    process.exit(1);
  }
}

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection", reason);
});

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
