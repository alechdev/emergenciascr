import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.resolve(rootDir, "package.json"), "utf8")) as {
  version?: string;
};
const appVersion = pkg.version ?? "dev";

const config = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");

  return {
    base: env.VITE_BASE ?? "/",
    define: {
      __APP_VERSION__: JSON.stringify(appVersion)
    },
    resolve: {
      tsconfigPaths: true,
      alias: {
        "@": path.resolve(rootDir, "src")
      }
    },
    plugins: [
      devtools(),
      tanstackStart(),
      tailwindcss(),
      viteReact(),
      babel({
        presets: [reactCompilerPreset()]
      })
    ],
    server: {
      allowedHosts: true
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "echarts",
                test: /node_modules[\\/](?:echarts|zrender)[\\/]/
              }
            ]
          }
        }
      }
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
