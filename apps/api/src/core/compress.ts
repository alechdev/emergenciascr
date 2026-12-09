import { SpanKind, type Tracer } from "@opentelemetry/api";
import { brotliCompressSync, gzipSync, constants as zlibConstants } from "node:zlib";

import { appendVary, type Middleware } from "./http";
import { endSpan } from "./otel";

export type CompressionEncoding = "br" | "gzip";

const DEFAULT_THRESHOLD_BYTES = 1024;

const COMPRESSIBLE_EXACT_TYPES = new Set([
  "application/json",
  "application/javascript",
  "application/xml",
  "application/xhtml+xml",
  "application/manifest+json",
  "application/x-www-form-urlencoded",
  "image/svg+xml"
]);

function qualityFor(header: string, token: string): number {
  let wildcard = 0;

  for (const part of header.split(",")) {
    const [rawName, ...rawParams] = part.split(";");
    const name = rawName?.trim().toLowerCase();

    if (!name) continue;

    const qualityParam = rawParams
      .map((param) => param.trim())
      .find((param) => param.startsWith("q="));
    const parsedQuality = qualityParam ? Number(qualityParam.slice(2)) : 1;
    const quality = Number.isFinite(parsedQuality) ? parsedQuality : 0;

    if (name === token) return quality;
    if (name === "*") wildcard = quality;
  }

  return wildcard;
}

export function negotiateEncoding(acceptEncoding: string | null): CompressionEncoding | null {
  if (!acceptEncoding) return null;

  const brotliQuality = qualityFor(acceptEncoding, "br");
  const gzipQuality = qualityFor(acceptEncoding, "gzip");

  if (brotliQuality > 0 && brotliQuality >= gzipQuality) return "br";
  if (gzipQuality > 0) return "gzip";

  return null;
}

export function isCompressibleContentType(contentType: string | null): boolean {
  if (!contentType) return false;

  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();

  if (!mediaType) return false;
  if (mediaType.startsWith("text/")) return true;
  if (mediaType.endsWith("+json") || mediaType.endsWith("+xml")) return true;

  return COMPRESSIBLE_EXACT_TYPES.has(mediaType);
}

function gzip(data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (typeof Bun !== "undefined") {
    return new Uint8Array(Bun.gzipSync(data));
  }

  return new Uint8Array(gzipSync(data));
}

function brotli(data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    brotliCompressSync(data, {
      params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: 4
      }
    })
  );
}

function compressBody(
  data: Uint8Array<ArrayBuffer>,
  encoding: CompressionEncoding
): Uint8Array<ArrayBuffer> {
  return encoding === "br" ? brotli(data) : gzip(data);
}

export function createCompressionMiddleware(
  options: {
    thresholdBytes?: number;
    tracer?: Tracer;
  } = {}
): Middleware {
  const thresholdBytes = options.thresholdBytes ?? DEFAULT_THRESHOLD_BYTES;

  return async (context, next) => {
    const response = await next();

    if (context.request.method === "HEAD" || !response.body) return response;
    if (response.headers.has("content-encoding")) return response;

    const requestedEncoding = negotiateEncoding(context.request.headers.get("accept-encoding"));
    if (!requestedEncoding) return response;

    if (!isCompressibleContentType(response.headers.get("content-type"))) return response;

    const cacheControl = response.headers.get("cache-control");
    if (cacheControl?.includes("no-transform")) return response;

    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 0 && contentLength < thresholdBytes) {
      return response;
    }

    const body = new Uint8Array(await response.arrayBuffer());
    if (body.byteLength < thresholdBytes) {
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers
      });
    }

    const span = options.tracer?.startSpan("http.compress", { kind: SpanKind.INTERNAL });
    let compressed: Uint8Array<ArrayBuffer>;

    try {
      compressed = compressBody(body, requestedEncoding);
    } catch (error) {
      if (span) endSpan(span, error);
      throw error;
    }

    span?.setAttributes({
      "http.compression.encoding": requestedEncoding,
      "http.compression.raw_bytes": body.byteLength,
      "http.compression.encoded_bytes": compressed.byteLength
    });
    span?.end();

    const headers = new Headers(response.headers);

    headers.set("Content-Encoding", requestedEncoding);
    headers.set("Content-Length", String(compressed.byteLength));
    appendVary(headers, "Accept-Encoding");

    return new Response(compressed, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  };
}
