import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const backend = env.MAYDAY_API_TARGET || "http://127.0.0.1:8081";

  return {
    define: {
      "import.meta.env.VITE_MAYDAY_BACKEND": JSON.stringify(env.VITE_MAYDAY_BACKEND || "java"),
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": backend,
        "/health": { target: backend, rewrite: () => "/api/v1/health" },
        "/docs": backend,
      },
    },
  };
});
