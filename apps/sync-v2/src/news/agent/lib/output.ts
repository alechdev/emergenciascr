import { z } from "zod";

export const IncidentMatchOutputSchema = z.object({
  matches: z
    .array(
      z.object({
        incidentId: z.coerce.number().int().positive(),
        confidence: z.coerce.number().min(0).max(1).default(0.5),
        reason: z.string().default("")
      })
    )
    .default([]),
  notes: z.string().nullish()
});

export type IncidentMatchOutput = z.infer<typeof IncidentMatchOutputSchema>;

/** Parses the model's final message into the structured incident-match verdict. */
export function parseIncidentMatchOutput(rawText: string): IncidentMatchOutput | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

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
      const parsed = IncidentMatchOutputSchema.safeParse(JSON.parse(candidate) as unknown);
      if (!parsed.success) continue;
      // Dedupe by incidentId, keeping the highest confidence, highest confidence first.
      const best = new Map<number, IncidentMatchOutput["matches"][number]>();
      for (const match of parsed.data.matches) {
        const existing = best.get(match.incidentId);
        if (!existing || match.confidence > existing.confidence) best.set(match.incidentId, match);
      }
      return {
        matches: Array.from(best.values()).sort((a, b) => b.confidence - a.confidence),
        notes: parsed.data.notes ?? null
      };
    } catch {
      // Try next candidate.
    }
  }
  return null;
}
