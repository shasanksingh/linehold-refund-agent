import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:3000";

export default defineConfig({
  root: path.join(rootDir, "frontend"),
  esbuild: {
    jsx: "automatic"
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": apiProxyTarget
    }
  },
  build: {
    outDir: path.join(rootDir, "public"),
    emptyOutDir: true
  }
});
