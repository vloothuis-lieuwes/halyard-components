import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const target = env["VITE_HALYARD_URL"] || process.env["VITE_HALYARD_URL"] || "http://localhost:7710";
  return {
    root: import.meta.dirname,
    plugins: [vue()],
    server: {
      port: 5175,
      proxy: {
        "/halyard": {
          target,
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/halyard/, ""),
        },
      },
    },
  };
});
