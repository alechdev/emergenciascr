import { createMiddleware } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";

import { APP_VERSION, APP_VERSION_HEADER } from "@/lib/app-version";

export const appVersionRequestMiddleware = createMiddleware({ type: "request" }).server(
  async ({ next }) => {
    setResponseHeader(APP_VERSION_HEADER, APP_VERSION);
    return next();
  }
);
