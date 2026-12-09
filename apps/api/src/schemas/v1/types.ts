import { z } from "zod";

export const incidentTypeSchema = z.object({
  code: z.string(),
  name: z.string(),
  parentCode: z.string().nullable(),
  level: z.number().int()
});

export const typesListResponse = z.object({
  data: z.array(incidentTypeSchema),
  meta: z.object({
    total: z.number().int()
  })
});

export type IncidentType = z.infer<typeof incidentTypeSchema>;
