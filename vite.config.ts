import { defineConfig } from "vite";

// Relative paths, so the build works from any folder (Toki serves it from its own address).
export default defineConfig({
  base: "./",
  build: { target: "es2020", assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000 },
} as any);
