import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// Screenshots for the docs (docs/images), not tests:
//   pnpm --filter @penumbra/dev screenshots
// Same server and browser flags as the e2e suite.
export default defineConfig({
  ...base,
  testDir: "docs-shots",
  testMatch: "*.shot.ts",
  reporter: "list",
});
