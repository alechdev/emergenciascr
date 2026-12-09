import { z } from "zod";

import type { RouteResponseDefinition } from "../core/route";

export const problemErrorSchema = z.object({
  field: z.string(),
  code: z.string(),
  message: z.string()
});

export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
  instance: z.string(),
  requestId: z.string(),
  errors: z.array(problemErrorSchema).optional()
});

export function problemResponseDefinition(description: string): RouteResponseDefinition {
  return {
    description,
    schema: problemDetailsSchema,
    contentType: "application/problem+json"
  };
}

export const stringBoolean = z.enum(["true", "false"]).transform((value) => value === "true");

export type BoundingBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export const boundingBoxQuery = z
  .string()
  .transform((value, ctx): BoundingBox | typeof z.NEVER => {
    const parts = value.split(",").map((part) => part.trim());

    if (parts.length !== 4 || parts.some((part) => part.length === 0)) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box must have four comma-separated numbers: west,south,east,north."
      });
      return z.NEVER;
    }

    const west = Number(parts[0]);
    const south = Number(parts[1]);
    const east = Number(parts[2]);
    const north = Number(parts[3]);

    if (![west, south, east, north].every(Number.isFinite)) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box coordinates must be finite numbers."
      });
      return z.NEVER;
    }

    if (west < -180 || west > 180 || east < -180 || east > 180) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box longitudes must be between -180 and 180."
      });
      return z.NEVER;
    }

    if (south < -90 || south > 90 || north < -90 || north > 90) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box latitudes must be between -90 and 90."
      });
      return z.NEVER;
    }

    if (west > east) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box west must be less than or equal to east."
      });
      return z.NEVER;
    }

    if (south > north) {
      ctx.addIssue({
        code: "custom",
        message: "Bounding box south must be less than or equal to north."
      });
      return z.NEVER;
    }

    return { west, south, east, north };
  })
  .describe("Bounding box as `west,south,east,north` in decimal degrees.");
