import { legacyIncidentsRoutes } from "./incidents";
import { legacyStationsRoutes } from "./stations";
import { legacyTypesRoutes } from "./types";

export const legacyRoutes = [
  ...legacyIncidentsRoutes,
  ...legacyStationsRoutes,
  ...legacyTypesRoutes
];
