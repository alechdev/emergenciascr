import { createSigaeClient } from "@bomberoscr/sigae/client";

import env from "@/config/env";
import { redis } from "@/config/redis";
import { createSigaeRequestGate } from "@/lib/sigae-request-gate";

let lastSuccessAt: number | undefined;

const gateOptions = {
  requests: env.SIGAE_REQUESTS_PER_SECOND ?? 4,
  windowMs: 1000,
  concurrency: env.SIGAE_MAX_IN_FLIGHT ?? 4
};

function client(lane: "live" | "background") {
  return createSigaeClient({
    baseUrl: env.SIGAE_API_URL,
    credentials: {
      user: env.SIGAE_USER,
      password: env.SIGAE_PASSWORD,
      systemCode: env.SIGAE_COD_SYS,
      ip: env.SIGAE_IP
    },
    proxy: env.SIGAE_PROXY_URL,
    requestGate: createSigaeRequestGate(redis, { ...gateOptions, lane }),
    onResponse: (event) => {
      if (event.outcome === "ok") lastSuccessAt = Date.now();
    }
  });
}

export const sigae = client("live");
export const backfillSigae = client("background");

/** Time of the last `00` answer from SIGAE, in milliseconds since the epoch. */
export function lastSigaeSuccessAt(): number | undefined {
  return lastSuccessAt;
}
