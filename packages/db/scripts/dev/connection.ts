const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const DEV_DATABASE_NAME = /(^|[-_])(dev|seed|test)([-_]|$)/i;

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function getConnectionString(override?: string): string {
  const connectionString =
    nonEmpty(override) ??
    nonEmpty(process.env.DEV_DATABASE_URL) ??
    nonEmpty(process.env.DRIZZLE_POSTGRES_URL);
  if (!connectionString) {
    throw new Error(
      "No dev database URL is set. Run `.agents/setup` or pass --url <connection string>."
    );
  }
  return connectionString;
}

export function assertDevDatabase(connectionString: string, allowNonDev: boolean): void {
  if (allowNonDev) return;

  const url = new URL(connectionString);
  const databaseName = url.pathname.replace(/^\//, "");
  const isLocal = LOCAL_HOSTS.has(url.hostname);
  const looksLikeDev = DEV_DATABASE_NAME.test(databaseName);

  if (isLocal && looksLikeDev) return;

  throw new Error(
    `Refusing to seed ${url.hostname}/${databaseName}: not a local dev database. ` +
      "Use a database whose name contains dev, seed or test, or pass --allow-non-dev."
  );
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
