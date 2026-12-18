import { resolve } from "node:path";
import { defineConfig } from "vite";
import { palettePlugin } from "./vite.palette.ts";

export default defineConfig({
  plugins: [palettePlugin()],
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/entry.ts"),
      formats: ["es"],
      fileName: "halyard-components",
      cssFileName: "halyard-components",
    },
    rollupOptions: {
      external: ["re2js", /^lit(\/.*)?$/, /^@sourcehaven\/halyard(\/.*)?$/, /^@milkdown\//],
    },
    sourcemap: true,
  },
});
