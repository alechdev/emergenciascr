export type IncidentCursor = {
  v: string | number;
  id: number;
};

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export function encodeIncidentCursor(cursor: { sortValue: string | number; id: number }): string {
  return Buffer.from(JSON.stringify({ v: cursor.sortValue, id: cursor.id })).toString("base64url");
}

export function decodeIncidentCursor(value: string): IncidentCursor | null {
  if (!BASE64URL_PATTERN.test(value)) return null;

  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

    const { v, id } = parsed as { v?: unknown; id?: unknown };

    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) return null;

    if (typeof v === "number") {
      return Number.isFinite(v) ? { v, id } : null;
    }

    if (typeof v === "string" && v.length > 0) {
      return { v, id };
    }

    return null;
  } catch {
    return null;
  }
}
