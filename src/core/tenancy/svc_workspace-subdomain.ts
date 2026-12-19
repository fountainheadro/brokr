const WORKSPACE_SUBDOMAIN_STORAGE_KEY = "brokr_workspace_subdomain";
const PATH_SUBDOMAIN_REGEX = /^\/a\/([a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?)(?:\/|$)/i;
const VALID_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

let fetchInterceptorInstalled = false;

export function isSharedOriginHostname(hostname?: string | null): boolean {
  const host = String(hostname || "")
    .trim()
    .toLowerCase()
    .split(":")[0]
    .replace(/\.$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".run.app") ||
    host.endsWith(".web.app") ||
    host.endsWith(".firebaseapp.com") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".netlify.app") ||
    host === "highline.ro" ||
    host === "www.highline.ro" ||
    host === "app.highline.ro"
  ) {
    return true;
  }
  return false;
}

/**
 * Extracts an explicit agency workspace slug from `/a/:subdomain` or `?tenant=:subdomain`.
 */
export function extractWorkspaceSubdomainFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  if (!isSharedOriginHostname(window.location.hostname)) return null;

  const pathMatch = window.location.pathname.match(PATH_SUBDOMAIN_REGEX);
  if (pathMatch && pathMatch[1]) {
    return pathMatch[1].toLowerCase();
  }

  // Also capture invalid `/a/<anything>` so invalid slugs explicitly return 404 instead of falling back
  const rawPathMatch = window.location.pathname.match(/^\/a\/([^/?#]+)/i);
  if (rawPathMatch && rawPathMatch[1]) {
    return decodeURIComponent(rawPathMatch[1]).trim().toLowerCase();
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const tenantParam = params.get("tenant");
    if (tenantParam && tenantParam.trim()) {
      return tenantParam.trim().toLowerCase();
    }
  } catch {
    // ignore malformed query strings
  }

  return null;
}

export function getActiveWorkspaceSubdomain(): string | null {
  if (typeof window === "undefined") return null;
  if (!isSharedOriginHostname(window.location.hostname)) return null;

  const fromUrl = extractWorkspaceSubdomainFromLocation();
  if (fromUrl) return fromUrl;

  try {
    const stored = window.sessionStorage.getItem(WORKSPACE_SUBDOMAIN_STORAGE_KEY);
    if (stored && VALID_SLUG_REGEX.test(stored)) {
      return stored;
    }
  } catch {
    // ignore storage restrictions
  }
  return null;
}

export function setActiveWorkspaceSubdomain(subdomain: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const clean = subdomain ? subdomain.trim().toLowerCase() : "";
    if (clean && VALID_SLUG_REGEX.test(clean) && isSharedOriginHostname(window.location.hostname)) {
      window.sessionStorage.setItem(WORKSPACE_SUBDOMAIN_STORAGE_KEY, clean);
      // If currently viewing `/a/<old-slug>`, keep browser URL aligned with the newly saved slug
      if (/^\/a\/[^/?#]+/i.test(window.location.pathname)) {
        const nextPath = window.location.pathname.replace(/^\/a\/[^/?#]+/i, `/a/${clean}`);
        if (nextPath !== window.location.pathname) {
          window.history.replaceState(null, "", `${nextPath}${window.location.search}${window.location.hash}`);
        }
      }
    } else {
      window.sessionStorage.removeItem(WORKSPACE_SUBDOMAIN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getWorkspaceSubdomainHeaders(): Record<string, string> {
  const slug = getActiveWorkspaceSubdomain();
  if (slug && VALID_SLUG_REGEX.test(slug)) {
    return { "X-Tenant-Subdomain": slug };
  }
  return {};
}

/**
 * Installs a lightweight, idempotent fetch wrapper on shared platform hosts so same-origin
 * `/api/*` requests automatically include `X-Tenant-Subdomain` when an agency workspace slug
 * is active (entered via `/a/:subdomain`).
 * Safely no-ops when the runtime defines `window.fetch` as a read-only/getter-only property.
 */
export function installWorkspaceSubdomainFetchInterceptor(): void {
  if (typeof window === "undefined" || fetchInterceptorInstalled) return;
  if (typeof window.fetch !== "function") return;
  fetchInterceptorInstalled = true;

  try {
    const desc =
      Object.getOwnPropertyDescriptor(window, "fetch") ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), "fetch");

    const canAssign = Boolean(desc && (desc.writable || typeof desc.set === "function"));
    const canRedefine = Boolean(!desc || desc.configurable);
    if (!canAssign && !canRedefine) {
      return;
    }

    const originalFetch = window.fetch.bind(window);
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      try {
        const slug = getActiveWorkspaceSubdomain();
        if (slug && VALID_SLUG_REGEX.test(slug)) {
          const rawUrl =
            typeof input === "string"
              ? input
              : input instanceof URL
                ? input.toString()
                : input.url;

          const isSameOriginApi =
            rawUrl.startsWith("/api/") ||
            rawUrl.startsWith(`${window.location.origin}/api/`);

          if (isSameOriginApi) {
            const headers = new Headers(
              init?.headers || (input instanceof Request ? input.headers : undefined)
            );
            if (!headers.has("X-Tenant-Subdomain") && !headers.has("x-tenant-subdomain")) {
              headers.set("X-Tenant-Subdomain", slug);
            }
            return originalFetch(input, { ...init, headers });
          }
        }
      } catch {
        // Fall through cleanly to native fetch
      }
      return originalFetch(input, init);
    };

    if (canAssign) {
      window.fetch = wrappedFetch;
    } else if (canRedefine) {
      Object.defineProperty(window, "fetch", {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
    }
  } catch {
    // Sandboxed runtimes (e.g. getter-only window.fetch) fall back to explicit header helpers
  }
}
