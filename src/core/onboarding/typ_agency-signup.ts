import type { ModuleId } from "../subscription/typ_subscription";

export type AgencySignupStatus = "pending" | "approved" | "rejected";
export type AgencySignupSelectionMode = "plan" | "custom";

export interface AgencySignupRequest {
  id: string;
  applicantUid: string;
  applicantEmail: string;
  applicantName: string;
  agencyName: string;
  companyCui: string;
  phone: string;
  requestedSubdomain: string;
  selectionMode: AgencySignupSelectionMode;
  requestedPlanId: string;
  requestedModules: ModuleId[];
  estimatedMonthlyPrice: number;
  currency: string;
  notes: string;
  status: AgencySignupStatus;
  rejectionReason: string;
  provisionedTenantId: string;
  provisionedSubdomain: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAgencySignupInput {
  agencyName: string;
  companyCui?: string;
  phone?: string;
  requestedSubdomain: string;
  selectionMode: AgencySignupSelectionMode;
  requestedPlanId?: string;
  requestedModules?: string[];
  notes?: string;
}

export interface ApproveAgencySignupInput {
  subdomain?: string;
  selectionMode?: AgencySignupSelectionMode;
  planId?: string;
  customModules?: string[];
  trialDays?: number;
  startAsActive?: boolean;
}

export const RESERVED_SUBDOMAINS = new Set<string>([
  "admin",
  "api",
  "app",
  "auth",
  "agency",
  "billing",
  "blog",
  "brokr",
  "cdn",
  "crm",
  "dashboard",
  "demo",
  "dev",
  "docs",
  "ftp",
  "help",
  "highline",
  "internal",
  "login",
  "mail",
  "media",
  "ns1",
  "ns2",
  "onboarding",
  "panel",
  "platform",
  "portal",
  "register",
  "root",
  "share",
  "signin",
  "signup",
  "smtp",
  "staging",
  "static",
  "status",
  "support",
  "system",
  "test",
  "www",
]);

export interface SubdomainValidationResult {
  valid: boolean;
  normalized: string;
  reason?: string;
}

/**
 * Normalizes and validates an agency subdomain slug (3-32 lowercase alphanumeric + internal hyphens).
 */
export function normalizeAndValidateSubdomain(raw: string): SubdomainValidationResult {
  const normalized = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");

  if (!normalized || normalized.length < 3) {
    return {
      valid: false,
      normalized,
      reason: "Subdomeniul trebuie să conțină cel puțin 3 caractere (litere mici, cifre sau cratimă).",
    };
  }

  if (normalized.length > 32) {
    return {
      valid: false,
      normalized,
      reason: "Subdomeniul poate avea cel mult 32 de caractere.",
    };
  }

  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: "Subdomeniul trebuie să înceapă și să se termine cu o literă sau o cifră.",
    };
  }

  if (normalized.includes("--")) {
    return {
      valid: false,
      normalized,
      reason: "Subdomeniul nu poate conține două cratime consecutive.",
    };
  }

  if (RESERVED_SUBDOMAINS.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: `Subdomeniul „${normalized}” este rezervat de platformă.`,
    };
  }

  return { valid: true, normalized };
}
