import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  reporter: "list",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run start -w @ctp/server",
    port: 3100,
    reuseExistingServer: !process.env.CI,
    env: {
      PORT: "3100",
    },
  },
});
