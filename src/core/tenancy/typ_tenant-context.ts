export type TenantMembershipStatus = "invited" | "active" | "suspended" | "revoked";

export type TenantStatus = "pending" | "trial" | "active" | "suspended" | "cancelled";

export type UserRole = "administrator" | "manager" | "agent" | "call_center" | "back_office";

export interface TenantBrandingInfo {
  agencyName: string;
  logoUrl?: string;
  watermarkLogoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  contactEmail?: string;
  contactPhone?: string;
}

export type CustomDomainStatus = "unverified" | "verified" | "error";

export interface TenantBillingProfile {
  companyName: string;
  cui: string;
  regCom?: string;
  address?: string;
  city?: string;
  county?: string;
  country?: string;
  bankName?: string;
  iban?: string;
  vatPayer: boolean;
  billingEmail?: string;
  updatedAt?: string;
}

export type ModuleEntityStatusLimits = Record<
  string,
  Record<string, number | null> | undefined
>;

export interface AgencyModuleConfig {
  allowedRoles?: UserRole[];
  limits?: ModuleEntityStatusLimits;
}

export type AgencyModuleConfigsMap = Partial<Record<string, AgencyModuleConfig>>;

export interface TenantRecord {
  id: string;
  subdomain: string;
  customDomain?: string;
  customDomainStatus?: CustomDomainStatus;
  customDomainVerificationToken?: string;
  customDomainVerifiedAt?: string | null;
  customDomainLastCheckedAt?: string | null;
  customDomainLastError?: string | null;
  name: string;
  status: TenantStatus;
  planId: string;
  branding: TenantBrandingInfo;
  billingProfile?: TenantBillingProfile;
  enabledModules: string[];
  /** Modules toggled OFF at the agency level (hides them in Operational for all users of this agency). */
  agencyDisabledModules?: string[];
  /** Per-module agency settings: allowed staff roles and per-status entity limits. */
  agencyModuleConfigs?: AgencyModuleConfigsMap;
  /** Additive numeric revocation epoch (default 1 when absent on legacy docs). Bumped on suspension. */
  authVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMemberContractRef {
  id: string;
  contractCode: string;
  templateName?: string;
  documentType?: string;
  status?: string;
}

export interface TenantMembershipRecord {
  id: string;
  tenantId: string;
  userId: string;
  staffId?: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  photoURL?: string;
  startDate?: string;
  endDate?: string;
  contractType?: string;
  contractFileUrl?: string;
  contractFileKey?: string;
  contractFileName?: string;
  contractIds?: TenantMemberContractRef[];
  commissionType?: string;
  commissionValue?: string;
  commissionNotes?: string;
  role: UserRole;
  status: TenantMembershipStatus;
  permissions: string[];
  /** Additive numeric revocation epoch (default 1 when absent on legacy docs). Bumped on role/status change. */
  authVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantContext {
  tenantId: string;
  tenantStatus: TenantStatus;
  tenantName: string;
  tenantDomain: string;
  userId: string;
  userEmail: string;
  userName?: string;
  userFirstName?: string;
  userLastName?: string;
  userPhone?: string;
  userStartDate?: string;
  userEndDate?: string;
  membershipId: string;
  membershipStatus: TenantMembershipStatus;
  role: UserRole;
  permissions: string[];
  userAuthVersion?: number;
  tenantAuthVersion?: number;
}

export interface ResolvedTenantDomain {
  type: "public" | "platform_admin" | "agency_crm";
  tenantId?: string;
  subdomain: string | null;
  customDomain?: string;
  isCustomDomain: boolean;
  isDevSimulation?: boolean;
}

export const DEFAULT_DEV_TENANT: TenantRecord = {
  id: "ten_brokr_default",
  subdomain: "agency",
  name: "Brokr Real Estate",
  status: "active",
  planId: "plan_enterprise",
  branding: {
    agencyName: "brokr.",
    primaryColor: "#051D35",
    accentColor: "#BE9662",
    contactEmail: "contact@brokr.ro",
  },
  enabledModules: [
    "mod_contacts",
    "mod_rentals",
    "mod_sales",
    "mod_leads",
    "mod_requests",
    "mod_properties",
    "mod_matching",
    "mod_calendar",
    "mod_documents",
    "mod_ai_extraction",
    "mod_public_share",
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
