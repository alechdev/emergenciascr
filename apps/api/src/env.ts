import { z } from "zod";

const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/emergenciascr";

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: optional(z.string().min(1)),
  REDIS_URL: optional(z.string().min(1)),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_PREFIX: z.string().min(1).default("ratelimit:"),
  CORS_ORIGIN: z.string().min(1).default("*"),
  OTEL_EXPORTER_OTLP_ENDPOINT: optional(z.string().url()),
  OTEL_SERVICE_NAME: z.string().min(1).default("emergenciascr-api")
});

export type ApiEnv = z.infer<typeof EnvSchema> & { DATABASE_URL: string };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = EnvSchema.safeParse(source);

  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    throw new Error(`Invalid API environment:\n${JSON.stringify(fields, null, 2)}`);
  }

  const databaseUrl =
    parsed.data.DATABASE_URL ?? source.DRIZZLE_POSTGRES_URL ?? DEFAULT_DATABASE_URL;

  return { ...parsed.data, DATABASE_URL: databaseUrl };
}

export const env = loadEnv();

// The shared database package reads `DRIZZLE_POSTGRES_URL`; keep both names in sync before it loads.
process.env.DRIZZLE_POSTGRES_URL = env.DATABASE_URL;

export default env;
