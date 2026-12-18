import { createHmac } from "node:crypto";

import { getInternalWebBaseUrl, getMediaEnv } from "./media-env";

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
}

function encodeImgproxySource(url: string): string {
  return Buffer.from(url)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function signImgproxyPath(path: string): string {
  const env = getMediaEnv();
  const key = Buffer.from(env.IMGPROXY_KEY, "hex");
  const salt = Buffer.from(env.IMGPROXY_SALT, "hex");
  const signature = createHmac("sha256", key).update(salt).update(path).digest("base64");
  return signature.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function buildImgproxyUrl(
  sourceUrl: string,
  options: { width: number; height: number }
): string {
  const { width, height } = options;
  const processingOptions = `rs:fit:${width}:${height}`;
  const encodedSource = encodeImgproxySource(sourceUrl);
  const path = `/${processingOptions}/${encodedSource}`;
  const signature = signImgproxyPath(path);

  return `${normalizeBaseUrl(getMediaEnv().IMGPROXY_BASE_URL)}/${signature}${path}`;
}

/** Original media endpoints imgproxy fetches from, e.g. `stations/central/image/original`. */
export function buildOriginalSourceUrl(mediaPath: string): string {
  const baseUrl = getInternalWebBaseUrl();
  const path = mediaPath.replace(/^\/+/, "");

  return `${baseUrl}/media/${path}?token=${getMediaEnv().IMGPROXY_TOKEN}`;
}
