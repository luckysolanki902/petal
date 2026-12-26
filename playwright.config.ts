import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { launchOptions: { executablePath: process.env.PETAL_TEST_CHROMIUM } },
  timeout: 45000,
});
