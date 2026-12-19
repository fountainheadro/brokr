import crypto from "crypto";
import { resolveCname, resolveTxt } from "dns/promises";
import { AppError, NotFoundError, ValidationError } from "../errors/app_error";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import { PlatformSettingsService } from "../platform/svc_platform-settings";
import {
  DEFAULT_PLATFORM_ROOT_DOMAIN,
  TenantResolutionService,
  isSharedPlatformHost,
  resolveEffectiveRootDomain,
} from "./svc_tenant-resolution";
import type { CustomDomainStatus, TenantRecord } from "./typ_tenant-context";

const DNS_LOOKUP_TIMEOUT_MS = 5_000;
const FQDN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

const BLOCKED_SUFFIXES = [
  ".local",
  ".localhost",
  ".internal",
  ".lan",
  ".home",
  ".run.app",
  ".web.app",
  ".firebaseapp.com",
  ".vercel.app",
  ".netlify.app",
];

export interface DnsInstructionRecord {
  type: "CNAME" | "TXT";
  host: string;
  value: string;
  purpose: string;
}

export interface DnsVerificationCheckResult {
  verified: boolean;
  cnameMatched: boolean;
  txtMatched: boolean;
  observedCnames: string[];
  observedTxtValues: string[];
  expectedCnameTarget: string;
  expectedTxtHost: string;
  expectedTxtValue: string;
  checkedAt: string;
  errorMessage: string | null;
}

export interface AgencyDomainSummary {
  tenantId: string;
  agencyName: string;
  rootDomain: string;
  subdomain: string;
  subdomainUrl: string;
  workspacePath: string;
  activeSubdomainUrl: string;
  isWildcardSubdomainHost: boolean;
  customDomain: string | null;
  customDomainStatus: CustomDomainStatus | null;
  customDomainVerifiedAt: string | null;
  customDomainLastCheckedAt: string | null;
  customDomainLastError: string | null;
  verificationToken: string | null;
  dnsInstructions: DnsInstructionRecord[];
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

function getEffectiveRootDomain(requestHost?: string | null): string {
  const settings = PlatformSettingsService.getSettings();
  if (settings.configuredRootDomain && settings.configuredRootDomain.trim()) {
    return settings.configuredRootDomain.trim().toLowerCase();
  }
  return resolveEffectiveRootDomain(requestHost) || DEFAULT_PLATFORM_ROOT_DOMAIN;
}

/**
 * Builds the guaranteed-working agency workspace URL for the current deployment host:
 * - If the request already arrived on a real wildcard subdomain host (`<slug>.<rootDomain>`
 *   other than `app.`, `www.`, `admin.`), returns `https://<subdomain>.<rootDomain>`.
 * - Otherwise (Firebase Hosting `app.highline.ro`, `highline.ro`, `*.web.app`, Cloud Run `*.run.app`,
 *   or local dev), returns `${origin}/a/${subdomain}` over the verified HTTPS host so the link
 *   works immediately without TLS mismatch or Firebase "Site Not Found" errors.
 */
function buildActiveSubdomainUrl(
  subdomain: string,
  rootDomain: string,
  requestHost?: string | null
): { workspacePath: string; activeSubdomainUrl: string; isWildcardSubdomainHost: boolean } {
  const cleanSub = String(subdomain || "").trim().toLowerCase();
  const workspacePath = `/a/${cleanSub}`;
  const rawHostTrimmed = String(requestHost || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .replace(/\.$/, "");
  const normalizedHost = TenantResolutionService.normalizeHost(rawHostTrimmed);

  const isRealWildcardHost =
    Boolean(normalizedHost && rootDomain) &&
    normalizedHost.endsWith(`.${rootDomain}`) &&
    !isSharedPlatformHost(normalizedHost) &&
    normalizedHost !== `admin.${rootDomain}`;

  if (isRealWildcardHost) {
    return {
      workspacePath,
      activeSubdomainUrl: `https://${cleanSub}.${rootDomain}`,
      isWildcardSubdomainHost: true,
    };
  }

  if (rawHostTrimmed) {
    const isLocal =
      normalizedHost === "localhost" ||
      normalizedHost === "127.0.0.1" ||
      normalizedHost.endsWith(".local");
    const protocol = isLocal ? "http" : "https";
    return {
      workspacePath,
      activeSubdomainUrl: `${protocol}://${rawHostTrimmed}${workspacePath}`,
      isWildcardSubdomainHost: false,
    };
  }

  return {
    workspacePath,
    activeSubdomainUrl: `https://app.${rootDomain}${workspacePath}`,
    isWildcardSubdomainHost: false,
  };
}

/**
 * Normalizes and validates a third-party agency custom hostname.
 * Blocks IP literals, localhost, private/cloud suffixes, and the platform's own root domain.
 */
export function normalizeAndValidateCustomDomain(rawDomain: string, rootDomain: string): string {
  const cleaned = String(rawDomain || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split("?")[0]
    .split("#")[0]
    .split(":")[0]
    .replace(/\.$/, "");

  if (!cleaned) {
    throw new ValidationError("Introduceți un domeniu valid (ex: crm.agentia-ta.ro).");
  }
  if (cleaned.length > 253) {
    throw new ValidationError("Domeniul introdus depășește lungimea maximă permisă (253 caractere).");
  }
  if (cleaned === "localhost" || IPV4_REGEX.test(cleaned) || cleaned.includes(":")) {
    throw new ValidationError("Adresele IP și localhost nu pot fi configurate ca domeniu personalizat.");
  }
  if (BLOCKED_SUFFIXES.some((suffix) => cleaned.endsWith(suffix))) {
    throw new ValidationError("Domeniile interne sau efemere de cloud nu pot fi folosite ca domenii personalizate.");
  }
  if (!FQDN_REGEX.test(cleaned)) {
    throw new ValidationError(
      "Format domeniu invalid. Folosiți un domeniu complet valid (ex: crm.agentia-ta.ro)."
    );
  }

  const normalizedRoot = rootDomain.trim().toLowerCase();
  if (normalizedRoot && (cleaned === normalizedRoot || cleaned.endsWith(`.${normalizedRoot}`))) {
    throw new ValidationError(
      `Domeniile sub "${normalizedRoot}" sunt rezervate subdomeniilor platformei. Introduceți domeniul propriu al agenției.`
    );
  }

  return cleaned;
}

/**
 * Generates a deterministic DNS TXT ownership verification token for a (tenantId, customDomain) pair.
 */
export function computeDomainVerificationToken(tenantId: string, customDomain: string): string {
  const digest = crypto
    .createHash("sha256")
    .update(`highline-domain-verify::${tenantId}::${customDomain.toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
  return `hlv-${digest}`;
}

export function buildDnsInstructions(
  customDomain: string,
  verificationToken: string,
  rootDomain: string
): DnsInstructionRecord[] {
  return [
    {
      type: "CNAME",
      host: customDomain,
      value: rootDomain,
      purpose: "Direcționează traficul HTTPS al domeniului către serverele platformei.",
    },
    {
      type: "TXT",
      host: `_highline-verify.${customDomain}`,
      value: verificationToken,
      purpose: "Confirmă dreptul de proprietate asupra domeniului înainte de activare.",
    },
  ];
}

/**
 * Performs live DNS lookups (CNAME + TXT) via Node's native `dns/promises` resolver.
 */
export async function verifyCustomDomainDnsAsync(
  customDomain: string,
  expectedToken: string,
  rootDomain: string
): Promise<DnsVerificationCheckResult> {
  const checkedAt = new Date().toISOString();
  const normalizedTarget = rootDomain.trim().toLowerCase().replace(/\.$/, "");
  const expectedTxtHost = `_highline-verify.${customDomain}`;

  const [rawCnames, rawTxtApex, rawTxtSub] = await Promise.all([
    withTimeout(resolveCname(customDomain), DNS_LOOKUP_TIMEOUT_MS, [] as string[]),
    withTimeout(resolveTxt(customDomain), DNS_LOOKUP_TIMEOUT_MS, [] as string[][]),
    withTimeout(resolveTxt(expectedTxtHost), DNS_LOOKUP_TIMEOUT_MS, [] as string[][]),
  ]);

  const observedCnames = rawCnames.map((entry) => String(entry).trim().toLowerCase().replace(/\.$/, ""));
  const observedTxtValues = [...rawTxtSub, ...rawTxtApex]
    .map((chunks) => chunks.join("").trim())
    .filter(Boolean);

  const cnameMatched = observedCnames.some(
    (target) => target === normalizedTarget || target.endsWith(`.${normalizedTarget}`)
  );
  const txtMatched = observedTxtValues.some((value) => value === expectedToken);

  // Domain ownership is verified when either the exact TXT token is published OR CNAME points directly to the platform root domain.
  const verified = txtMatched || cnameMatched;

  let errorMessage: string | null = null;
  if (!verified) {
    errorMessage = `Nu s-a detectat încă înregistrarea DNS pentru "${customDomain}". Adăugați CNAME către "${normalizedTarget}" sau TXT "${expectedTxtHost}" = "${expectedToken}" și reîncercați după propagare.`;
  }

  return {
    verified,
    cnameMatched,
    txtMatched,
    observedCnames,
    observedTxtValues,
    expectedCnameTarget: normalizedTarget,
    expectedTxtHost,
    expectedTxtValue: expectedToken,
    checkedAt,
    errorMessage,
  };
}

export class DomainVerificationService {
  public static getAgencyDomainSummary(
    tenantId: string,
    requestHost?: string | null
  ): AgencyDomainSummary {
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundError("Agenția", tenantId);
    }

    const rootDomain = getEffectiveRootDomain(requestHost);
    const customDomain = tenant.customDomain ? TenantResolutionService.normalizeHost(tenant.customDomain) : null;
    const verificationToken = customDomain
      ? tenant.customDomainVerificationToken || computeDomainVerificationToken(tenant.id, customDomain)
      : null;

    const customDomainStatus: CustomDomainStatus | null = customDomain
      ? tenant.customDomainStatus || "verified"
      : null;

    const { workspacePath, activeSubdomainUrl, isWildcardSubdomainHost } =
      buildActiveSubdomainUrl(tenant.subdomain, rootDomain, requestHost);

    return {
      tenantId: tenant.id,
      agencyName: tenant.name,
      rootDomain,
      subdomain: tenant.subdomain,
      subdomainUrl: `https://${tenant.subdomain}.${rootDomain}`,
      workspacePath,
      activeSubdomainUrl,
      isWildcardSubdomainHost,
      customDomain,
      customDomainStatus,
      customDomainVerifiedAt: tenant.customDomainVerifiedAt || null,
      customDomainLastCheckedAt: tenant.customDomainLastCheckedAt || null,
      customDomainLastError: tenant.customDomainLastError || null,
      verificationToken,
      dnsInstructions:
        customDomain && verificationToken
          ? buildDnsInstructions(customDomain, verificationToken, rootDomain)
          : [],
    };
  }

  /**
   * Checks live cross-agency availability for a candidate platform subdomain for the current agency.
   */
  public static async checkAgencySubdomainAvailabilityAsync(
    tenantId: string,
    rawSubdomain: string,
    requestHost?: string | null
  ): Promise<{
    available: boolean;
    normalized: string;
    subdomainUrl: string;
    activeSubdomainUrl: string;
    workspacePath: string;
    reason?: string;
    conflictType?: "invalid" | "reserved" | "taken";
  }> {
    const rootDomain = getEffectiveRootDomain(requestHost);
    const check = await TenantResolutionService.checkSubdomainAvailabilityAsync(
      rawSubdomain,
      tenantId
    );
    const slug = check.normalized;
    const { workspacePath, activeSubdomainUrl } = slug
      ? buildActiveSubdomainUrl(slug, rootDomain, requestHost)
      : { workspacePath: "", activeSubdomainUrl: "" };

    return {
      available: check.available,
      normalized: slug,
      subdomainUrl: slug ? `https://${slug}.${rootDomain}` : "",
      activeSubdomainUrl,
      workspacePath,
      reason: check.reason,
      conflictType: check.conflictType,
    };
  }

  /**
   * Self-service Agency Admin update for the agency's platform subdomain.
   * Enforces strict format validation and cross-agency uniqueness via `/tenant_subdomains/{slug}`.
   */
  public static async updateAgencySubdomainAsync(
    tenantId: string,
    rawSubdomain: string,
    actorEmail: string,
    requestHost?: string | null
  ): Promise<AgencyDomainSummary> {
    await TenantResolutionService.hydrateSingleTenantFromFirestore(tenantId, 0).catch(() => null);
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundError("Agenția", tenantId);
    }

    const availability = await TenantResolutionService.checkSubdomainAvailabilityAsync(
      rawSubdomain,
      tenantId
    );
    if (!availability.available) {
      if (availability.conflictType === "taken") {
        throw new AppError({
          message:
            availability.reason ||
            `Subdomeniul „${availability.normalized}” este deja folosit de o altă agenție.`,
          code: "CONFLICT",
          statusCode: 409,
        });
      }
      throw new ValidationError(availability.reason || "Subdomeniu invalid.");
    }

    const nextSubdomain = availability.normalized;
    const { previousSubdomain } = await TenantResolutionService.updateTenantSubdomainAsync(
      tenantId,
      nextSubdomain
    );

    if (previousSubdomain !== nextSubdomain) {
      await PlatformAuditLogRepository.record({
        action: "domain_mapping_updated",
        actorId: actorEmail,
        actorEmail,
        targetType: "agency",
        targetId: tenant.id,
        tenantId: tenant.id,
        details: {
          previousSubdomain,
          newSubdomain: nextSubdomain,
          updatedBy: "agency_admin",
        },
      });
    }

    return this.getAgencyDomainSummary(tenant.id, requestHost);
  }

  /**
   * Sets or removes an agency's custom domain.
   * Always resets customDomainStatus to "unverified" on change until live DNS verification succeeds.
   */
  public static async setAgencyCustomDomainAsync(
    tenantId: string,
    rawCustomDomain: string | null | undefined,
    actorEmail: string,
    requestHost?: string | null
  ): Promise<AgencyDomainSummary> {
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundError("Agenția", tenantId);
    }

    const rootDomain = getEffectiveRootDomain(requestHost);
    const trimmed = typeof rawCustomDomain === "string" ? rawCustomDomain.trim() : "";

    if (!trimmed) {
      const updated: TenantRecord = {
        ...tenant,
        customDomain: undefined,
        customDomainStatus: undefined,
        customDomainVerificationToken: undefined,
        customDomainVerifiedAt: null,
        customDomainLastCheckedAt: null,
        customDomainLastError: null,
        updatedAt: new Date().toISOString(),
      };
      delete updated.customDomain;
      delete updated.customDomainStatus;
      delete updated.customDomainVerificationToken;

      await TenantResolutionService.saveTenantAsync(updated, "");
      await PlatformAuditLogRepository.record({
        action: "domain_mapping_updated",
        actorId: actorEmail,
        actorEmail,
        targetType: "agency",
        targetId: tenant.id,
        tenantId: tenant.id,
        details: { previousCustomDomain: tenant.customDomain || null, newCustomDomain: null },
      });

      return this.getAgencyDomainSummary(tenant.id, requestHost);
    }

    const normalizedDomain = normalizeAndValidateCustomDomain(trimmed, rootDomain);

    // Check collision with other agencies
    const collision = TenantResolutionService.findTenantByCustomDomain(normalizedDomain);
    if (collision && collision.id !== tenant.id) {
      throw new AppError({
        message: `Domeniul "${normalizedDomain}" este deja asociat unei alte agenții.`,
        code: "CONFLICT",
        statusCode: 409,
      });
    }

    const token = computeDomainVerificationToken(tenant.id, normalizedDomain);
    const isUnchangedAndVerified =
      tenant.customDomain &&
      TenantResolutionService.normalizeHost(tenant.customDomain) === normalizedDomain &&
      tenant.customDomainStatus === "verified";

    const updated: TenantRecord = {
      ...tenant,
      customDomain: normalizedDomain,
      customDomainStatus: isUnchangedAndVerified ? "verified" : "unverified",
      customDomainVerificationToken: token,
      customDomainVerifiedAt: isUnchangedAndVerified ? tenant.customDomainVerifiedAt || null : null,
      customDomainLastCheckedAt: null,
      customDomainLastError: null,
      updatedAt: new Date().toISOString(),
    };

    await TenantResolutionService.saveTenantAsync(updated, normalizedDomain);

    await PlatformAuditLogRepository.record({
      action: "domain_mapping_updated",
      actorId: actorEmail,
      actorEmail,
      targetType: "agency",
      targetId: tenant.id,
      tenantId: tenant.id,
      details: {
        previousCustomDomain: tenant.customDomain || null,
        newCustomDomain: normalizedDomain,
        status: updated.customDomainStatus,
      },
    });

    return this.getAgencyDomainSummary(tenant.id, requestHost);
  }

  /**
   * Executes live DNS verification for the agency's configured custom domain.
   * Super Admins may pass `forceVerify: true` after manual DNS/Cloudflare verification.
   */
  public static async verifyAgencyCustomDomainAsync(
    tenantId: string,
    options: {
      forceVerify?: boolean;
      actorEmail: string;
      requestHost?: string | null;
    }
  ): Promise<{ summary: AgencyDomainSummary; check: DnsVerificationCheckResult | null }> {
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundError("Agenția", tenantId);
    }
    if (!tenant.customDomain) {
      throw new ValidationError("Această agenție nu are niciun domeniu personalizat configurat.");
    }

    const rootDomain = getEffectiveRootDomain(options.requestHost);
    const customDomain = TenantResolutionService.normalizeHost(tenant.customDomain);
    const token =
      tenant.customDomainVerificationToken || computeDomainVerificationToken(tenant.id, customDomain);
    const now = new Date().toISOString();

    if (options.forceVerify) {
      const updated: TenantRecord = {
        ...tenant,
        customDomain,
        customDomainStatus: "verified",
        customDomainVerificationToken: token,
        customDomainVerifiedAt: now,
        customDomainLastCheckedAt: now,
        customDomainLastError: null,
        updatedAt: now,
      };
      await TenantResolutionService.saveTenantAsync(updated, customDomain);

      await PlatformAuditLogRepository.record({
        action: "domain_mapping_updated",
        actorId: options.actorEmail,
        actorEmail: options.actorEmail,
        targetType: "agency",
        targetId: tenant.id,
        tenantId: tenant.id,
        details: {
          customDomain,
          verified: true,
          forceVerify: true,
        },
      });

      return {
        summary: this.getAgencyDomainSummary(tenant.id, options.requestHost),
        check: null,
      };
    }

    const check = await verifyCustomDomainDnsAsync(customDomain, token, rootDomain);

    const updated: TenantRecord = {
      ...tenant,
      customDomain,
      customDomainStatus: check.verified ? "verified" : "error",
      customDomainVerificationToken: token,
      customDomainVerifiedAt: check.verified ? now : tenant.customDomainVerifiedAt || null,
      customDomainLastCheckedAt: check.checkedAt,
      customDomainLastError: check.errorMessage,
      updatedAt: now,
    };

    await TenantResolutionService.saveTenantAsync(updated, customDomain);

    await PlatformAuditLogRepository.record({
      action: "domain_mapping_updated",
      actorId: options.actorEmail,
      actorEmail: options.actorEmail,
      targetType: "agency",
      targetId: tenant.id,
      tenantId: tenant.id,
      details: {
        customDomain,
        verified: check.verified,
        cnameMatched: check.cnameMatched,
        txtMatched: check.txtMatched,
      },
    });

    return {
      summary: this.getAgencyDomainSummary(tenant.id, options.requestHost),
      check,
    };
  }

  /**
   * Super Admin update for an agency's subdomain and/or custom domain with full validation & collision checks.
   */
  public static async updatePlatformTenantDomainAsync(
    tenantId: string,
    updates: {
      subdomain?: string;
      customDomain?: string | null;
    },
    actorEmail: string,
    requestHost?: string | null
  ): Promise<AgencyDomainSummary> {
    const tenant = TenantResolutionService.getTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundError("Agenția", tenantId);
    }

    let nextSubdomain = tenant.subdomain;
    if (typeof updates.subdomain === "string" && updates.subdomain.trim()) {
      const availability = await TenantResolutionService.checkSubdomainAvailabilityAsync(
        updates.subdomain,
        tenant.id
      );
      if (!availability.available) {
        if (availability.conflictType === "taken") {
          throw new AppError({
            message:
              availability.reason ||
              `Subdomeniul „${availability.normalized}” este deja folosit de o altă agenție.`,
            code: "CONFLICT",
            statusCode: 409,
          });
        }
        throw new ValidationError(availability.reason || "Subdomeniu invalid.");
      }
      nextSubdomain = availability.normalized;
    }

    if (nextSubdomain !== tenant.subdomain) {
      const { previousSubdomain } = await TenantResolutionService.updateTenantSubdomainAsync(
        tenant.id,
        nextSubdomain
      );

      await PlatformAuditLogRepository.record({
        action: "domain_mapping_updated",
        actorId: actorEmail,
        actorEmail,
        targetType: "agency",
        targetId: tenant.id,
        tenantId: tenant.id,
        details: {
          previousSubdomain,
          newSubdomain: nextSubdomain,
        },
      });
    }

    if (updates.customDomain !== undefined) {
      return this.setAgencyCustomDomainAsync(
        tenant.id,
        updates.customDomain,
        actorEmail,
        requestHost
      );
    }

    return this.getAgencyDomainSummary(tenant.id, requestHost);
  }
}
