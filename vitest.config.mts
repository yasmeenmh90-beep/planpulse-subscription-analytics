import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = { "@": path.resolve(import.meta.dirname, "src") };
export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        resolve: { alias },
        test: {
          name: "integration", include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"], setupFiles: ["tests/integration/setup.ts"],
          // All files share one database, so they take turns.
          fileParallelism: false, testTimeout: 20_000, hookTimeout: 60_000,
        },
      },
    ],
  },
});
