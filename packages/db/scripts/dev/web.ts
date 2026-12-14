import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertDevDatabase, getConnectionString } from "./connection";

type ChildProcessHandle = {
  on(event: "exit", listener: (code: number | null, signal: string | null) => void): void;
  kill(signal?: string): boolean;
};

const connectionString = getConnectionString();
assertDevDatabase(connectionString, false);

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const child = spawn("bun", ["run", "--cwd", "apps/web", "dev"], {
  cwd: repoRoot,
  env: {
    ...process.env,
    DRIZZLE_POSTGRES_URL: connectionString,
    VITE_FAKE_LIVE: "1",
    FAKE_MEDIA: "1"
  },
  stdio: "inherit"
}) as unknown as ChildProcessHandle;

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal as NodeJS.Signals);
  } else {
    process.exit(code ?? 0);
  }
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => child.kill(signal));
}
