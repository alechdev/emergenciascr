declare const __APP_VERSION__: string | undefined;

export const APP_VERSION_HEADER = "x-app-version";

export const APP_VERSION =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__.length > 0 ? __APP_VERSION__ : "dev";
