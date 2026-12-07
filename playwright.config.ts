import fs from "fs";
import os from "os";
import path from "path";
import { defineConfig, devices } from "@playwright/test";

function resolveChromiumExecutable(): string | undefined {
  if (
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH &&
    fs.existsSync(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
  ) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }

  // Scan Puppeteer's local Chromium cache synchronously (Puppeteer v25 executablePath() is async)
  const puppeteerChromeRoot = path.join(os.homedir(), ".cache", "puppeteer", "chrome");
  try {
    if (fs.existsSync(puppeteerChromeRoot)) {
      const versions = fs.readdirSync(puppeteerChromeRoot).sort().reverse();
      for (const ver of versions) {
        const candidates = [
          path.join(puppeteerChromeRoot, ver, "chrome-linux64", "chrome"),
          path.join(puppeteerChromeRoot, ver, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
          path.join(puppeteerChromeRoot, ver, "chrome-mac-x64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
        ];
        for (const candidate of candidates) {
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    }
  } catch {
    // Ignore cache scan errors
  }

  const systemCandidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return undefined;
}

const E2E_PORT = Number(process.env.E2E_PORT || 3099);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${E2E_PORT}`;
const chromiumExecutablePath = resolveChromiumExecutable();

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /critical-paths\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  timeout: 45_000,
  expect: {
    timeout: 12_000,
  },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: chromiumExecutablePath,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `PORT=${E2E_PORT} NODE_ENV=test ALLOW_LOCAL_PERSISTENCE=true ENABLE_IN_PROCESS_SCHEDULERS=false OBS_ALERT_CLIENT_ERRORS_WARN_COUNT=3 OBS_ALERT_CLIENT_ERRORS_CRIT_COUNT=10 npx tsx server.ts`,
        url: `${BASE_URL}/api/healthz`,
        reuseExistingServer: false,
        timeout: 60_000,
        stdout: "pipe",
        stderr: "pipe",
      },
});
