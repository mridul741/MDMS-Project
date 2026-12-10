import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount rendered components after every test (automatic only when Vitest globals are on).
afterEach(() => {
  cleanup();
});
