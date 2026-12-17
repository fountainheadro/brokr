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
 * Returns true if the given error represents a cancelled/aborted async operation
 * (DOMException AbortError, Error with name === "AbortError", or standard fetch abort messages).
 */
export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object") {
    const rec = err as { name?: unknown; message?: unknown; code?: unknown };
    if (typeof rec.name === "string" && rec.name.trim().toLowerCase() === "aborterror") {
      return true;
    }
    if (rec.code === 20) {
      // Legacy DOMException.ABORT_ERR === 20
      return true;
    }
    if (typeof rec.message === "string") {
      const msg = rec.message.toLowerCase();
      if (
        msg === "aborterror" ||
        msg.includes("the user aborted a request") ||
        msg.includes("signal is aborted") ||
        msg.includes("aborted without reason")
      ) {
        return true;
      }
    }
  } else if (typeof err === "string") {
    const msg = err.toLowerCase();
    if (
      msg === "aborterror" ||
      msg.includes("the user aborted a request") ||
      msg.includes("signal is aborted")
    ) {
      return true;
    }
  }
  return false;
}

export function createAbortError(message = "Aborted"): Error {
  const err = new Error(message);
  err.name = "AbortError";
  return err;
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

  if (signal?.aborted) {
    throw createAbortError();
  }

  const baseHeaders: Record<string, string> = { ...extraHeaders };
  if (body !== undefined && !baseHeaders["Content-Type"]) {
    baseHeaders["Content-Type"] = "application/json";
  }

  const headers = await getApiAuthHeaders(baseHeaders);
  if (signal?.aborted) {
    throw createAbortError();
  }

  const res = await fetch(url, {
    method,
    headers,
    signal,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (signal?.aborted) {
    throw createAbortError();
  }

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

/**
 * Safely parses a Fetch `Response` body as JSON without throwing raw `Unexpected token '<'`
 * errors when a reverse proxy / gateway returns an HTML error page (e.g. 502/503/504).
 */
export async function safeParseJsonResponse<T = any>(
  res: Response,
  fallbackMessage = "Serverul a returnat un răspuns invalid. Vă rugăm să încercați din nou."
): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    if (!res.ok) {
      throw new ApiRequestError(`${fallbackMessage} (HTTP ${res.status})`, res.status);
    }
    return {} as T;
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    const isHtml = /^<(?:!doctype|html|head|body)\b/i.test(rawText.trim());
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiRequestError(
        `Serverul este temporar indisponibil sau cererea a expirat (HTTP ${res.status}). Reîncercați în câteva secunde.`,
        res.status,
        { rawText: rawText.slice(0, 200) }
      );
    }
    throw new ApiRequestError(
      isHtml
        ? `${fallbackMessage} Serverul a returnat o pagină HTML în loc de JSON (HTTP ${res.status}).`
        : `${fallbackMessage} (HTTP ${res.status})`,
      res.status,
      { rawText: rawText.slice(0, 200) }
    );
  }
}


