import React, { lazy } from "react";

const RELOAD_GUARD_KEY = "brokr_lazy_chunk_reload_ts";

export function isDynamicImportError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  return (
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("error loading dynamically imported module") ||
    msg.includes("Loading chunk") ||
    msg.includes("ChunkLoadError")
  );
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
  return lazy(async () => {
    let lastError: unknown;
    const delays = [350, 800, 1500];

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

    // One-shot guarded reload when a stale module/chunk hash persists after retries
    if (typeof window !== "undefined" && isDynamicImportError(lastError)) {
      try {
        const lastReload = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || "0");
        const now = Date.now();
        if (!lastReload || now - lastReload > 15_000) {
          window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
          window.location.reload();
          return await new Promise<{ default: T }>(() => {});
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }

    throw lastError;
  });
}
