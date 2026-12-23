import fs from "fs";
import path from "path";
import { loadPuppeteer } from "./utl_lazy-native";

export interface ResolvedBrowserBinary {
  executablePath?: string;
  headless: true | "shell";
}

const DEFAULT_BROWSER_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--disable-blink-features=AutomationControlled",
  "--no-first-run",
  "--no-zygote",
];

let cachedResolution: ResolvedBrowserBinary | null | undefined;

function isExistingFile(filePath: string | undefined | null): filePath is string {
  if (!filePath || typeof filePath !== "string") return false;
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isHeadlessShellBinary(executablePath: string): boolean {
  const base = path.basename(executablePath).toLowerCase();
  return base.includes("headless-shell") || base.includes("headless_shell");
}

function findPlaywrightChromiumBinary(): string | null {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    "/ms-playwright",
    process.env.HOME ? path.join(process.env.HOME, ".cache", "ms-playwright") : null,
    "/root/.cache/ms-playwright",
  ].filter((dir): dir is string => Boolean(dir && dir.trim()));

  // Fast-path direct symlinks first
  for (const root of roots) {
    const directCandidates = [
      path.join(root, "chrome-linux64", "chrome"),
      path.join(root, "chrome-linux", "chrome"),
      path.join(root, "chrome-headless-shell-linux64", "chrome-headless-shell"),
      path.join(root, "chrome-headless-shell-linux", "chrome-headless-shell"),
    ];
    for (const candidate of directCandidates) {
      if (isExistingFile(candidate)) return candidate;
    }
  }

  // Versioned directory scan (e.g. chromium-1247, chromium_headless_shell-1247)
  for (const root of roots) {
    try {
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
      const entries = fs.readdirSync(root).sort().reverse();
      // Prefer full chromium over headless shell if both are present
      const fullChromeDirs = entries.filter((e) => /^chromium-\d+/i.test(e));
      for (const dir of fullChromeDirs) {
        const candidates = [
          path.join(root, dir, "chrome-linux64", "chrome"),
          path.join(root, dir, "chrome-linux", "chrome"),
        ];
        for (const c of candidates) {
          if (isExistingFile(c)) return c;
        }
      }
      const shellDirs = entries.filter((e) => /^chromium_headless_shell-\d+/i.test(e));
      for (const dir of shellDirs) {
        const candidates = [
          path.join(root, dir, "chrome-headless-shell-linux64", "chrome-headless-shell"),
          path.join(root, dir, "chrome-linux", "headless_shell"),
        ];
        for (const c of candidates) {
          if (isExistingFile(c)) return c;
        }
      }
    } catch {
      // Ignore inaccessible cache dirs
    }
  }

  return null;
}

/**
 * Resolves an available Chrome / Chromium / headless-shell binary across:
 * 1. Explicit env overrides (`PUPPETEER_EXECUTABLE_PATH`, `CHROME_PATH`, `CHROMIUM_PATH`)
 * 2. Puppeteer's own managed Chrome binary (when downloaded)
 * 3. Standard system Chromium / Chrome binaries
 * 4. Preinstalled Playwright Chromium / chrome-headless-shell binaries
 */
export function resolveBrowserBinary(puppeteer?: any): ResolvedBrowserBinary | null {
  if (cachedResolution !== undefined) {
    return cachedResolution;
  }

  const envCandidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
  ];
  for (const candidate of envCandidates) {
    if (isExistingFile(candidate)) {
      cachedResolution = {
        executablePath: candidate,
        headless: isHeadlessShellBinary(candidate) ? "shell" : true,
      };
      return cachedResolution;
    }
  }

  try {
    const managedPath =
      typeof puppeteer?.executablePath === "function" ? puppeteer.executablePath() : null;
    if (isExistingFile(managedPath)) {
      cachedResolution = {
        executablePath: managedPath,
        headless: isHeadlessShellBinary(managedPath) ? "shell" : true,
      };
      return cachedResolution;
    }
  } catch {
    // Puppeteer's managed binary is not installed; fall through to system/Playwright binaries
  }

  const systemCandidates = [
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ];
  for (const candidate of systemCandidates) {
    if (isExistingFile(candidate)) {
      cachedResolution = {
        executablePath: candidate,
        headless: isHeadlessShellBinary(candidate) ? "shell" : true,
      };
      return cachedResolution;
    }
  }

  const playwrightBinary = findPlaywrightChromiumBinary();
  if (playwrightBinary) {
    cachedResolution = {
      executablePath: playwrightBinary,
      headless: isHeadlessShellBinary(playwrightBinary) ? "shell" : true,
    };
    return cachedResolution;
  }

  cachedResolution = null;
  return null;
}

/**
 * Launches a headless Chromium browser via Puppeteer using the best available binary
 * in the runtime environment. Returns `null` cleanly if no Chrome binary is present.
 */
export async function launchHeadlessBrowser(options: {
  timeout?: number;
  extraArgs?: string[];
} = {}): Promise<any | null> {
  const puppeteer: any = await loadPuppeteer();
  const resolved = resolveBrowserBinary(puppeteer);
  if (!resolved) {
    return null;
  }

  return puppeteer.launch({
    headless: resolved.headless,
    ...(resolved.executablePath ? { executablePath: resolved.executablePath } : {}),
    timeout: options.timeout ?? 15_000,
    args: options.extraArgs
      ? [...DEFAULT_BROWSER_ARGS, ...options.extraArgs]
      : DEFAULT_BROWSER_ARGS,
  });
}
