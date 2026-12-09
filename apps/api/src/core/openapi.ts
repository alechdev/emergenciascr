import { z } from "zod";

import type { RouteDefinition } from "./route";

type JsonSchema = Record<string, unknown>;

export type OpenApiDocument = {
  openapi: string;
  info: { title: string; description?: string; version: string };
  servers?: Array<{ url: string; description?: string }>;
  tags?: Array<{ name: string; description?: string }>;
  paths: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, JsonSchema> };
};

export type OpenApiConfig = {
  title: string;
  description: string;
  version: string;
  servers?: Array<{ url: string; description?: string }>;
  referenceTitle?: string;
  siteName?: string;
  documentPath?: string;
};

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%94%A5%3C/text%3E%3C/svg%3E";

const BRAND_CSS = `
:root {
  --scalar-font: "Tablet Gothic", ui-sans-serif, system-ui, sans-serif;
  --scalar-font-code: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas,
    "Liberation Mono", "Courier New", monospace;
  --scalar-radius: 0px;
  --scalar-border-width: 1px;
}

.light-mode {
  --scalar-color-1: oklch(0.141 0.005 285.823);
  --scalar-color-2: oklch(0.552 0.016 285.938);
  --scalar-color-3: oklch(0.705 0.015 286.067);
  --scalar-color-disabled: oklch(0.705 0.015 286.067 / 64%);
  --scalar-color-ghost: oklch(0.705 0.015 286.067 / 48%);
  --scalar-color-accent: oklch(0.58 0.15 49);

  --scalar-background-1: oklch(1 0 0);
  --scalar-background-2: oklch(0.967 0.001 286.375);
  --scalar-background-3: oklch(0.94 0.003 286.3);
  --scalar-background-4: oklch(0.141 0.005 285.823 / 6%);
  --scalar-background-accent: oklch(0.67 0.16 58 / 12%);

  --scalar-border-color: oklch(0.92 0.004 286.32);

  --scalar-button-1: oklch(0.67 0.16 58);
  --scalar-button-1-color: oklch(0.99 0.02 95);
  --scalar-button-1-hover: oklch(0.62 0.16 56);

  --scalar-link-color: var(--scalar-color-1);
  --scalar-link-color-hover: var(--scalar-color-accent);
  --scalar-tooltip-background: var(--scalar-background-1);
  --scalar-tooltip-color: var(--scalar-color-1);

  --scalar-color-green: #059669;
  --scalar-color-red: #dc2626;
  --scalar-color-yellow: #ca8a04;
  --scalar-color-blue: #2563eb;
  --scalar-color-orange: #ea580c;
  --scalar-color-purple: #7c3aed;
  --scalar-color-query: #0f766e;
  --scalar-color-alert: #b45309;
  --scalar-color-danger: #b91c1c;
  --scalar-background-alert: #fffbeb;
  --scalar-background-danger: #fef2f2;

  --scalar-code-keyword: #7c3aed;
  --scalar-code-string: #2563eb;
  --scalar-code-number: #c2410c;
  --scalar-code-function: #c2410c;
  --scalar-code-builtin: #2563eb;
  --scalar-code-type: #0f766e;
  --scalar-code-parameter: #b91c1c;
  --scalar-code-property: #047857;
  --scalar-code-comment: var(--scalar-color-2);
  --scalar-code-punctuation: var(--scalar-color-2);
  --scalar-code-addition: #047857;
  --scalar-code-deletion: #b91c1c;
}

.dark-mode {
  --scalar-color-1: oklch(0.92 0.004 270);
  --scalar-color-2: oklch(0.76 0.006 270);
  --scalar-color-3: oklch(0.66 0.02 270);
  --scalar-color-disabled: oklch(0.66 0.02 270 / 64%);
  --scalar-color-ghost: oklch(0.66 0.02 270 / 48%);
  --scalar-color-accent: oklch(0.77 0.16 70);

  --scalar-background-1: oklch(0.14 0.005 270);
  --scalar-background-2: oklch(0.18 0.005 270);
  --scalar-background-3: oklch(0.24 0.005 270);
  --scalar-background-4: oklch(0.92 0.004 270 / 6%);
  --scalar-background-accent: oklch(0.77 0.16 70 / 12%);

  --scalar-border-color: oklch(0.52 0.01 270 / 30%);

  --scalar-button-1: oklch(0.77 0.16 70);
  --scalar-button-1-color: oklch(0.28 0.07 46);
  --scalar-button-1-hover: oklch(0.72 0.15 66);

  --scalar-link-color: var(--scalar-color-1);
  --scalar-link-color-hover: var(--scalar-color-accent);
  --scalar-tooltip-background: var(--scalar-background-2);
  --scalar-tooltip-color: var(--scalar-color-1);

  --scalar-color-green: #34d399;
  --scalar-color-red: #f87171;
  --scalar-color-yellow: #fbbf24;
  --scalar-color-blue: #60a5fa;
  --scalar-color-orange: #fb923c;
  --scalar-color-purple: #a78bfa;
  --scalar-color-query: #2dd4bf;
  --scalar-color-alert: #fbbf24;
  --scalar-color-danger: #f87171;
  --scalar-background-alert: oklch(0.77 0.16 70 / 10%);
  --scalar-background-danger: oklch(0.704 0.191 22.216 / 10%);

  --scalar-code-keyword: #a78bfa;
  --scalar-code-string: #60a5fa;
  --scalar-code-number: #fbbf24;
  --scalar-code-function: #fb923c;
  --scalar-code-builtin: #60a5fa;
  --scalar-code-type: #5eead4;
  --scalar-code-parameter: #f87171;
  --scalar-code-property: #34d399;
  --scalar-code-comment: var(--scalar-color-2);
  --scalar-code-punctuation: var(--scalar-color-2);
  --scalar-code-addition: #34d399;
  --scalar-code-deletion: #f87171;
}

.light-mode .t-doc__sidebar,
.dark-mode .t-doc__sidebar {
  --scalar-sidebar-background-1: var(--scalar-background-1);
  --scalar-sidebar-color-1: var(--scalar-color-1);
  --scalar-sidebar-color-2: var(--scalar-color-2);
  --scalar-sidebar-color-active: var(--scalar-color-1);
  --scalar-sidebar-border-color: var(--scalar-border-color);
  --scalar-sidebar-item-hover-background: var(--scalar-background-2);
  --scalar-sidebar-item-hover-color: var(--scalar-color-1);
  --scalar-sidebar-item-active-background: var(--scalar-background-accent);
  --scalar-sidebar-indent-border: var(--scalar-border-color);
  --scalar-sidebar-indent-border-hover: var(--scalar-border-color);
  --scalar-sidebar-indent-border-active: var(--scalar-border-color);
  --scalar-sidebar-search-background: var(--scalar-background-2);
  --scalar-sidebar-search-border-color: var(--scalar-border-color);
  --scalar-sidebar-search-color: var(--scalar-color-3);
}

.light-mode .t-doc__header,
.dark-mode .t-doc__header {
  --scalar-header-background-1: var(--scalar-background-1);
  --scalar-header-border-color: var(--scalar-border-color);
  --scalar-header-color-1: var(--scalar-color-1);
  --scalar-header-color-2: var(--scalar-color-2);
  --scalar-header-background-toggle: var(--scalar-color-3);
  --scalar-header-call-to-action-color: var(--scalar-color-accent);
}
`;

function toJsonSchema(schema: z.ZodType, io: "input" | "output"): JsonSchema {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any"
  }) as JsonSchema;

  return json;
}

function rewriteRefs(value: unknown, names: Map<string, string>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rewriteRefs(item, names));
  }

  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(source)) {
      if (key === "$ref" && typeof entry === "string") {
        const match = /^#\/\$defs\/(.+)$/.exec(entry);
        const target = match ? names.get(match[1] as string) : undefined;
        result[key] = target ? `#/components/schemas/${target}` : entry;
        continue;
      }

      result[key] = rewriteRefs(entry, names);
    }

    return result;
  }

  return value;
}

function takeDefinitions(
  schema: JsonSchema,
  prefix: string,
  components: Record<string, JsonSchema>
): JsonSchema {
  const { $defs, ...rest } = schema;

  if (!$defs || typeof $defs !== "object") {
    return rest;
  }

  const names = new Map<string, string>();

  for (const name of Object.keys($defs as Record<string, unknown>)) {
    names.set(name, `${prefix}${name}`);
  }

  for (const [name, definition] of Object.entries($defs as Record<string, unknown>)) {
    const target = names.get(name);
    if (target) {
      components[target] = rewriteRefs(definition, names) as JsonSchema;
    }
  }

  return rewriteRefs(rest, names) as JsonSchema;
}

function parametersFor(
  schema: z.ZodType | undefined,
  location: "path" | "query"
): Array<Record<string, unknown>> {
  if (!schema) return [];

  const json = toJsonSchema(schema, "input") as {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  const required = new Set(json.required ?? []);

  return Object.entries(json.properties ?? {}).map(([name, property]) => {
    const { $defs: _defs, ...propertySchema } = property;
    const description =
      typeof propertySchema.description === "string" ? propertySchema.description : undefined;

    return {
      name,
      in: location,
      required: location === "path" ? true : required.has(name),
      ...(description ? { description } : {}),
      schema: propertySchema
    };
  });
}

function openApiPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function operationIdFor(route: RouteDefinition): string {
  if (route.operationId) return route.operationId;

  const parts = route.path
    .replace(/[:{}]/g, "")
    .split("/")
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`);

  return `${route.method.toLowerCase()}${parts.join("")}`;
}

export function buildOpenApiDocument(
  routes: readonly RouteDefinition[],
  config: OpenApiConfig
): OpenApiDocument {
  const components: Record<string, JsonSchema> = {};
  const paths: Record<string, Record<string, unknown>> = {};
  const tags = new Set<string>();

  for (const route of routes) {
    if (route.hidden) continue;

    const operationId = operationIdFor(route);
    const responses: Record<string, unknown> = {};

    for (const [status, response] of Object.entries(route.responses)) {
      const body: Record<string, unknown> = { description: response.description };

      if (response.schema) {
        const schema = takeDefinitions(
          toJsonSchema(response.schema, "output"),
          operationId,
          components
        );
        body.content = {
          [response.contentType ?? "application/json"]: { schema }
        };
      }

      responses[status] = body;
    }

    for (const tag of route.tags ?? []) {
      tags.add(tag);
    }

    const path = openApiPath(route.path);
    const operation = {
      operationId,
      summary: route.summary,
      ...(route.description ? { description: route.description } : {}),
      ...(route.tags ? { tags: route.tags } : {}),
      parameters: [...parametersFor(route.params, "path"), ...parametersFor(route.query, "query")],
      responses
    };

    paths[path] = { ...paths[path], [route.method.toLowerCase()]: operation };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: config.title,
      description: config.description,
      version: config.version
    },
    ...(config.servers ? { servers: config.servers } : {}),
    ...(tags.size > 0 ? { tags: Array.from(tags, (name) => ({ name })) } : {}),
    paths,
    ...(Object.keys(components).length > 0 ? { components: { schemas: components } } : {})
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[<>&"]/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      default:
        return "&quot;";
    }
  });
}

export function renderReferenceHtml(config: OpenApiConfig): string {
  const documentPath = config.documentPath ?? "/api/doc";
  const pageTitle = config.referenceTitle ?? `${config.title} Reference`;
  const siteName = config.siteName ?? "Emergencias CR";
  const referenceConfig = {
    url: documentPath,
    theme: "none",
    layout: "modern",
    darkMode: false,
    defaultOpenAllTags: false,
    hideClientButton: true,
    hideModels: false,
    documentDownloadType: "json",
    showDeveloperTools: "localhost",
    telemetry: false,
    pageTitle,
    favicon: FAVICON,
    defaultHttpClient: { targetKey: "shell", clientKey: "curl" },
    customCss: BRAND_CSS
  };
  const serialized = JSON.stringify(referenceConfig).replace(/</g, "\\u003c");
  const description = escapeHtml(config.description);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="${description}" />
    <meta name="theme-color" content="#ffffff" />
    <title>${escapeHtml(pageTitle)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&display=swap"
      rel="stylesheet" />
    <style>
      @font-face {
        font-family: "Tablet Gothic";
        font-style: normal;
        font-weight: 400;
        font-display: swap;
        src: url("/fonts/TabletGothic-Regular-2024.woff2") format("woff2");
      }
      @font-face {
        font-family: "Tablet Gothic";
        font-style: normal;
        font-weight: 700;
        font-display: swap;
        src: url("/fonts/TabletGothic-Bold-2024.woff2") format("woff2");
      }
      @font-face {
        font-family: "Tablet Gothic";
        font-style: italic;
        font-weight: 400;
        font-display: swap;
        src: url("/fonts/TabletGothic-Oblique.woff2") format("woff2");
      }
      html, body { margin: 0; min-height: 100%; }
      body { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <noscript>Enable JavaScript to use the ${escapeHtml(siteName)} API reference.</noscript>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
    <script>Scalar.createApiReference("#app", ${serialized});</script>
  </body>
</html>`;
}
