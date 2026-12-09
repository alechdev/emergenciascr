import { z } from "zod";

export const healthResponse = z.object({
  status: z.enum(["ok", "error"]).describe("Current API health status."),
  timestamp: z.iso.datetime().describe("When the check ran."),
  message: z.string().optional()
});
