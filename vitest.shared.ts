import { defineConfig } from "vitest/config";

/** Shared test settings. Each package runs vitest on its own, so its coverage threshold is its own. */
export const sharedConfig = defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "lcov"],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
