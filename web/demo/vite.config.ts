import { defineConfig, loadEnv } from "vite";
import { palettePlugin } from "../vite.palette.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const target = env["VITE_HALYARD_URL"] || process.env["VITE_HALYARD_URL"] || "http://localhost:7710";
  return {
    root: import.meta.dirname,
    plugins: [palettePlugin()],
    server: {
      port: 5175,
      strictPort: true,
      host: "localhost",
      proxy: {
        "/halyard": { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/halyard/, "") },
      },
    },
  };
});
