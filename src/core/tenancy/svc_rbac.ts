import type { UserRole } from "./typ_tenant-context";

export const ALL_USER_ROLES: readonly UserRole[] = [
  "administrator",
  "manager",
  "agent",
  "call_center",
  "back_office",
] as const;

export const FULL_ADMIN_ROLES: UserRole[] = ["administrator"];

/** Roles with access to Agency Admin operational pages (Overview, Echipă & Roluri, AI, Automatizare, Contracte). */
export const ADMIN_OPS_ROLES: UserRole[] = ["administrator", "manager", "back_office"];

export const ROLE_DISPLAY_LABELS: Record<UserRole, string> = {
  administrator: "Administrator",
  manager: "Manager",
  agent: "Agent",
  call_center: "Call Center",
  back_office: "Back Office",
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  administrator: "Acces complet la toate paginile CRM și Administrare Agenție",
  manager: "Acces CRM complet + Administrare Agenție (fără Abonament, Setări Brand și Piața Imobiliară)",
  agent: "Acces la toate paginile CRM (fără zona Administrare Agenție)",
  call_center: "Acces exclusiv la Lead-uri și Contacte",
  back_office: "Acces CRM complet + Administrare Agenție (fără Abonament, Setări Brand și Piața Imobiliară)",
};

export type CrmSectionKey =
  | "Dashboard"
  | "Lead-uri"
  | "Cereri"
  | "Proprietati"
  | "Matching"
  | "Radar piata"
  | "Calendar"
  | "Contracte"
  | "Contacte"
  | "Personal"
  | "Chat"
  | "Academie";

export type AgencyAdminPageKey =
  | "overview"
  | "piata-imobiliara"
  | "publicare"
  | "settings"
  | "members"
  | "subscription"
  | "automatizare"
  | "contracte-electronice"
  | "academie";

const AGENCY_ADMIN_RESTRICTED_FOR_MANAGER_AND_BACK_OFFICE = new Set<AgencyAdminPageKey>([
  "subscription",
  "settings",
  "piata-imobiliara",
  "publicare",
]);

const CALL_CENTER_ALLOWED_CRM_SECTIONS = new Set<CrmSectionKey>([
  "Dashboard",
  "Lead-uri",
  "Contacte",
  "Chat",
  "Academie",
]);

/**
 * Normalizes any persisted or legacy role string (including previous roles like
 * `agency_owner`, `agency_admin`, `assistant`) into one of the 5 canonical roles.
 */
export function normalizeUserRole(rawRole?: string | null, fallback: UserRole = "agent"): UserRole {
  const normalized = String(rawRole || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  if (!normalized) {
    return fallback;
  }

  if (
    normalized === "administrator" ||
    normalized === "agency_owner" ||
    normalized === "agency_admin" ||
    normalized === "owner" ||
    normalized === "admin" ||
    normalized.includes("proprietar") ||
    normalized.includes("admin")
  ) {
    return "administrator";
  }

  if (
    normalized === "manager" ||
    normalized.includes("manager") ||
    normalized.includes("director") ||
    normalized.includes("team lead")
  ) {
    return "manager";
  }

  if (
    normalized === "call_center" ||
    normalized === "call center" ||
    normalized === "callcenter" ||
    normalized.includes("call center") ||
    normalized.includes("call_center")
  ) {
    return "call_center";
  }

  if (
    normalized === "back_office" ||
    normalized === "back office" ||
    normalized === "backoffice" ||
    normalized.includes("back office") ||
    normalized.includes("back_office") ||
    normalized === "assistant" ||
    normalized.includes("asistent") ||
    normalized.includes("secretariat")
  ) {
    return "back_office";
  }

  if (normalized === "agent" || normalized.includes("agent") || normalized.includes("broker")) {
    return "agent";
  }

  return fallback;
}

export function isFullAgencyAdminRole(role?: string | null): boolean {
  return normalizeUserRole(role) === "administrator";
}

/** Only Administrators and Managers can delete or move to Șterse properties, cereri, and leads. */
export function canDeleteCrmRecordsRole(role?: string | null): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === "administrator" || normalized === "manager";
}

export function canManageAgencyMembersRole(role?: string | null): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === "administrator" || normalized === "manager" || normalized === "back_office";
}

export function canAccessAnyAgencyAdminPage(role?: string | null): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === "administrator" || normalized === "manager" || normalized === "back_office";
}

export function canAccessAgencyAdminPage(role: string | null | undefined, page: AgencyAdminPageKey): boolean {
  const normalized = normalizeUserRole(role);
  if (normalized === "administrator") return true;
  if (normalized === "manager" || normalized === "back_office") {
    return !AGENCY_ADMIN_RESTRICTED_FOR_MANAGER_AND_BACK_OFFICE.has(page);
  }
  return false;
}

export function resolveAgencyAdminPageFromPath(pathname: string): AgencyAdminPageKey | null {
  const path = String(pathname || "").toLowerCase().replace(/\/+$/, "");
  if (path === "/agency/admin") return "overview";
  if (path === "/agency/admin/piata-imobiliara") return "piata-imobiliara";
  if (path === "/agency/admin/publicare" || path === "/agency/admin/configurare/publicare") {
    return "publicare";
  }
  if (path === "/agency/admin/settings") return "settings";
  if (path === "/agency/admin/members" || path.startsWith("/agency/admin/members/")) return "members";
  if (path === "/agency/admin/subscription") return "subscription";
  if (path === "/agency/admin/automatizare") return "automatizare";
  if (path === "/agency/admin/contracte-electronice") return "contracte-electronice";
  if (path === "/agency/admin/academie" || path === "/agency/admin/comunicare/academie") {
    return "academie";
  }
  if (path.startsWith("/agency/admin/")) return "overview";
  return null;
}

export function canAccessAgencyAdminPath(role: string | null | undefined, pathname: string): boolean {
  const page = resolveAgencyAdminPageFromPath(pathname);
  if (!page) return true;
  return canAccessAgencyAdminPage(role, page);
}

export function normalizeCrmSectionKey(section: string): CrmSectionKey {
  if (section === "Dashboard") return "Dashboard";
  if (section === "Imobile" || section === "Proprietăți" || section === "Proprietati") {
    return "Proprietati";
  }
  if (section === "Clienți" || section === "Contacte") {
    return "Contacte";
  }
  if (section === "Documente" || section === "Contracte") {
    return "Contracte";
  }
  if (section === "Cereri") return "Cereri";
  if (section === "Matching") return "Matching";
  if (section === "Radar piata" || section === "Radar piață") return "Radar piata";
  if (section === "Calendar") return "Calendar";
  if (section === "Personal") return "Personal";
  if (section === "Chat") return "Chat";
  if (section === "Academie") return "Academie";
  return "Lead-uri";
}

export function canAccessCrmSection(role: string | null | undefined, section: string): boolean {
  const normalizedRole = normalizeUserRole(role);
  const normalizedSection = normalizeCrmSectionKey(section);

  if (normalizedRole === "call_center") {
    return CALL_CENTER_ALLOWED_CRM_SECTIONS.has(normalizedSection);
  }

  // Administrator, Manager, Agent, and Back Office all have access to Lead-uri, Cereri,
  // Proprietăți, Calendar, Documente (Contracte), and Contacte.
  return true;
}

export function getDefaultAllowedCrmSection(_role?: string | null): CrmSectionKey {
  return "Dashboard";
}

/**
 * Only an Administrator can modify another Administrator or assign the Administrator role.
 * Manager and Back Office can manage Manager, Agent, Call Center, and Back Office accounts.
 */
export function canModifyTargetMember(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined,
  isSelf: boolean
): boolean {
  const actor = normalizeUserRole(actorRole);
  if (!canManageAgencyMembersRole(actor)) return false;
  if (isSelf) return true;
  const target = normalizeUserRole(targetRole);
  if (target === "administrator" && actor !== "administrator") return false;
  return true;
}

export function getAssignableRolesForActor(actorRole?: string | null): UserRole[] {
  const actor = normalizeUserRole(actorRole);
  if (actor === "administrator") {
    return ["administrator", "manager", "agent", "call_center", "back_office"];
  }
  if (actor === "manager" || actor === "back_office") {
    return ["manager", "agent", "call_center", "back_office"];
  }
  return [];
}
