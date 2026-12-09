import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const config = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  return {
    base: env.VITE_BASE ?? "/",
    resolve: {
      alias: {
        "@": path.resolve(rootDir, "src")
      }
    },
    plugins: [
      viteTsConfigPaths({
        projects: ["./tsconfig.json"]
      }),
      devtools(),
      tanstackStart(),
      tailwindcss(),
      viteReact({
        babel: {
          plugins: ["babel-plugin-react-compiler"]
        }
      })
    ],
    server: {
      allowedHosts: true
    },
    ssr: {
      // Keep the native image renderer, Postgres driver and OpenTelemetry out of Vite's
      // browser optimize pass. Externalizing OTel makes server.ts and dist/server/server.js
      // share the same global providers and AsyncLocalStorage context.
      external: ["@takumi-rs/core", "pg", "@opentelemetry/api", "@emergenciascr/otel"],
      // These only resolve from @emergenciascr/otel's node_modules, so bundle them into the
      // server output instead of leaving bare imports the runtime image cannot resolve.
      noExternal: ["@opentelemetry/core", "@opentelemetry/semantic-conventions"]
    }
  };
});

export default config;
