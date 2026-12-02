import { auth } from "../lib/firebase";

/**
 * Structured error thrown by `apiFetchJson` when the server responds with a non-2xx status
 * or an unparseable error body.
 */
export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly payload: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.payload = payload;
  }
}

/**
 * Builds authenticated headers for protected backend API requests.
 * Attaches the Firebase ID Bearer token (when authenticated) and active preview token if present.
 */
export async function getApiAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch (err) {
      console.warn("[apiAuth] Could not obtain Firebase ID token:", err);
    }
  }

  if (typeof window !== "undefined") {
    try {
      const previewToken = window.localStorage.getItem("brokr_preview_token");
      if (previewToken) {
        headers["x-preview-token"] = previewToken;
      }
    } catch {
      // Ignore storage access errors in restricted iframe modes
    }
  }

  return headers;
}

export interface ApiJsonRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/**
 * Executes an authenticated JSON request with Firebase Bearer auth, safe JSON decoding
 * (won't throw SyntaxError on HTML 502/504 responses), and `AbortSignal` support.
 */
export async function apiFetchJson<T = unknown>(
  url: string,
  options: ApiJsonRequestOptions = {}
): Promise<T> {
  const { method = "GET", body, headers: extraHeaders = {}, signal } = options;

  const baseHeaders: Record<string, string> = { ...extraHeaders };
  if (body !== undefined && !baseHeaders["Content-Type"]) {
    baseHeaders["Content-Type"] = "application/json";
  }

  const headers = await getApiAuthHeaders(baseHeaders);
  const res = await fetch(url, {
    method,
    headers,
    signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { rawText };
    }
  }

  if (!res.ok) {
    const errRecord = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    const nestedErr =
      errRecord?.error && typeof errRecord.error === "object"
        ? (errRecord.error as Record<string, unknown>)
        : null;
    const msg =
      (typeof nestedErr?.message === "string" && nestedErr.message) ||
      (typeof errRecord?.error === "string" && errRecord.error) ||
      (typeof errRecord?.message === "string" && errRecord.message) ||
      `Eroare server (${res.status})`;
    throw new ApiRequestError(msg, res.status, parsed);
  }

  return parsed as T;
}

