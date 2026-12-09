import { incidentsRoutes } from "./incidents";
import { stationsRoutes } from "./stations";
import { typesRoutes } from "./types";

export const v1Routes = [...incidentsRoutes, ...stationsRoutes, ...typesRoutes];
