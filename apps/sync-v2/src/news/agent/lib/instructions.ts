import { readFileSync } from "node:fs";

/**
 * Loads `instructions.md` next to `agent.ts` (the static system prompt).
 *
 * In source (tsx/eval) the file lives at `../instructions.md` relative to this module;
 * in a tsdown bundle (`dist/index.mjs`) it is copied next to the bundle as `./instructions.md`.
 */
const INSTRUCTION_FILES = [
  new URL("../instructions.md", import.meta.url),
  new URL("./instructions.md", import.meta.url)
];

let cachedInstructions: string | null = null;

export function loadIncidentMatchInstructions(): string {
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
  throw new Error(`Could not load agent instructions.md: ${errors.join("; ")}`);
}
