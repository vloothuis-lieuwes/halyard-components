import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/entry.ts"),
      formats: ["es"],
      fileName: "halyard-components",
      cssFileName: "halyard-components",
    },
    rollupOptions: {
      external: [/^lit(\/.*)?$/, /^@sourcehaven\/halyard(\/.*)?$/, /^@milkdown\//],
    },
    sourcemap: true,
  },
});
