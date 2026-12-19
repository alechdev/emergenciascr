import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts", "./src/adopt-legacy-open.ts"],
  format: "esm",
  platform: "node",
  clean: true,
  sourcemap: true,
  noExternal: [/@emergenciascr\/.*/],
  // Static agent instructions sit next to their entry modules in src and are loaded relative
  // to the bundled entry (dist/index.mjs) at runtime.
  copy: ["./src/news/agent/instructions.md", "./src/news/story/story-instructions.md"]
});
