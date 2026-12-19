/**
 * Silent client-side production error tracker.
 *
 * Captures uncaught runtime errors, unhandled promise rejections, and React
 * ErrorBoundary crashes, deduplicates noisy repeats in memory, strips query
 * parameters/tokens, and forwards compact payloads to `/api/observability/client-error`.
 *
 * Strictly zero UI elements or user-visible status indicators.
 */
import { fallbackAuthToMemoryPersistence } from "../../lib/firebase";

export interface ClientErrorPayload {
  name: string;
  message: string;
  stack?: string;
  route: string;
  component?: string;
  kind: "error" | "unhandledrejection" | "react_boundary";
}

const MAX_REPORTS_PER_SESSION = 10;
const DEDUPE_WINDOW_MS = 60_000;

let initialized = false;
let sessionReportCount = 0;
const recentlySent = new Map<string, number>();

function getSafePathname(): string {
  try {
    return (window.location?.pathname || "/").slice(0, 160);
  } catch {
    return "/";
  }
}

function isBrowserStorageExhaustedError(name: string, message: string): boolean {
  const nameLower = String(name || "").trim().toLowerCase();
  const lower = String(message || "").toLowerCase();
  return (
    lower.includes("file_error_no_space") ||
    lower.includes("indexeddb.leveldb") ||
    lower.includes("writablefileappend") ||
    (lower.includes("connection is closing because of") && lower.includes("io error")) ||
    (nameLower === "quotaexceedederror" && (lower.includes("indexeddb") || lower.includes("quota")))
  );
}

function shouldIgnoreNoise(name: string, message: string, stack?: string): boolean {
  const nameLower = String(name || "").trim().toLowerCase();
  const lower = message.toLowerCase();
  const stackLower = String(stack || "").toLowerCase();
  if (!lower.trim()) return true;
  if (isBrowserStorageExhaustedError(name, message)) {
    return true;
  }
  if (
    nameLower === "aborterror" ||
    lower === "aborterror" ||
    lower.includes("the user aborted a request") ||
    lower.includes("signal is aborted") ||
    lower.includes("aborted without reason")
  ) {
    return true;
  }
  if (
    lower.includes("messaging/unsupported-browser") ||
    lower.includes("messaging/indexed-db-unsupported") ||
    lower.includes("this browser doesn't support the api's required to use the firebase sdk")
  ) {
    return true;
  }
  if (lower.includes("resizeobserver loop")) return true;
  if (lower === "script error.") return true;
  if (
    lower.includes("websocket closed without opened") ||
    lower.includes("failed to connect to websocket") ||
    (lower.includes("websocket") && (lower.includes("vite") || lower.includes("hmr") || stackLower.includes("@vite/client")))
  ) {
    return true;
  }
  return false;
}

export function reportClientError(payload: Partial<ClientErrorPayload>): void {
  if (typeof window === "undefined") return;
  if (sessionReportCount >= MAX_REPORTS_PER_SESSION) return;

  const name = String(payload.name || "Error").trim().slice(0, 80);
  const message = String(payload.message || "").trim().slice(0, 320);
  if (shouldIgnoreNoise(name, message, payload.stack)) return;

  const route = payload.route ? String(payload.route).split("?")[0].slice(0, 160) : getSafePathname();
  const kind = payload.kind || "error";
  const dedupeKey = `${kind}|${name}|${route}|${message.slice(0, 120)}`;

  const now = Date.now();
  const lastSent = recentlySent.get(dedupeKey);
  if (lastSent && now - lastSent < DEDUPE_WINDOW_MS) {
    return;
  }
  recentlySent.set(dedupeKey, now);
  sessionReportCount += 1;

  const body = JSON.stringify({
    name,
    message,
    stack: typeof payload.stack === "string" ? payload.stack.slice(0, 1200) : undefined,
    route,
    component: payload.component ? String(payload.component).slice(0, 80) : undefined,
    kind,
  });

  const endpoint = "/api/observability/client-error";

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(endpoint, blob)) {
        return;
      }
    }
  } catch {
    // Fall back to keepalive fetch
  }

  try {
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {
      // Never cascade telemetry errors back into window error handlers
    });
  } catch {
    // Ignore transport failure
  }
}

export function initClientErrorTracking(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("error", (event: ErrorEvent) => {
    const err = event.error instanceof Error ? event.error : null;
    reportClientError({
      name: err?.name || "WindowError",
      message: err?.message || event.message || "Uncaught script error",
      stack: err?.stack,
      route: getSafePathname(),
      kind: "error",
    });
  });

  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const reasonObj = reason && typeof reason === "object" ? (reason as { name?: unknown; message?: unknown; stack?: unknown; code?: unknown }) : null;
    const name = typeof reasonObj?.name === "string" ? reasonObj.name : "UnhandledRejection";
    const message =
      typeof reasonObj?.message === "string"
        ? reasonObj.message
        : typeof reason === "string"
          ? reason
          : "Unhandled promise rejection";
    const stack = typeof reasonObj?.stack === "string" ? reasonObj.stack : undefined;

    if (isBrowserStorageExhaustedError(name, message)) {
      event.preventDefault();
      fallbackAuthToMemoryPersistence();
      return;
    }

    if (
      name.toLowerCase() === "aborterror" ||
      reasonObj?.code === 20 ||
      shouldIgnoreNoise(name, message, stack)
    ) {
      if (name.toLowerCase() === "aborterror" || reasonObj?.code === 20) {
        event.preventDefault();
      }
      return;
    }

    reportClientError({
      name,
      message,
      stack,
      route: getSafePathname(),
      kind: "unhandledrejection",
    });
  });
}
