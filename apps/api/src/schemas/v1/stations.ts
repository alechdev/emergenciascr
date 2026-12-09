import { z } from "zod";

import { boundingBoxQuery, stringBoolean } from "../shared";

const stationSortValues = ["key", "-key", "name", "-name", "id", "-id"] as const;

export type StationSort = (typeof stationSortValues)[number];

export const stationParams = z.object({
  id: z.coerce.number().int().positive().describe("Station identifier.")
});

export const stationsListQuery = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .default(50)
    .describe("Number of stations to return (1-200)."),
  page: z.coerce.number().int().min(1).default(1).describe("Page number, starting at 1."),
  sort: z
    .enum(stationSortValues)
    .default("key")
    .describe("Sort field and direction. Prefix the field with `-` for descending order."),
  q: z.string().trim().min(1).optional().describe("Text to search in the station name or key."),
  key: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Exact station key, compared case-insensitively."),
  isOperative: stringBoolean.optional().describe("Filter by operative status."),
  bbox: boundingBoxQuery.optional()
});

export const stationCoordinatesSchema = z.object({
  latitude: z.number(),
  longitude: z.number()
});

export const stationSchema = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  isOperative: z.boolean(),
  coordinates: stationCoordinatesSchema.nullable(),
  address: z.string().nullable(),
  radioChannel: z.string().nullable(),
  contact: z.object({
    phone: z.string().nullable(),
    fax: z.string().nullable(),
    email: z.string().nullable()
  })
});

export const stationsListResponse = z.object({
  data: z.array(stationSchema),
  meta: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
    hasNextPage: z.boolean(),
    hasPreviousPage: z.boolean()
  })
});

export type Station = z.infer<typeof stationSchema>;
