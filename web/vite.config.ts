import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/entry.ts"),
      formats: ["es"],
      fileName: "halyard-components",
      cssFileName: "halyard-components",
    },
    rollupOptions: {
      external: ["vue", "@sourcehaven/halyard"],
    },
    sourcemap: true,
  },
});
