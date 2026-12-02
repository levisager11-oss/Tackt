import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["tests/**/*.run.ts"], testTimeout: 600000 } });
