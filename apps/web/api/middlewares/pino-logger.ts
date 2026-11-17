import env from "@api/env";
import { pinoLogger as logger } from "hono-pino";
import pino from "pino";
import pretty from "pino-pretty";

export function pinoLogger() {
  return logger({
    pino: pino(
      {
        level: env.LOG_LEVEL || "info",
        redact: {
          paths: ["req.headers.cookie", "req.headers.authorization", "res.headers.set-cookie"],
          remove: true
        }
      },
      env.NODE_ENV === "production" ? undefined : pretty()
    )
  });
}
