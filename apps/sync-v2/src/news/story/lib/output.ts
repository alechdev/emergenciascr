import { z } from "zod";

export const IncidentStoryOutputSchema = z.object({
  headline: z.string().trim().min(10).max(160),
  summary: z.string().trim().min(20).max(320),
  bodyMarkdown: z.string().trim().min(80)
});

export type IncidentStoryOutput = z.infer<typeof IncidentStoryOutputSchema>;

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\(["\\])/g, "$1")
      .trim();
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'").trim();
  }
  return trimmed;
}

function parseFrontmatterStory(text: string): IncidentStoryOutput | null {
  const match = text.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]+)$/);
  if (!match) return null;

  const frontmatter = match[1] ?? "";
  const bodyMarkdown = (match[2] ?? "").trim();

  const fields: Record<"headline" | "summary", string[]> = {
    headline: [],
    summary: []
  };
  let currentKey: "headline" | "summary" | null = null;

  for (const rawLine of frontmatter.split(/\r?\n/)) {
    const keyMatch = rawLine.match(/^(headline|summary)\s*:\s*(.*)$/i);
    if (keyMatch?.[1]) {
      currentKey = keyMatch[1].toLowerCase() as "headline" | "summary";
      const rest = (keyMatch[2] ?? "").trim();
      fields[currentKey] = [];
      // Ignore YAML block scalar indicators (>, |, >-, |-) and collect indented lines below.
      if (rest && !/^[>|][+-]?$/.test(rest)) {
        fields[currentKey].push(rest);
      }
      continue;
    }

    if (currentKey && /^\s+\S/.test(rawLine)) {
      fields[currentKey].push(rawLine.trim());
    } else if (/^[a-zA-Z0-9_-]+\s*:/.test(rawLine)) {
      currentKey = null;
    }
  }

  const headline = stripWrappingQuotes(fields.headline.join(" "));
  const summary = stripWrappingQuotes(fields.summary.join(" "));

  const parsed = IncidentStoryOutputSchema.safeParse({ headline, summary, bodyMarkdown });
  return parsed.success ? parsed.data : null;
}

/** Parses the model's response (frontmatter Markdown or JSON fallback) into a validated story. */
export function parseIncidentStoryOutput(rawText: string): IncidentStoryOutput | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // Strip optional wrapping markdown/yaml fence if the model included one.
  const unwrapped = trimmed
    .replace(/^```(?:markdown|md)?\s*\r?\n([\s\S]*?)\r?\n```$/i, "$1")
    .trim();

  const fromFrontmatter = parseFrontmatterStory(unwrapped) ?? parseFrontmatterStory(trimmed);
  if (fromFrontmatter) return fromFrontmatter;

  const candidates = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = IncidentStoryOutputSchema.safeParse(JSON.parse(candidate) as unknown);
      if (parsed.success) return parsed.data;
    } catch {
      // Try next candidate.
    }
  }

  return null;
}
