import type { ModuleDefinition, ModuleId } from "./typ_subscription";

/**
 * Free core modules that are always enabled for every active agency,
 * regardless of plan or custom module combination.
 */
export const CORE_FREE_MODULES: readonly ModuleId[] = ["mod_contacts"];

/**
 * Primary sellable CRM modules exposed in Super Admin & Agency Subscription UI.
 * New modules added here automatically propagate across plans, custom bundles,
 * UI navigation gating, and API middleware validation.
 */
export const PRIMARY_SELLABLE_MODULE_IDS: readonly ModuleId[] = [
  "mod_contacts",
  "mod_rentals",
  "mod_sales",
  "mod_documents",
  "mod_calendar",
  "mod_knowledge_base",
  "mod_public_share",
  "mod_internal_chat",
  "mod_matching",
  "mod_agency_website",
  "mod_ai_extraction",
  "mod_ai_voice",
  "mod_ai_assistant",
];

/**
 * Legacy granular entity module IDs kept for backwards compatibility with
 * existing API guards and persisted Firestore plans.
 */
export const LEGACY_GRANULAR_ENTITY_MODULES: readonly ModuleId[] = [
  "mod_leads",
  "mod_requests",
  "mod_properties",
];

export const ALL_MODULE_IDS: readonly ModuleId[] = [
  ...PRIMARY_SELLABLE_MODULE_IDS,
  ...LEGACY_GRANULAR_ENTITY_MODULES,
];

const MODULE_ID_SET = new Set<string>(ALL_MODULE_IDS);

export function isValidModuleId(value: unknown): value is ModuleId {
  return typeof value === "string" && MODULE_ID_SET.has(value);
}

/**
 * Single source of truth for module metadata, default add-on pricing,
 * dependencies, and display order (shared safely across client & server).
 */
export const DEFAULT_MODULE_DEFINITIONS: readonly ModuleDefinition[] = [
  {
    id: "mod_contacts",
    name: "Contacte",
    description: "Agendă centralizată de contacte, proprietari, chiriași și cumpărători. Inclus gratuit în toate pachetele.",
    category: "core",
    isActive: true,
    isCoreFree: true,
    canBePurchasedAsAddon: false,
    addonPriceMonthly: 0,
    currency: "EUR",
    displayOrder: 1,
  },
  {
    id: "mod_rentals",
    name: "Închirieri (Lead-uri, Cereri, Proprietăți)",
    description: "Flux complet de tranzacționare pentru închirieri: lead-uri, cereri chiriași și portofoliu proprietăți.",
    category: "vertical",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 2,
  },
  {
    id: "mod_sales",
    name: "Vânzări (Lead-uri, Cereri, Proprietăți)",
    description: "Flux complet de tranzacționare pentru vânzări: lead-uri, cereri cumpărători și portofoliu proprietăți.",
    category: "vertical",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 3,
  },
  {
    id: "mod_documents",
    name: "Documente",
    description: "Șabloane personalizate, generare fișe de vizionare, contracte de intermediere și semnare electronică.",
    category: "core",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 4,
  },
  {
    id: "mod_calendar",
    name: "Calendar activități",
    description: "Planificare întâlniri, vizionări imobile, activități agenți și sincronizare orare.",
    category: "core",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 2.5,
    currency: "EUR",
    displayOrder: 5,
  },
  {
    id: "mod_knowledge_base",
    name: "Bază de cunoștințe agenție",
    description: "Proceduri interne, scripturi de vânzare, ghiduri de onboarding și resurse centralizate pentru echipă.",
    category: "core",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 6,
  },
  {
    id: "mod_public_share",
    name: "Prezentare proprietăți",
    description: "Link-uri publice de prezentare proprietăți (WhatsApp/SMS) cu OpenGraph și branding-ul agenției.",
    category: "marketing",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 7,
  },
  {
    id: "mod_internal_chat",
    name: "Chat intern",
    description: "Comunicare internă rapidă între brokeri, manageri și back-office direct pe proprietăți și cereri.",
    category: "core",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 2.5,
    currency: "EUR",
    displayOrder: 8,
  },
  {
    id: "mod_matching",
    name: "Matching automat",
    description: "Algoritm inteligent de corelare bidirecțională între cererile clienților și proprietățile din portofoliu.",
    category: "sales",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 3,
    currency: "EUR",
    displayOrder: 9,
  },
  {
    id: "mod_agency_website",
    name: "Site agenție",
    description: "Website public de prezentare și portal de oferte sincronizat automat cu portofoliul agenției.",
    category: "marketing",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 4,
    currency: "EUR",
    displayOrder: 10,
  },
  {
    id: "mod_ai_extraction",
    name: "Extragere Date Imobiliare cu AI",
    description: "Extracție automată caracteristici proprietăți, descrieri marketing și clasificare foto din link-uri externe via AI (inclus în EXPERT).",
    category: "ai",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 4,
    currency: "EUR",
    displayOrder: 11,
  },
  {
    id: "mod_ai_voice",
    name: "Asistent Vocal & Apeluri AI",
    description: "Preluare și inițiere apeluri telefonice asistate AI, calificare automată lead-uri și transcriere (inclus în EXPERT).",
    category: "ai",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 5,
    currency: "EUR",
    displayOrder: 12,
  },
  {
    id: "mod_ai_assistant",
    name: "Asistență AI",
    description: "Asistență AI integrată pentru automatizarea titlurilor, descrierilor, caracteristicilor (auto-completare din Map Editor) și fotografiilor.",
    category: "ai",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: true,
    addonPriceMonthly: 4,
    currency: "EUR",
    displayOrder: 13,
  },
  // Legacy granular modules retained for backwards compatibility with older plans/guards
  {
    id: "mod_leads",
    name: "Gestiune Lead-uri (Legacy)",
    description: "Compatibilitate planuri anterioare — acoperit automat de Închirieri / Vânzări.",
    category: "sales",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: false,
    addonPriceMonthly: 0,
    currency: "EUR",
    displayOrder: 91,
  },
  {
    id: "mod_requests",
    name: "Cereri Clienți (Legacy)",
    description: "Compatibilitate planuri anterioare — acoperit automat de Închirieri / Vânzări.",
    category: "sales",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: false,
    addonPriceMonthly: 0,
    currency: "EUR",
    displayOrder: 92,
  },
  {
    id: "mod_properties",
    name: "Portofoliu Proprietăți (Legacy)",
    description: "Compatibilitate planuri anterioare — acoperit automat de Închirieri / Vânzări.",
    category: "core",
    isActive: true,
    isCoreFree: false,
    canBePurchasedAsAddon: false,
    addonPriceMonthly: 0,
    currency: "EUR",
    displayOrder: 93,
  },
];

const MODULE_DEFINITION_MAP = new Map<ModuleId, ModuleDefinition>(
  DEFAULT_MODULE_DEFINITIONS.map((m) => [m.id, m])
);

export function getDefaultModuleDefinition(id: ModuleId): ModuleDefinition | undefined {
  return MODULE_DEFINITION_MAP.get(id);
}

export function getModuleDisplayName(id: string): string {
  if (isValidModuleId(id)) {
    return MODULE_DEFINITION_MAP.get(id)?.name || id;
  }
  return id;
}

/**
 * Normalizes a list of modules for a tenant or plan:
 * - Always guarantees free core modules (`mod_contacts`).
 * - Provides backward compatibility: legacy lists containing `mod_leads`/`mod_requests`/`mod_properties`
 *   without explicit `mod_rentals` or `mod_sales` (unless exact override mode) automatically include both verticals.
 * - Whenever `mod_rentals` or `mod_sales` is enabled, automatically grants legacy entity flags
 *   (`mod_leads`, `mod_requests`, `mod_properties`) so existing guards stay coherent.
 */
export function normalizeEffectiveModules(
  rawModules: readonly string[] | null | undefined,
  options?: {
    exactOverride?: boolean;
    disabledModules?: readonly string[] | null;
    globallyDisabledModules?: ReadonlySet<ModuleId> | null;
  }
): ModuleId[] {
  const result = new Set<ModuleId>();

  if (Array.isArray(rawModules)) {
    for (const mod of rawModules) {
      if (isValidModuleId(mod)) {
        result.add(mod);
      }
    }
  }

  // Backward compatibility for legacy persisted plans that predate mod_rentals/mod_sales split
  if (!options?.exactOverride) {
    const hasExplicitVertical = result.has("mod_rentals") || result.has("mod_sales");
    const hasLegacyEntity =
      result.has("mod_leads") || result.has("mod_requests") || result.has("mod_properties");
    if (!hasExplicitVertical && hasLegacyEntity) {
      result.add("mod_rentals");
      result.add("mod_sales");
    }
  }

  // Apply explicit per-tenant exclusions (never allow disabling free core modules)
  if (Array.isArray(options?.disabledModules)) {
    for (const mod of options.disabledModules) {
      if (isValidModuleId(mod) && !CORE_FREE_MODULES.includes(mod)) {
        result.delete(mod);
      }
    }
  }

  // Apply global platform kill-switch (never disables free core modules)
  if (options?.globallyDisabledModules) {
    for (const mod of options.globallyDisabledModules) {
      if (!CORE_FREE_MODULES.includes(mod)) {
        result.delete(mod);
      }
    }
  }

  // Ensure vertical -> legacy entity coherence
  if (result.has("mod_rentals") || result.has("mod_sales")) {
    result.add("mod_leads");
    result.add("mod_requests");
    result.add("mod_properties");
  } else {
    // If neither vertical is active in exact mode, remove legacy entity flags too
    if (options?.exactOverride) {
      result.delete("mod_leads");
      result.delete("mod_requests");
      result.delete("mod_properties");
    }
  }

  // Always guarantee free core modules (Contacts)
  for (const coreMod of CORE_FREE_MODULES) {
    result.add(coreMod);
  }

  return Array.from(result);
}

/**
 * Applies agency-level Operational visibility overrides (`agencyDisabledModules`)
 * on top of subscription-entitled modules (`subscriptionModules`).
 * Unlike subscription normalization (which guarantees free core modules),
 * agency-level visibility overrides can hide any module in Operational for all users of the agency.
 */
export function applyAgencyModuleVisibility(
  subscriptionModules: readonly string[] | null | undefined,
  agencyDisabledModules?: readonly string[] | null
): ModuleId[] {
  const base = normalizeEffectiveModules(subscriptionModules, { exactOverride: true });
  if (!Array.isArray(agencyDisabledModules) || agencyDisabledModules.length === 0) {
    return base;
  }
  const disabledSet = new Set<string>(agencyDisabledModules.filter((m) => isValidModuleId(m)));
  if (disabledSet.size === 0) {
    return base;
  }
  const filtered = base.filter((m) => !disabledSet.has(m));
  if (!filtered.includes("mod_rentals") && !filtered.includes("mod_sales")) {
    return filtered.filter(
      (m) => m !== "mod_leads" && m !== "mod_requests" && m !== "mod_properties"
    );
  }
  return filtered;
}

/**
 * Checks whether a tenant's effective modules list allows a given module.
 * When `agencyDisabledModules` contains `moduleId`, returns `false` even for core free modules.
 */
export function hasModuleAccess(
  effectiveModules: readonly string[] | null | undefined,
  moduleId: ModuleId,
  agencyDisabledModules?: readonly string[] | null
): boolean {
  if (Array.isArray(agencyDisabledModules) && agencyDisabledModules.includes(moduleId)) {
    return false;
  }
  if (CORE_FREE_MODULES.includes(moduleId)) {
    return true;
  }
  if (!Array.isArray(effectiveModules)) {
    return true; // While tenant context is still bootstrapping, don't flash false locks
  }
  const normalized = normalizeEffectiveModules(effectiveModules, { exactOverride: true });
  return normalized.includes(moduleId);
}

/**
 * Checks whether a tenant has access to a specific transaction vertical ("Inchiriere" or "Vanzare").
 */
export function hasTransactionVerticalAccess(
  effectiveModules: readonly string[] | null | undefined,
  tx: "Inchiriere" | "Vanzare" | "Închiriere" | "Vânzare",
  agencyDisabledModules?: readonly string[] | null
): boolean {
  const required: ModuleId =
    tx === "Vanzare" || tx === "Vânzare" ? "mod_sales" : "mod_rentals";
  return hasModuleAccess(effectiveModules, required, agencyDisabledModules);
}

/**
 * Maps a CRM sidebar section (plus optional transaction vertical) to its required ModuleId.
 */
export function getRequiredModuleForCrmSection(
  section: string,
  tx?: "Inchiriere" | "Vanzare"
): ModuleId | null {
  switch (section) {
    case "Dashboard":
      return null;
    case "Contacte":
    case "Clienți":
      return "mod_contacts";
    case "Academie":
      return "mod_knowledge_base";
    case "Chat":
      return null;
    case "Matching":
      return "mod_matching";
    case "Calendar":
      return "mod_calendar";
    case "Contracte":
      return "mod_documents";
    case "Lead-uri":
    case "Cereri":
    case "Proprietati":
    case "Proprietăți":
    case "Imobile":
    case "Radar piata":
      if (tx === "Vanzare") return "mod_sales";
      if (tx === "Inchiriere") return "mod_rentals";
      return "mod_rentals";
    case "Personal":
    default:
      return null;
  }
}

export function hasCrmSectionModuleAccess(
  effectiveModules: readonly string[] | null | undefined,
  section: string,
  tx?: "Inchiriere" | "Vanzare",
  agencyDisabledModules?: readonly string[] | null
): boolean {
  if (section === "Matching") {
    if (!hasModuleAccess(effectiveModules, "mod_matching", agencyDisabledModules)) {
      return false;
    }
    if (tx) {
      return hasTransactionVerticalAccess(effectiveModules, tx, agencyDisabledModules);
    }
    return (
      hasModuleAccess(effectiveModules, "mod_rentals", agencyDisabledModules) ||
      hasModuleAccess(effectiveModules, "mod_sales", agencyDisabledModules)
    );
  }
  if (
    section === "Lead-uri" ||
    section === "Cereri" ||
    section === "Proprietati" ||
    section === "Proprietăți" ||
    section === "Imobile" ||
    section === "Radar piata"
  ) {
    if (tx) {
      return hasTransactionVerticalAccess(effectiveModules, tx, agencyDisabledModules);
    }
    return (
      hasModuleAccess(effectiveModules, "mod_rentals", agencyDisabledModules) ||
      hasModuleAccess(effectiveModules, "mod_sales", agencyDisabledModules)
    );
  }
  const req = getRequiredModuleForCrmSection(section, tx);
  if (!req) return true;
  return hasModuleAccess(effectiveModules, req, agencyDisabledModules);
}

/**
 * Maps an Agency Admin sub-route to the module required to use it (if any).
 */
export function getRequiredModuleForAgencyAdminPath(pathname: string): ModuleId | null {
  if (pathname.startsWith("/agency/admin/contracte-electronice")) {
    return "mod_documents";
  }
  if (pathname.startsWith("/agency/admin/automatizare")) {
    return "mod_ai_extraction";
  }
  return null;
}
