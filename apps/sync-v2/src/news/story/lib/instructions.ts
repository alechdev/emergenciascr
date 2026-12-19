import { readFileSync } from "node:fs";

/**
 * Loads `story-instructions.md` next to `story.ts` (the static system prompt).
 *
 * In source (tsx/vitest) the file lives at `../story-instructions.md` relative to this module;
 * in a tsdown bundle (`dist/index.mjs`) it is copied next to the bundle as `./story-instructions.md`.
 */
const INSTRUCTION_FILES = [
  new URL("../story-instructions.md", import.meta.url),
  new URL("./story-instructions.md", import.meta.url)
];

let cachedInstructions: string | null = null;

export function loadIncidentStoryInstructions(): string {
  if (cachedInstructions !== null) return cachedInstructions;
  const errors: string[] = [];
  for (const fileUrl of INSTRUCTION_FILES) {
    try {
      cachedInstructions = readFileSync(fileUrl, "utf8").trim();
      return cachedInstructions;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`Could not load story-instructions.md: ${errors.join("; ")}`);
}
