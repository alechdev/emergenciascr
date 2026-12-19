/** Formats an unknown thrown value for a tool result the model can read. */
export function toolErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
