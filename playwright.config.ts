import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  testDir: "tests/e2e",
  // One at a time, because all tests share one database and one mock CRM setting.
  workers: 1,
  use: {
    baseURL: "http://localhost:3000",
    httpCredentials: {
      username: "support",
      password: process.env.APP_PASSWORD ?? "",
    },
    // Use the Chrome that is already installed instead of downloading one.
    launchOptions: {
      executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
    },
  },
  // Needs `npm run build` first.
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
  },
});
