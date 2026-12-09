import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import {
  createCompressionMiddleware,
  isCompressibleContentType,
  negotiateEncoding
} from "../src/core/compress";
import { createContext } from "./helpers";

const PAYLOAD = JSON.stringify({ data: "x".repeat(4096) });

function jsonResponse(): Response {
  return new Response(PAYLOAD, {
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

async function compress(
  request: Request,
  response: Response,
  thresholdBytes?: number
): Promise<Response> {
  const middleware = createCompressionMiddleware(
    thresholdBytes === undefined ? {} : { thresholdBytes }
  );

  return middleware(createContext(request), async () => response);
}

describe("compression negotiation", () => {
  it("prefers brotli when both encodings are accepted", () => {
    expect(negotiateEncoding("gzip, deflate, br")).toBe("br");
    expect(negotiateEncoding("gzip")).toBe("gzip");
    expect(negotiateEncoding("br;q=0, gzip;q=0.5")).toBe("gzip");
    expect(negotiateEncoding("identity")).toBeNull();
    expect(negotiateEncoding(null)).toBeNull();
  });

  it("recognizes compressible content types", () => {
    expect(isCompressibleContentType("application/json")).toBe(true);
    expect(isCompressibleContentType("text/html; charset=utf-8")).toBe(true);
    expect(isCompressibleContentType("image/svg+xml")).toBe(true);
    expect(isCompressibleContentType("application/ld+json")).toBe(true);
    expect(isCompressibleContentType("image/png")).toBe(false);
    expect(isCompressibleContentType(null)).toBe(false);
  });
});

describe("compression middleware", () => {
  it("compresses brotli responses and adds Vary", async () => {
    const response = await compress(
      new Request("http://localhost/api/incidents", {
        headers: { "Accept-Encoding": "br" }
      }),
      jsonResponse()
    );

    expect(response.headers.get("content-encoding")).toBe("br");
    expect(response.headers.get("vary")).toContain("Accept-Encoding");
    expect(response.headers.get("content-length")).toBeTruthy();

    const decompressed = brotliDecompressSync(await response.arrayBuffer()).toString();
    expect(decompressed).toBe(PAYLOAD);
  });

  it("compresses gzip responses", async () => {
    const response = await compress(
      new Request("http://localhost/api/incidents", {
        headers: { "Accept-Encoding": "gzip" }
      }),
      jsonResponse()
    );

    expect(response.headers.get("content-encoding")).toBe("gzip");

    const decompressed = gunzipSync(await response.arrayBuffer()).toString();
    expect(decompressed).toBe(PAYLOAD);
  });

  it("leaves small bodies uncompressed", async () => {
    const response = await compress(
      new Request("http://localhost/api/incidents", {
        headers: { "Accept-Encoding": "br" }
      }),
      new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json" }
      })
    );

    expect(response.headers.get("content-encoding")).toBeNull();
    expect(await response.text()).toBe(JSON.stringify({ ok: true }));
  });

  it("leaves non-compressible content types untouched", async () => {
    const response = await compress(
      new Request("http://localhost/api/stations/ACOSTA/image", {
        headers: { "Accept-Encoding": "br" }
      }),
      new Response("x".repeat(4096), { headers: { "Content-Type": "image/png" } })
    );

    expect(response.headers.get("content-encoding")).toBeNull();
  });

  it("does nothing when the client accepts no supported encoding", async () => {
    const response = await compress(new Request("http://localhost/api/incidents"), jsonResponse());

    expect(response.headers.get("content-encoding")).toBeNull();
  });

  it("does not compress an already encoded response", async () => {
    const encoded = new Response("x".repeat(4096), {
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip"
      }
    });
    const response = await compress(
      new Request("http://localhost/api/incidents", {
        headers: { "Accept-Encoding": "br" }
      }),
      encoded
    );

    expect(response.headers.get("content-encoding")).toBe("gzip");
  });

  it("honors a custom size threshold", async () => {
    const response = await compress(
      new Request("http://localhost/api/incidents", {
        headers: { "Accept-Encoding": "gzip" }
      }),
      new Response("x".repeat(20), { headers: { "Content-Type": "text/plain" } }),
      10
    );

    expect(response.headers.get("content-encoding")).toBe("gzip");
  });
});
