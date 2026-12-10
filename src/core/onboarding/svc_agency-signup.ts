import crypto from "crypto";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { GcpAuthService } from "../gcp/svc_gcp-auth";
import { TenantResolutionService, getPlatformRootDomain, resolveEffectiveRootDomain } from "../tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../tenancy/svc_tenant-membership";
import { TenantRecord } from "../tenancy/typ_tenant-context";
import { PlanService } from "../subscription/svc_plan";
import { ModuleCatalogService } from "../subscription/svc_module";
import { SubscriptionRepository } from "../subscription/repo_subscription";
import { AgencySubscriptionRecord, ModuleId } from "../subscription/typ_subscription";
import {
  CORE_FREE_MODULES,
  PRIMARY_SELLABLE_MODULE_IDS,
  isValidModuleId,
  normalizeEffectiveModules,
} from "../subscription/cfg_modules";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import { PlatformAdminService } from "../platform/svc_platform-admin";
import { TransactionalEmailService } from "../notifications/svc_transactional-email";
import { AppError, NotFoundError, ValidationError } from "../errors/app_error";

function createConflictError(message: string): AppError {
  return new AppError({ message, code: "CONFLICT", statusCode: 409 });
}
import {
  AgencySignupRequest,
  AgencySignupStatus,
  ApproveAgencySignupInput,
  CreateAgencySignupInput,
  normalizeAndValidateSubdomain,
} from "./typ_agency-signup";

const COL_AGENCY_SIGNUPS = "agency_signups";

export interface SignupApplicantIdentity {
  uid: string;
  email: string;
  name?: string;
}

export interface SignupReviewerIdentity {
  uid: string;
  email: string;
  role?: string;
}

export class AgencySignupService {
  private static canListAllSignupsInCurrentContext(): boolean {
    if (GcpAuthService.isAnyServerAuthConfigured()) return true;
    const reqAuth = PersistentStoreService.getRequestAuth();
    if (!reqAuth || reqAuth.emailVerified === false) return false;
    return PlatformAdminService.isPlatformAdmin(reqAuth.uid, reqAuth.email);
  }

  private static estimateCustomMonthlyPrice(modules: ModuleId[]): number {
    const defs = ModuleCatalogService.getAllModules();
    const priceById = new Map<string, number>();
    for (const def of defs) {
      priceById.set(def.id, def.isCoreFree ? 0 : Number(def.addonPriceMonthly || 0));
    }
    let total = 0;
    for (const mod of modules) {
      if (CORE_FREE_MODULES.includes(mod)) continue;
      total += priceById.get(mod) || 0;
    }
    return Math.round(total);
  }

  private static sanitizeModules(rawModules: unknown): ModuleId[] {
    const rawList = Array.isArray(rawModules) ? rawModules.filter(isValidModuleId) : [];
    const primarySet = new Set<string>(PRIMARY_SELLABLE_MODULE_IDS);
    const filtered = rawList.filter((m) => primarySet.has(m));
    return normalizeEffectiveModules(
      Array.from(new Set<ModuleId>([...CORE_FREE_MODULES, ...filtered])),
      { exactOverride: true }
    );
  }

  private static async hydrateAllSignupsForAdminAsync(): Promise<AgencySignupRequest[]> {
    if (
      process.env.NODE_ENV !== "test" &&
      PersistentStoreService.isRemoteFirestoreConfigured() &&
      this.canListAllSignupsInCurrentContext()
    ) {
      try {
        const docs = await PersistentStoreService.remoteListAtPath<AgencySignupRequest>(
          COL_AGENCY_SIGNUPS,
          200
        );
        for (const doc of docs) {
          if (doc && doc.id) {
            PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, doc.id, doc);
          }
        }
        return docs.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      } catch {
        // Fallback to cached records if remote listing fails transiently
      }
    }

    const cached = Object.values(
      PersistentStoreService.getAll<AgencySignupRequest>(COL_AGENCY_SIGNUPS)
    );
    return cached.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  public static async checkSubdomainAvailabilityAsync(rawSubdomain: string): Promise<{
    available: boolean;
    normalized: string;
    fullDomain: string;
    reason?: string;
  }> {
    const rootDomain = getPlatformRootDomain() || "highline.ro";
    const validation = normalizeAndValidateSubdomain(rawSubdomain);
    if (!validation.valid) {
      return {
        available: false,
        normalized: validation.normalized,
        fullDomain: validation.normalized ? `${validation.normalized}.${rootDomain}` : "",
        reason: validation.reason,
      };
    }

    const slug = validation.normalized;
    const fullDomain = `${slug}.${rootDomain}`;

    // 1. Check active/known tenants (hydrate if privileged)
    if (this.canListAllSignupsInCurrentContext()) {
      await TenantResolutionService.hydrateFromFirestore().catch(() => {});
    }
    const existingTenant = TenantResolutionService.findTenantBySubdomain(slug);
    if (existingTenant) {
      return {
        available: false,
        normalized: slug,
        fullDomain,
        reason: `Subdomeniul „${fullDomain}” este deja alocat unei agenții.`,
      };
    }

    // 2. Check pending/approved signups (remote if privileged, plus local cache)
    const signups = this.canListAllSignupsInCurrentContext()
      ? await this.hydrateAllSignupsForAdminAsync()
      : Object.values(PersistentStoreService.getAll<AgencySignupRequest>(COL_AGENCY_SIGNUPS));

    const conflictSignup = signups.find(
      (s) =>
        (s.status === "pending" || s.status === "approved") &&
        (s.requestedSubdomain === slug || s.provisionedSubdomain === slug)
    );
    if (conflictSignup) {
      return {
        available: false,
        normalized: slug,
        fullDomain,
        reason: `Subdomeniul „${fullDomain}” este deja rezervat într-o cerere activă.`,
      };
    }

    return {
      available: true,
      normalized: slug,
      fullDomain,
    };
  }

  public static async listMySignupsAsync(applicantUid: string): Promise<AgencySignupRequest[]> {
    if (!applicantUid) return [];

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const entries = await PersistentStoreService.remoteRunQueryAtPath<AgencySignupRequest>("", {
          from: [{ collectionId: COL_AGENCY_SIGNUPS }],
          where: {
            fieldFilter: {
              field: { fieldPath: "applicantUid" },
              op: "EQUAL",
              value: { stringValue: applicantUid },
            },
          },
          limit: 25,
        });
        const docs: AgencySignupRequest[] = [];
        for (const entry of entries) {
          const doc = entry?.data;
          if (doc && doc.id) {
            PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, doc.id, doc);
            docs.push(doc);
          }
        }
        return docs.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      } catch {
        // Fallback to local cache
      }
    }

    return Object.values(
      PersistentStoreService.getAll<AgencySignupRequest>(COL_AGENCY_SIGNUPS)
    )
      .filter((item) => item.applicantUid === applicantUid)
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  public static async submitSignupRequestAsync(
    applicant: SignupApplicantIdentity,
    input: CreateAgencySignupInput
  ): Promise<AgencySignupRequest> {
    const agencyName = String(input.agencyName || "").trim();
    if (agencyName.length < 2 || agencyName.length > 120) {
      throw new ValidationError("Numele agenției trebuie să aibă între 2 și 120 de caractere.");
    }

    const companyCui = String(input.companyCui || "").trim().slice(0, 40);
    const phone = String(input.phone || "").trim().slice(0, 40);
    const notes = String(input.notes || "").trim().slice(0, 1000);

    const subCheck = await this.checkSubdomainAvailabilityAsync(input.requestedSubdomain);
    if (!subCheck.available) {
      throw createConflictError(subCheck.reason || "Subdomeniul ales nu este disponibil.");
    }

    // Prevent multiple simultaneous pending requests from the same applicant
    const mySignups = await this.listMySignupsAsync(applicant.uid);
    const activePending = mySignups.find((s) => s.status === "pending");
    if (activePending) {
      throw createConflictError(
        `Aveți deja o cerere în așteptare pentru „${activePending.agencyName}” (${activePending.requestedSubdomain}). Așteptați verificarea echipei.`
      );
    }

    const selectionMode = input.selectionMode === "custom" ? "custom" : "plan";
    let requestedPlanId = "plan_start";
    let requestedModules: ModuleId[] = [];
    let estimatedMonthlyPrice = 0;
    let currency = "EUR";

    if (selectionMode === "plan") {
      const candidatePlanId = String(input.requestedPlanId || "plan_pro").trim();
      const plan = PlanService.getPlanById(candidatePlanId);
      if (plan.status !== "active") {
        throw new ValidationError("Planul selectat nu este disponibil momentan.");
      }
      requestedPlanId = plan.id;
      requestedModules = normalizeEffectiveModules(plan.includedModules, { exactOverride: true });
      estimatedMonthlyPrice = Number(plan.priceMonthly || 0);
      currency = plan.currency || "EUR";
    } else {
      requestedModules = this.sanitizeModules(input.requestedModules);
      if (requestedModules.filter((m) => !CORE_FREE_MODULES.includes(m)).length === 0) {
        throw new ValidationError(
          "Selectați cel puțin un modul opțional (Contacte & Clienți este inclus gratuit)."
        );
      }
      requestedPlanId = "plan_start";
      estimatedMonthlyPrice = this.estimateCustomMonthlyPrice(requestedModules);
      currency = "EUR";
    }

    const now = new Date().toISOString();
    const id = `sgn_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const cleanEmail = String(applicant.email || "").trim().toLowerCase();
    const cleanName =
      String(applicant.name || "").trim().slice(0, 120) || cleanEmail.split("@")[0] || "Administrator";

    const record: AgencySignupRequest = {
      id,
      applicantUid: applicant.uid,
      applicantEmail: cleanEmail,
      applicantName: cleanName,
      agencyName,
      companyCui,
      phone,
      requestedSubdomain: subCheck.normalized,
      selectionMode,
      requestedPlanId,
      requestedModules,
      estimatedMonthlyPrice,
      currency,
      notes,
      status: "pending",
      rejectionReason: "",
      provisionedTenantId: "",
      provisionedSubdomain: "",
      reviewedBy: "",
      reviewedAt: "",
      createdAt: now,
      updatedAt: now,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`${COL_AGENCY_SIGNUPS}/${id}`, record);
      PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, id, record);
    } else {
      PersistentStoreService.set(COL_AGENCY_SIGNUPS, id, record);
    }

    await TransactionalEmailService.sendAsync({
      tenantId: null,
      category: "signup_submitted",
      to: record.applicantEmail,
      subject: `Cerere de înregistrare primită — ${record.agencyName} (brokr.)`,
      headline: `Am primit cererea pentru agenția „${record.agencyName}”`,
      bodyLines: [
        `Subdomeniul rezervat: ${record.requestedSubdomain}.${resolveEffectiveRootDomain()}`,
        `Echipa brokr. va verifica solicitarea în cel mai scurt timp și vă va notifica automat pe email imediat ce spațiul de lucru este activat.`,
      ],
      metadata: {
        signupId: record.id,
        requestedSubdomain: record.requestedSubdomain,
        selectionMode: record.selectionMode,
      },
    }).catch(() => {});

    return record;
  }

  public static async listAllSignupsAsync(
    statusFilter?: AgencySignupStatus | "all"
  ): Promise<AgencySignupRequest[]> {
    const all = await this.hydrateAllSignupsForAdminAsync();
    if (statusFilter && statusFilter !== "all") {
      return all.filter((item) => item.status === statusFilter);
    }
    return all;
  }

  public static async getSignupByIdAsync(signupId: string): Promise<AgencySignupRequest> {
    if (!signupId || !/^[a-zA-Z0-9_-]{3,128}$/.test(signupId)) {
      throw new ValidationError("ID-ul cererii nu este valid.");
    }

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      const remote = await PersistentStoreService.remoteGetAtPath<AgencySignupRequest>(
        `${COL_AGENCY_SIGNUPS}/${signupId}`
      );
      if (remote && remote.id) {
        PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, remote.id, remote);
        return remote;
      }
    }

    const cached = PersistentStoreService.get<AgencySignupRequest>(COL_AGENCY_SIGNUPS, signupId);
    if (!cached) {
      throw new NotFoundError("Cererea de înregistrare", signupId);
    }
    return cached;
  }

  /**
   * Super Admin approval: atomically provisions the tenant, initial subscription
   * (predefined plan or exact custom module combination), and owner administrator membership.
   */
  public static async approveSignupAsync(
    signupId: string,
    overrides: ApproveAgencySignupInput,
    reviewer: SignupReviewerIdentity
  ): Promise<{
    signup: AgencySignupRequest;
    tenant: TenantRecord;
    subscription: AgencySubscriptionRecord;
  }> {
    const signup = await this.getSignupByIdAsync(signupId);
    if (signup.status !== "pending") {
      throw createConflictError(`Cererea este deja procesată (status: ${signup.status}).`);
    }

    // Hydrate tenants & plans authoritatively under Super Admin credentials
    await Promise.all([
      TenantResolutionService.hydrateFromFirestore().catch(() => {}),
      PersistentStoreService.hydrateFromFirestore(["subscription_plans", "subscriptions"]).catch(() => {}),
    ]);

    const candidateSubdomain = overrides.subdomain?.trim() || signup.requestedSubdomain;
    const validation = normalizeAndValidateSubdomain(candidateSubdomain);
    if (!validation.valid) {
      throw new ValidationError(validation.reason || "Subdomeniul nu este valid.");
    }
    const finalSubdomain = validation.normalized;

    const existingTenant = TenantResolutionService.findTenantBySubdomain(finalSubdomain);
    if (existingTenant) {
      throw createConflictError(
        `Subdomeniul „${finalSubdomain}” este deja folosit de agenția „${existingTenant.name}”.`
      );
    }

    const allSignups = await this.hydrateAllSignupsForAdminAsync();
    const otherApproved = allSignups.find(
      (s) =>
        s.id !== signup.id &&
        s.status === "approved" &&
        (s.provisionedSubdomain === finalSubdomain || s.requestedSubdomain === finalSubdomain)
    );
    if (otherApproved) {
      throw createConflictError(`Subdomeniul „${finalSubdomain}” a fost deja aprobat pentru o altă cerere.`);
    }

    const finalSelectionMode = overrides.selectionMode || signup.selectionMode;
    const basePlanId = String(overrides.planId || signup.requestedPlanId || "plan_start").trim();
    const resolvedPlan = PlanService.getPlanById(basePlanId);

    const finalModules: ModuleId[] =
      finalSelectionMode === "custom"
        ? this.sanitizeModules(
            Array.isArray(overrides.customModules) && overrides.customModules.length > 0
              ? overrides.customModules
              : signup.requestedModules
          )
        : normalizeEffectiveModules(resolvedPlan.includedModules, { exactOverride: true });

    const trialDays = Math.min(
      90,
      Math.max(1, Number(overrides.trialDays ?? resolvedPlan.trialDays ?? 14) || 14)
    );
    const startAsActive = Boolean(overrides.startAsActive);
    const now = new Date();
    const nowIso = now.toISOString();
    const periodEnd = new Date(
      now.getTime() + (startAsActive ? 30 : trialDays) * 24 * 60 * 60 * 1000
    ).toISOString();

    const tenantSlugSafe = finalSubdomain.replace(/-/g, "_").slice(0, 32);
    const tenantId = `ten_${tenantSlugSafe}_${crypto.randomBytes(2).toString("hex")}`;

    // 1. Provision TenantRecord (including initial Romanian fiscal billing profile from signup CUI)
    const cleanCui = String(signup.companyCui || "").trim().toUpperCase().slice(0, 32);
    const tenant: TenantRecord = {
      id: tenantId,
      subdomain: finalSubdomain,
      name: signup.agencyName,
      status: startAsActive ? "active" : "trial",
      planId: resolvedPlan.id,
      branding: {
        agencyName: signup.agencyName,
        primaryColor: "#051D35",
        accentColor: "#BE9662",
        contactEmail: signup.applicantEmail,
        contactPhone: signup.phone || undefined,
      },
      billingProfile: {
        companyName: signup.agencyName,
        cui: cleanCui,
        country: "România",
        vatPayer: cleanCui.startsWith("RO"),
        billingEmail: signup.applicantEmail,
        updatedAt: nowIso,
      },
      enabledModules: finalModules,
      authVersion: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const savedTenant = await TenantResolutionService.saveTenantAsync(tenant);

    // 2. Provision AgencySubscriptionRecord
    const subscription: AgencySubscriptionRecord = {
      id: `sub_${tenantId}`,
      tenantId,
      planId: resolvedPlan.id,
      status: startAsActive ? "active" : "trialing",
      billingInterval: "month",
      seatCount: 1,
      currentPeriodStart: nowIso,
      currentPeriodEnd: periodEnd,
      trialEnd: startAsActive ? null : periodEnd,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      suspendedAt: null,
      suspendedReason: null,
      gracePeriodEnd: null,
      activeAddons: [],
      moduleOverrideMode: finalSelectionMode === "custom" ? "exact" : "additive",
      customModules: finalSelectionMode === "custom" ? finalModules : [],
      disabledModules: [],
      provider: "mock",
      providerSubscriptionId: null,
      providerCustomerId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const savedSubscription = await SubscriptionRepository.saveAsync(subscription);

    // 3. Provision applicant as active Agency Administrator + email invite record
    await TenantMembershipService.setMembershipAsync({
      id: `mem_${tenantId}_${signup.applicantUid}`,
      tenantId,
      userId: signup.applicantUid,
      email: signup.applicantEmail,
      name: signup.applicantName,
      phone: signup.phone || undefined,
      role: "administrator",
      status: "active",
      permissions: ["*"],
      authVersion: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await TenantMembershipService.upsertInviteForStaffEmailAsync(tenantId, {
      email: signup.applicantEmail,
      name: signup.applicantName,
      phone: signup.phone || undefined,
      role: "administrator",
      active: true,
    }).catch(() => {});

    // 4. Mark signup as approved
    const updatedSignup: AgencySignupRequest = {
      ...signup,
      status: "approved",
      selectionMode: finalSelectionMode,
      requestedPlanId: resolvedPlan.id,
      requestedModules: finalModules,
      estimatedMonthlyPrice:
        finalSelectionMode === "custom"
          ? this.estimateCustomMonthlyPrice(finalModules)
          : Number(resolvedPlan.priceMonthly || 0),
      provisionedTenantId: savedTenant.id,
      provisionedSubdomain: finalSubdomain,
      reviewedBy: reviewer.email,
      reviewedAt: nowIso,
      updatedAt: nowIso,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`${COL_AGENCY_SIGNUPS}/${signup.id}`, updatedSignup);
      PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, signup.id, updatedSignup);
    } else {
      PersistentStoreService.set(COL_AGENCY_SIGNUPS, signup.id, updatedSignup);
    }

    // 5. Audit log
    await PlatformAuditLogRepository.record({
      actorUserId: reviewer.uid,
      actorEmail: reviewer.email,
      actorRole: reviewer.role || "super_admin",
      action: "agency_signup_approved",
      targetType: "signup",
      targetId: signup.id,
      targetName: signup.agencyName,
      tenantId: savedTenant.id,
      details: {
        applicantEmail: signup.applicantEmail,
        provisionedSubdomain: finalSubdomain,
        selectionMode: finalSelectionMode,
        planId: resolvedPlan.id,
        modules: finalModules,
        startAsActive,
        trialDays: startAsActive ? 0 : trialDays,
      },
      result: "success",
    });

    const workspaceUrl = `https://${finalSubdomain}.${resolveEffectiveRootDomain()}`;
    await TransactionalEmailService.sendAsync({
      tenantId: savedTenant.id,
      category: "signup_approved",
      to: signup.applicantEmail,
      subject: `Contul agenției „${signup.agencyName}” este activ — brokr.`,
      headline: `Bun venit pe brokr., ${signup.applicantName}!`,
      bodyLines: [
        `Cererea pentru agenția „${signup.agencyName}” a fost aprobată și spațiul dumneavoastră dedicat a fost creat.`,
        `Adresă CRM dedicată: ${workspaceUrl}`,
        startAsActive
          ? `Abonamentul ${resolvedPlan.displayName} este activ.`
          : `Beneficiați de ${trialDays} zile gratuite de probă pentru pachetul ${resolvedPlan.displayName}.`,
        `Autentificați-vă cu adresa ${signup.applicantEmail} pentru a vă configura echipa și datele de facturare.`,
      ],
      ctaLabel: "Deschide CRM-ul Agenției",
      ctaUrl: workspaceUrl,
      metadata: {
        signupId: signup.id,
        tenantId: savedTenant.id,
        subdomain: finalSubdomain,
        planId: resolvedPlan.id,
      },
    }).catch(() => {});

    return {
      signup: updatedSignup,
      tenant: savedTenant,
      subscription: savedSubscription,
    };
  }

  public static async rejectSignupAsync(
    signupId: string,
    reason: string,
    reviewer: SignupReviewerIdentity
  ): Promise<AgencySignupRequest> {
    const signup = await this.getSignupByIdAsync(signupId);
    if (signup.status !== "pending") {
      throw createConflictError(`Cererea este deja procesată (status: ${signup.status}).`);
    }

    const cleanReason = String(reason || "").trim().slice(0, 500);
    if (cleanReason.length < 3) {
      throw new AppError({
        message: "Introduceți un motiv clar pentru respingerea cererii (minim 3 caractere).",
        code: "VALIDATION_ERROR",
        statusCode: 400,
      });
    }

    const nowIso = new Date().toISOString();
    const updatedSignup: AgencySignupRequest = {
      ...signup,
      status: "rejected",
      rejectionReason: cleanReason,
      reviewedBy: reviewer.email,
      reviewedAt: nowIso,
      updatedAt: nowIso,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.remoteSetAtPath(`${COL_AGENCY_SIGNUPS}/${signup.id}`, updatedSignup);
      PersistentStoreService.setCacheOnly(COL_AGENCY_SIGNUPS, signup.id, updatedSignup);
    } else {
      PersistentStoreService.set(COL_AGENCY_SIGNUPS, signup.id, updatedSignup);
    }

    await PlatformAuditLogRepository.record({
      actorUserId: reviewer.uid,
      actorEmail: reviewer.email,
      actorRole: reviewer.role || "super_admin",
      action: "agency_signup_rejected",
      targetType: "signup",
      targetId: signup.id,
      targetName: signup.agencyName,
      details: {
        applicantEmail: signup.applicantEmail,
        requestedSubdomain: signup.requestedSubdomain,
        reason: cleanReason,
      },
      result: "success",
    });

    await TransactionalEmailService.sendAsync({
      tenantId: null,
      category: "signup_rejected",
      to: signup.applicantEmail,
      subject: `Actualizare cerere înregistrare — ${signup.agencyName} (brokr.)`,
      headline: `Cererea pentru agenția „${signup.agencyName}” nu a putut fi aprobată`,
      bodyLines: [
        `Motiv comunicat de administrator: ${cleanReason}`,
        `Dacă aveți nevoie de clarificări sau doriți să retrimiteți solicitarea cu date actualizate, ne puteți contacta oricând.`,
      ],
      metadata: {
        signupId: signup.id,
        requestedSubdomain: signup.requestedSubdomain,
      },
    }).catch(() => {});

    return updatedSignup;
  }
}
