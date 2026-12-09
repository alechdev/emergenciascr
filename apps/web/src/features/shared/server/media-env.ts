import { z } from "zod";

const optionalString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().optional()
);

const MediaEnvSchema = z.object({
  S3_ENDPOINT: z.string().url(),
  S3_KEY_ID: z.string(),
  S3_SECRET_KEY: z.string(),
  S3_BUCKET_NAME: z.string(),
  IMGPROXY_BASE_URL: z.string().url(),
  IMGPROXY_KEY: z.string(),
  IMGPROXY_SALT: z.string(),
  IMGPROXY_TOKEN: z.string(),
  MAPBOX_ACCESS_TOKEN: optionalString,
  MAPBOX_API_KEY: optionalString,
  INTERNAL_WEB_URL: optionalString,
  INTERNAL_API_URL: optionalString,
  SERVER_INTERNAL_URL: optionalString
});

export type MediaEnv = z.infer<typeof MediaEnvSchema>;

const DEFAULT_INTERNAL_WEB_URL = "http://127.0.0.1:3000";

let cachedMediaEnv: MediaEnv | null = null;

export function getMediaEnv(): MediaEnv {
  if (!cachedMediaEnv) {
    const parsed = MediaEnvSchema.safeParse(process.env);

    if (!parsed.success) {
      throw new Error(
        `Invalid media env: ${JSON.stringify(parsed.error.flatten().fieldErrors, null, 2)}`
      );
    }

    cachedMediaEnv = parsed.data;
  }

  return cachedMediaEnv;
}

export function getMapboxAccessToken(): string {
  const env = getMediaEnv();
  const token = env.MAPBOX_ACCESS_TOKEN ?? env.MAPBOX_API_KEY;

  if (!token) {
    throw new Error("MAPBOX_ACCESS_TOKEN is not configured");
  }

  return token;
}

/** Base URL of this app, which imgproxy fetches `/media/original` endpoints from. */
export function getInternalWebBaseUrl(): string {
  const env = getMediaEnv();
  const baseUrl =
    env.INTERNAL_WEB_URL ??
    env.INTERNAL_API_URL ??
    env.SERVER_INTERNAL_URL ??
    DEFAULT_INTERNAL_WEB_URL;

  return baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
}
