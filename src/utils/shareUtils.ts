import {
  DEFAULT_PLATFORM_ROOT_DOMAIN,
  extractRootDomainFromHost,
} from "../core/tenancy/svc_tenant-resolution";
import { DEFAULT_DEV_TENANT } from "../core/tenancy/typ_tenant-context";
import { isAgencyLeadId, isAgencyPropertyId, isDailyLeadId } from "./leadIdUtils";

export type ShareEntityKind = "lead" | "property";

export interface ShareTargetInput {
  id?: string | null;
  propertyId?: string | null;
  sourcePropertyId?: string | null;
  status?: string | null;
  title?: string | null;
  notes?: string | null;
  isSharedLead?: boolean | null;
}

export interface ShareUrlOptions {
  entityKind?: ShareEntityKind;
  rootDomain?: string | null;
  agencySubdomain?: string | null;
}

interface ShareDomainContextState {
  rootDomain: string | null;
  agencySubdomain: string | null;
}

const RESERVED_NON_AGENCY_SUBDOMAINS = new Set(["www", "app", "admin", "api", "cdn", "static"]);

const LEAD_ONLY_STATUSES = new Set([
  "Nou",
  "Calificat",
  "InLucru",
  "Convertit",
  "Pierdut",
  "Inactiv",
  "Noi",
  "ListaMea",
  "Pierdute",
  "Nevalidata",
  "Calificata",
  "Lead-uri",
  "Intrata",
  "Sterse",
]);

const PROPERTY_STATUSES = new Set([
  "Disponibile",
  "Prospectare",
  "Portofoliu",
  "Convertite",
  "Arhivate",
  "Noua",
  "Colaborare",
  "Vizionare",
  "Ofertare",
  "Antecontract",
  "Contract",
  "Activa",
  "InNegociere",
  "Finalizata",
  "Arhiva",
]);

const shareDomainContext: ShareDomainContextState = {
  rootDomain: null,
  agencySubdomain: null,
};

function sanitizeDomainPart(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = String(value)
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/\.$/, "")
    .toLowerCase();
  return cleaned || null;
}

function sanitizeSubdomain(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = String(value)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .split(".")[0]
    .replace(/[^a-z0-9-]/g, "");
  if (!cleaned || RESERVED_NON_AGENCY_SUBDOMAINS.has(cleaned)) return null;
  return cleaned;
}

/**
 * Synchronized by TenantProvider whenever the active agency or platform root domain resolves/changes
 * (including Super Admin agency preview switching).
 */
export function setShareDomainContext(ctx: {
  rootDomain?: string | null;
  agencySubdomain?: string | null;
}): void {
  if (ctx.rootDomain !== undefined) {
    shareDomainContext.rootDomain = sanitizeDomainPart(ctx.rootDomain);
  }
  if (ctx.agencySubdomain !== undefined) {
    shareDomainContext.agencySubdomain = sanitizeSubdomain(ctx.agencySubdomain);
  }
}

/**
 * Automatically reads the main CRM root domain (e.g. "highline.ro") without hardcoding "app.highline.ro".
 */
export function getMainCrmDomain(overrideRootDomain?: string | null): string {
  const explicit = sanitizeDomainPart(overrideRootDomain);
  if (explicit) {
    return extractRootDomainFromHost(explicit) || explicit;
  }

  if (shareDomainContext.rootDomain) {
    return extractRootDomainFromHost(shareDomainContext.rootDomain) || shareDomainContext.rootDomain;
  }

  if (typeof window !== "undefined" && window.location?.hostname) {
    const detected = extractRootDomainFromHost(window.location.hostname);
    if (detected) return detected;
  }

  return DEFAULT_PLATFORM_ROOT_DOMAIN;
}

/**
 * Resolves the active agency subdomain (e.g. "agency-a", "zenith", "agency") dynamically.
 */
export function getCurrentAgencySubdomain(
  overrideSubdomain?: string | null,
  rootDomain?: string | null
): string {
  const explicit = sanitizeSubdomain(overrideSubdomain);
  if (explicit) return explicit;

  if (shareDomainContext.agencySubdomain) {
    return shareDomainContext.agencySubdomain;
  }

  if (typeof window !== "undefined" && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    const resolvedRoot = getMainCrmDomain(rootDomain);
    if (resolvedRoot && host.endsWith(`.${resolvedRoot}`)) {
      const sub = sanitizeSubdomain(host.slice(0, -(resolvedRoot.length + 1)));
      if (sub) return sub;
    }
  }

  return sanitizeSubdomain(DEFAULT_DEV_TENANT.subdomain) || "agency";
}

/**
 * Classifies a share target into its canonical entity kind ("lead" | "property").
 */
export function detectShareEntityKind(
  target: string | ShareTargetInput | null | undefined,
  explicitKind?: ShareEntityKind
): ShareEntityKind {
  if (explicitKind) return explicitKind;

  if (typeof target === "string") {
    const upper = target.trim().toUpperCase();
    if (isAgencyPropertyId(upper)) return "property";
    if (isAgencyLeadId(upper) || isDailyLeadId(upper)) return "lead";
    return "property";
  }

  if (!target) return "property";

  const code = String(target.propertyId || "").trim().toUpperCase();
  const status = String(target.status || "");

  if (isAgencyPropertyId(code) || PROPERTY_STATUSES.has(status)) {
    return "property";
  }

  if (target.isSharedLead || isDailyLeadId(code)) {
    return "lead";
  }

  if (LEAD_ONLY_STATUSES.has(status) || isAgencyLeadId(code)) {
    return "lead";
  }

  return "property";
}

/**
 * Determines whether a share target belongs to the global platform pool
 * (served at `https://<rootDomain>/share/2026-11-14-13454` and stored under `global__<CODE>`)
 * vs an agency property or lead
 * (served at `https://<agencySubdomain>.<rootDomain>/share/<ID>` and stored under `<tenantId>__<CODE>`).
 */
export function isUnprocessedPublicLead(
  target: string | ShareTargetInput | null | undefined,
  explicitKind?: ShareEntityKind
): boolean {
  if (explicitKind === "property") {
    return false;
  }

  if (typeof target === "string") {
    const trimmed = target.trim();
    if (!trimmed) return false;
    if (isDailyLeadId(trimmed)) return true;
    if (isAgencyLeadId(trimmed) || isAgencyPropertyId(trimmed)) return false;
    return false;
  }

  if (!target) return false;

  const code = String(target.propertyId || "").trim().toUpperCase();
  const status = String(target.status || "").trim();

  // Agency properties (PR.../PS...) and agency leads (LR.../LB...) ALWAYS live on the agency subdomain.
  if (isAgencyPropertyId(code) || PROPERTY_STATUSES.has(status) || isAgencyLeadId(code)) {
    return false;
  }

  // Global pool properties with daily IDs (e.g. 2026-11-14-13454) live on the root domain
  if (isDailyLeadId(code) || target.isSharedLead === true) {
    return true;
  }

  return false;
}

/**
 * Extracts the public share code used after `/share/`:
 * prefers the clean entity code (e.g. `2026-11-14-13454`, `P1234`, `L23`)
 * instead of internal/Firestore document IDs.
 */
export function resolveShareCode(
  target: string | ShareTargetInput | null | undefined
): string {
  if (!target) return "";
  if (typeof target === "string") return target.trim();

  const entityCode = String(target.propertyId || "").trim();
  if (entityCode) {
    return entityCode;
  }

  return String(target.id || "").trim();
}

/**
 * Builds the canonical external public share URL:
 * - Global pool properties (`2026-11-14-13454`): `https://<mainDomain>/share/2026-11-14-13454`
 * - Agency properties (`Disponibile`, `Prospectare`, `Portofoliu` — `P1234` or `L23`) & agency leads:
 *   `https://<agencySubdomain>.<mainDomain>/share/<codeId>`
 */
export function getPublicShareUrl(
  target: string | ShareTargetInput | null | undefined,
  options?: ShareUrlOptions
): string {
  const code = resolveShareCode(target);
  const encodedCode = code ? encodeURIComponent(code) : "";
  const rootDomain = getMainCrmDomain(options?.rootDomain);

  if (isUnprocessedPublicLead(target, options?.entityKind)) {
    return `https://${rootDomain}/share/${encodedCode}`;
  }

  const agencySubdomain = getCurrentAgencySubdomain(options?.agencySubdomain, rootDomain);
  return `https://${agencySubdomain}.${rootDomain}/share/${encodedCode}`;
}
