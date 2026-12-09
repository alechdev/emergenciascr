import { db } from "@emergenciascr/db/index";

export type IncidentTypeEntry = {
  code: string;
  name: string;
  parentCode: string | null;
  level: number;
};

export async function listIncidentTypes(): Promise<IncidentTypeEntry[]> {
  const types = await db.query.incidentTypes.findMany({
    columns: {
      id: true,
      incidentCode: true,
      name: true,
      parentId: true
    },
    orderBy: (incidentTypesTable, { asc }) => [asc(incidentTypesTable.incidentCode)]
  });

  const codeById = new Map<number, string>();

  for (const type of types) {
    codeById.set(type.id, type.incidentCode);
  }

  return types.map((type) => ({
    code: type.incidentCode,
    name: type.name,
    parentCode: type.parentId ? (codeById.get(type.parentId) ?? null) : null,
    level: type.incidentCode.split(".").length
  }));
}
