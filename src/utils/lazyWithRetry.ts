import React, { lazy } from "react";

const RELOAD_GUARD_KEY = "brokr_lazy_chunk_reload_ts";
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  return (
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("error loading dynamically imported module") ||
    msg.includes("Loading chunk") ||
    msg.includes("ChunkLoadError") ||
    msg.includes("Unable to preload CSS")
  );
}

/**
 * Performs a single guarded browser reload (at most once per 15 seconds) when
 * a stale post-deploy asset hash can no longer be fetched from the server.
 * Returns true if a reload was initiated.
 */
export function triggerGuardedChunkReload(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || "0");
    const now = Date.now();
    if (!lastReload || now - lastReload > RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return false;
}

/**
 * Resilient wrapper for arbitrary dynamic `import(...)` calls (services, utilities,
 * Map Editor H3 modules, etc.). Retries transient network errors before either
 * triggering a single guarded page reload (when `reloadOnStale` is true) or
 * surfacing a clean Romanian message on persistent stale-deploy hash mismatches.
 */
export async function importWithRetry<T>(
  factory: () => Promise<T>,
  options: { retries?: number; reloadOnStale?: boolean } = {}
): Promise<T> {
  const retries = options.retries ?? 3;
  const reloadOnStale = options.reloadOnStale ?? false;
  const delays = [350, 800, 1500];
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await factory();
    } catch (err) {
      lastError = err;
      if (!isDynamicImportError(err) || attempt === retries) {
        break;
      }
      const waitMs = delays[Math.min(attempt, delays.length - 1)];
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
  }

  if (isDynamicImportError(lastError)) {
    if (reloadOnStale && triggerGuardedChunkReload()) {
      return await new Promise<T>(() => {});
    }
    throw new Error(
      "Aplicația a fost actualizată recent cu o versiune nouă. Reîncarcă pagina (F5 / Ctrl+R) și încearcă din nou."
    );
  }

  throw lastError;
}

/**
 * Registers Vite's global `vite:preloadError` listener so stale post-deploy
 * chunk preload failures recover seamlessly with a single guarded refresh.
 */
export function installVitePreloadErrorHandler(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    triggerGuardedChunkReload();
  });
}

/**
 * Resilient React.lazy wrapper that retries transient dynamic import failures
 * (e.g. during dev server restarts, Vite dependency re-optimization, or
 * post-deploy chunk hash changes) before performing a single guarded refresh.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 3
): React.LazyExoticComponent<T> {
  return lazy(() => importWithRetry(factory, { retries, reloadOnStale: true }));
}
