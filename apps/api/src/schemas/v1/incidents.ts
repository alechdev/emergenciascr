import { z } from "zod";

import { decodeIncidentCursor, type IncidentCursor } from "../../lib/cursor";
import { boundingBoxQuery } from "../shared";

const incidentSortValues = [
  "reportedAt",
  "-reportedAt",
  "updatedAt",
  "-updatedAt",
  "id",
  "-id"
] as const;

export type IncidentSort = (typeof incidentSortValues)[number];

function normalizeList(value: unknown): unknown {
  if (value === undefined || value === null) return value;

  return (Array.isArray(value) ? value : [value])
    .flatMap((item) => String(item).split(","))
    .map((item) => item.trim())
    .filter(Boolean);
}

function positiveIntegerList(max?: number) {
  const list = z.array(z.coerce.number().int().positive()).min(1);
  return z.preprocess(normalizeList, max ? list.max(max) : list);
}

const typeCodeList = z.preprocess(
  normalizeList,
  z.array(z.string().min(1)).min(1).describe("Incident type codes (category or specific).")
);

const incidentCursor = z
  .string()
  .transform((value, ctx): IncidentCursor | typeof z.NEVER => {
    const cursor = decodeIncidentCursor(value);

    if (!cursor) {
      ctx.addIssue({
        code: "custom",
        message: "Cursor must be a base64url-encoded JSON object with `v` and `id` fields."
      });
      return z.NEVER;
    }

    return cursor;
  })
  .describe("Opaque cursor returned in `meta.nextCursor`.");

export const incidentParams = z.object({
  id: z.coerce.number().int().positive().describe("Incident identifier.")
});

export const incidentsListQuery = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("Number of incidents to return (1-100)."),
    cursor: incidentCursor.optional(),
    sort: z
      .enum(incidentSortValues)
      .default("-reportedAt")
      .describe("Sort field and direction. Prefix the field with `-` for descending order."),
    q: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Text to search in the incident details, address or consecutive."),
    from: z.iso
      .datetime({ offset: true })
      .optional()
      .describe("Reported-at lower bound (inclusive), RFC 3339 with offset."),
    to: z.iso
      .datetime({ offset: true })
      .optional()
      .describe("Reported-at upper bound (inclusive), RFC 3339 with offset."),
    stations: positiveIntegerList()
      .optional()
      .describe("Station IDs, comma-separated or repeated."),
    ids: positiveIntegerList(100)
      .optional()
      .describe("Incident IDs, comma-separated or repeated (maximum 100)."),
    types: typeCodeList.optional().describe("Incident type codes, comma-separated or repeated."),
    status: z
      .enum(["open", "closed"])
      .optional()
      .describe("Filter incidents by their open or closed state."),
    bbox: boundingBoxQuery.optional()
  })
  .superRefine((query, ctx) => {
    if (query.from && query.to && new Date(query.from).getTime() > new Date(query.to).getTime()) {
      ctx.addIssue({
        path: ["to"],
        code: "custom",
        message: "`to` must be greater than or equal to `from`."
      });
    }
  });

export const typeRefSchema = z.object({
  code: z.string().describe("Type code."),
  name: z.string().describe("Readable type name.")
});

export const incidentCoordinatesSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  isApproximate: z
    .boolean()
    .describe("Whether the coordinates were inferred from the responsible station.")
});

export const incidentLocationSchema = z.object({
  province: z.string().nullable(),
  canton: z.string().nullable(),
  district: z.string().nullable()
});

export const incidentClassificationSchema = z.object({
  reported: z.object({
    category: typeRefSchema.nullable(),
    specific: typeRefSchema.nullable()
  }),
  dispatched: z.object({
    category: typeRefSchema.nullable(),
    specific: typeRefSchema.nullable()
  })
});

export const incidentResponsibleStationSchema = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string()
});

export const incidentDispatchSummarySchema = z.object({
  stationsCount: z.number().int(),
  vehiclesCount: z.number().int()
});

export const incidentSummarySchema = z.object({
  id: z.number().int(),
  consecutive: z.string().describe("SIGAE consecutive code, like `EE-123-2026`."),
  title: z.string(),
  details: z.string().nullable(),
  address: z.string().nullable(),
  isOpen: z.boolean(),
  reportedAt: z.string().describe("Reported-at timestamp in RFC 3339 UTC."),
  closedAt: z.string().nullable(),
  closedAtSource: z.enum(["observed", "estimated"]).nullable(),
  updatedAt: z.string().describe("Last update timestamp in RFC 3339 UTC."),
  coordinates: incidentCoordinatesSchema.nullable(),
  location: incidentLocationSchema,
  classification: incidentClassificationSchema,
  responsibleStation: incidentResponsibleStationSchema.nullable(),
  dispatchSummary: incidentDispatchSummarySchema
});

export const incidentMilestonesSchema = z.object({
  controlledAt: z.string().nullable(),
  fireUnderControlAt: z.string().nullable(),
  lossesStoppedAt: z.string().nullable(),
  allClearAt: z.string().nullable()
});

export const dispatchedVehicleSchema = z.object({
  dispatchId: z.number().int(),
  vehicleId: z.number().int().nullable(),
  unitNumber: z.string().nullable(),
  plate: z.string().nullable(),
  type: z.string().nullable(),
  isOnFoot: z.boolean(),
  dispatchedAt: z.string().nullable(),
  arrivedAt: z.string().nullable(),
  departedAt: z.string().nullable(),
  returnedToBaseAt: z.string().nullable()
});

export const dispatchedStationSchema = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  isResponsible: z.boolean(),
  isOnFoot: z.boolean(),
  vehicles: z.array(dispatchedVehicleSchema)
});

export const incidentDetailSchema = incidentSummarySchema.extend({
  milestones: incidentMilestonesSchema,
  dispatchedStations: z.array(dispatchedStationSchema)
});

export const incidentsListResponse = z.object({
  data: z.array(incidentSummarySchema),
  meta: z.object({
    limit: z.number().int(),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean()
  })
});

export type IncidentSummary = z.infer<typeof incidentSummarySchema>;
export type IncidentDetail = z.infer<typeof incidentDetailSchema>;
export type DispatchedStation = z.infer<typeof dispatchedStationSchema>;
export type DispatchedVehicle = z.infer<typeof dispatchedVehicleSchema>;
