import "../env";
import { healthRoute } from "./health";
import { legacyRoutes } from "./legacy";
import { v1Routes } from "./v1";

export const routes = [...v1Routes, ...legacyRoutes, healthRoute];
