import { z } from "zod";

import { stringBoolean } from "./shared";

export const legacyIncidentParams = z.object({
  id: z.coerce.number().int().positive().describe("Incident identifier.")
});

export const legacyIncidentsListQuery = z.object({
  cursor: z.coerce
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Cursor for pagination: the offset of the last item from the previous page."),
  sort: z
    .array(z.string().min(1))
    .min(2)
    .max(2)
    .optional()
    .describe(
      "Sorting order as a tuple: [field, direction]. Send it twice, e.g. `sort=id&sort=desc`."
    ),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Number of incidents to return per page (1-100)."),
  q: z
    .string()
    .optional()
    .describe("Text to search in the incident details, address or consecutive."),
  start: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("Start timestamp (inclusive) in ISO 8601 with timezone."),
  end: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("End timestamp (inclusive) in ISO 8601 with timezone."),
  stations: z
    .union([z.coerce.number(), z.array(z.coerce.number())])
    .transform((value) => (Array.isArray(value) ? value : [value]))
    .optional()
    .describe("Station IDs to filter incidents by responsible or dispatched station."),
  ids: z
    .union([z.coerce.number(), z.array(z.coerce.number())])
    .transform((value) => (Array.isArray(value) ? value : [value]))
    .optional()
    .describe("Incident IDs to include."),
  types: z
    .union([z.string(), z.array(z.string())])
    .transform((value) => (Array.isArray(value) ? value : [value]))
    .optional()
    .describe("Incident type codes to include."),
  open: stringBoolean.optional().describe("Filter by open status."),
  bounds: z
    .object({
      north: z.coerce.number(),
      south: z.coerce.number(),
      east: z.coerce.number(),
      west: z.coerce.number()
    })
    .optional()
    .describe("Bounding box for filtering incidents by location.")
});

const legacyIncidentTypeSchema = z.object({
  code: z.string().describe("Type code."),
  name: z.string().describe("Type name.")
});

const legacyDispatchedVehicleSchema = z.object({
  id: z.number().describe("Dispatch identifier."),
  internalNumber: z
    .string()
    .describe("Vehicle internal number, or the number sent with the dispatch."),
  plate: z.string(),
  type: z.string(),
  dispatchedTime: z.string().nullable(),
  arrivalTime: z.string().nullable(),
  departureTime: z.string().nullable(),
  baseReturnTime: z.string().nullable()
});

const legacyDispatchedStationSchema = z.object({
  name: z.string(),
  stationKey: z.string(),
  isResponsible: z.boolean(),
  vehicles: z.array(legacyDispatchedVehicleSchema)
});

export const legacyIncidentSummarySchema = z.object({
  id: z.number(),
  slug: z.string(),
  title: z.string(),
  isOpen: z.boolean(),
  EEConsecutive: z.string(),
  address: z.string(),
  incidentTimestamp: z.string(),
  modifiedAt: z.string(),
  closedAt: z.string().nullable(),
  closedAtSource: z.enum(["observed", "estimated"]).nullable(),
  importantDetails: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isTemporaryCoordinates: z.boolean(),
  dispatchType: legacyIncidentTypeSchema.nullable(),
  specificDispatchType: legacyIncidentTypeSchema.nullable(),
  actualType: legacyIncidentTypeSchema.nullable(),
  specificActualType: legacyIncidentTypeSchema.nullable(),
  responsibleStationName: z.string().nullable(),
  districtName: z.string().nullable(),
  dispatchedStationsCount: z.number(),
  dispatchedVehiclesCount: z.number(),
  totalDispatched: z.number()
});

export const legacyIncidentDetailSchema = z.object({
  id: z.number(),
  slug: z.string(),
  title: z.string(),
  isOpen: z.boolean(),
  EEConsecutive: z.string(),
  address: z.string(),
  incidentTimestamp: z.string(),
  modifiedAt: z.string(),
  closedAt: z.string().nullable(),
  closedAtSource: z.enum(["observed", "estimated"]).nullable(),
  importantDetails: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isTemporaryCoordinates: z.boolean(),
  cantonName: z.string().nullable(),
  dispatchType: legacyIncidentTypeSchema.nullable(),
  specificDispatchType: legacyIncidentTypeSchema.nullable(),
  actualType: legacyIncidentTypeSchema.nullable(),
  specificActualType: legacyIncidentTypeSchema.nullable(),
  dispatchedStations: z.array(legacyDispatchedStationSchema)
});

export const legacyIncidentsListResponse = z.object({
  meta: z.object({
    cursor: z.number().nullable().describe("Cursor for the next page, or null when there is none."),
    hasPreviousPage: z.boolean(),
    hasNextPage: z.boolean()
  }),
  data: z.array(legacyIncidentSummarySchema)
});

export const legacyStationsListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  page: z.coerce.number().int().min(1).default(1),
  sort: z
    .array(z.string().min(1))
    .min(2)
    .max(2)
    .optional()
    .describe("Sorting order as a tuple: [field, direction]."),
  q: z.string().trim().optional().describe("Search by station name or key."),
  operative: stringBoolean.optional().describe("Filter by operative status."),
  bounds: z
    .object({
      north: z.coerce.number(),
      south: z.coerce.number(),
      east: z.coerce.number(),
      west: z.coerce.number()
    })
    .optional()
    .describe("Bounding box for filtering stations by location.")
});

export const legacyStationParams = z.object({
  name: z.string().min(1).describe("Station name as SIGAE sends it.")
});

export const legacyStationSchema = z.object({
  id: z.number(),
  name: z.string().describe("Station name as SIGAE sends it; it is the URL and lookup key."),
  displayName: z.string().describe("Station name for display, in title case with accents."),
  stationKey: z.string(),
  radioChannel: z.string().nullable(),
  latitude: z.string(),
  longitude: z.string(),
  address: z.string().nullable(),
  phoneNumber: z.string().nullable(),
  fax: z.string().nullable(),
  email: z.string().nullable(),
  isOperative: z.boolean().nullable()
});

export const legacyStationsListResponse = z.object({
  data: z.array(legacyStationSchema),
  meta: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNextPage: z.boolean(),
    hasPreviousPage: z.boolean()
  })
});

export const legacyStationByNameResponse = z.object({
  station: legacyStationSchema
});

const legacyTypeSummarySchema = z.object({
  code: z.string(),
  name: z.string(),
  parentCode: z.string().nullable(),
  level: z.number().int()
});

export const legacyTypesListResponse = z.object({
  items: z.array(legacyTypeSummarySchema)
});
