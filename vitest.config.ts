import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

// Component / hook tests (React Testing Library + jsdom). Pure-logic tests for the simulator and
// shared utilities still run with `node --test` (see the test:* scripts in package.json).
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}"],
      setupFiles: ["src/test/setup.ts"],
      restoreMocks: true,
      clearMocks: true,
    },
  }),
);
