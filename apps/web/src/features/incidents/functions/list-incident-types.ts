import { db } from "@emergenciascr/db/index";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  ONE_MINUTE_SECONDS,
  setServerFnCacheControl
} from "@/features/shared/server/cache-control";

export const incidentTypesListInputSchema = z.object({}).optional();

export type IncidentTypeListItem = {
  code: string;
  name: string;
  parentCode: string | null;
  level: number;
};

export const listIncidentTypes = createServerFn({ method: "GET" })
  .inputValidator(incidentTypesListInputSchema)
  .handler(async (): Promise<IncidentTypeListItem[]> => {
    const types = await db.query.incidentTypes.findMany({
      columns: {
        id: true,
        incidentCode: true,
        name: true,
        parentId: true
      },
      orderBy: (incidentTypesTable, { asc }) => [asc(incidentTypesTable.incidentCode)]
    });

    const codeById = new Map(types.map((type) => [type.id, type.incidentCode]));

    setServerFnCacheControl(ONE_MINUTE_SECONDS);

    return types.map((type) => ({
      code: type.incidentCode,
      name: type.name,
      parentCode: type.parentId ? (codeById.get(type.parentId) ?? null) : null,
      level: type.incidentCode.split(".").length
    }));
  });

export const incidentTypesQueryOptions = () =>
  queryOptions({
    queryKey: ["incidents", "types"] as const,
    queryFn: () => listIncidentTypes(),
    staleTime: Infinity
  });
