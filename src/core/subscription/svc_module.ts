import { ModuleDefinition, AddonDefinition, ModuleId } from "./typ_subscription";
import {
  CORE_FREE_MODULES,
  DEFAULT_MODULE_DEFINITIONS,
  isValidModuleId,
} from "./cfg_modules";
import { PersistentStoreService } from "../database/svc_persistent-store";

const COL_PLATFORM_SETTINGS = "platform_settings";
const MODULE_CATALOG_DOC_ID = "module_catalogue";

interface PersistedModuleOverride {
  isActive: boolean;
  canBePurchasedAsAddon: boolean;
  addonPriceMonthly?: number;
}

interface PersistedModuleCatalogDoc {
  id: string;
  modules: Record<string, PersistedModuleOverride>;
  updatedAt: string;
}

/**
 * Built-in catalogue of application modules hydrated from the canonical cfg_modules definitions.
 */
const MODULE_CATALOGUE = new Map<ModuleId, ModuleDefinition>(
  DEFAULT_MODULE_DEFINITIONS.map((m) => [m.id, { ...m }])
);

/**
 * Built-in catalogue of resource add-ons that agencies can purchase to extend quotas.
 */
const ADDON_CATALOGUE = new Map<string, AddonDefinition>([
  [
    "addon_agents_5",
    {
      id: "addon_agents_5",
      name: "Pachet +5 Brokeri / Agenți",
      description: "Mărește limita maximă de utilizatori cu 5 conturi active pentru agenți.",
      priceMonthly: 149,
      currency: "RON",
      isActive: true,
      quotaGrant: {
        maxAgents: 5,
      },
    },
  ],
  [
    "addon_properties_250",
    {
      id: "addon_properties_250",
      name: "Pachet +250 Proprietăți Active",
      description: "Extinde portofoliul de proprietăți gestionate cu 250 de oferte suplimentare.",
      priceMonthly: 199,
      currency: "RON",
      isActive: true,
      quotaGrant: {
        maxProperties: 250,
      },
    },
  ],
  [
    "addon_ai_tokens_500k",
    {
      id: "addon_ai_tokens_500k",
      name: "Pachet +500.000 Tokeni AI",
      description: "Alocare lunară adițională pentru extragerea de oferte, descrieri marketing și asistență AI.",
      priceMonthly: 99,
      currency: "RON",
      isActive: true,
      quotaGrant: {
        monthlyAiTokens: 500000,
        monthlyAiRequests: 500,
      },
    },
  ],
  [
    "addon_storage_50gb",
    {
      id: "addon_storage_50gb",
      name: "Pachet Stocare +50 GB",
      description: "Spațiu suplimentar în cloud pentru fotografii HD, schițe cadastrale și documente arhivate.",
      priceMonthly: 79,
      currency: "RON",
      isActive: true,
      quotaGrant: {
        storageMb: 50 * 1024,
      },
    },
  ],
]);

let lastModulesHydratedAt = 0;

export class ModuleCatalogService {
  public static resetHydrationCache(): void {
    lastModulesHydratedAt = 0;
    MODULE_CATALOGUE.clear();
    for (const m of DEFAULT_MODULE_DEFINITIONS) {
      MODULE_CATALOGUE.set(m.id, { ...m });
    }
  }

  public static async hydrateFromFirestore(ttlMs = 30_000): Promise<void> {
    if (!PersistentStoreService.isRemoteFirestoreConfigured()) return;
    if (Date.now() - lastModulesHydratedAt < ttlMs) return;

    try {
      const remote = await PersistentStoreService.remoteGet<PersistedModuleCatalogDoc>(
        COL_PLATFORM_SETTINGS,
        MODULE_CATALOG_DOC_ID
      );
      if (remote && remote.modules && typeof remote.modules === "object") {
        for (const [id, override] of Object.entries(remote.modules)) {
          if (!isValidModuleId(id)) continue;
          const existing = MODULE_CATALOGUE.get(id);
          if (existing && override && typeof override === "object") {
            const isCore = Boolean(existing.isCoreFree || CORE_FREE_MODULES.includes(id));
            const nextPrice =
              typeof override.addonPriceMonthly === "number" &&
              Number.isFinite(override.addonPriceMonthly) &&
              override.addonPriceMonthly >= 0
                ? override.addonPriceMonthly
                : existing.addonPriceMonthly;

            MODULE_CATALOGUE.set(id, {
              ...existing,
              isActive: isCore
                ? true
                : typeof override.isActive === "boolean"
                  ? override.isActive
                  : existing.isActive,
              canBePurchasedAsAddon: isCore
                ? false
                : typeof override.canBePurchasedAsAddon === "boolean"
                  ? override.canBePurchasedAsAddon
                  : existing.canBePurchasedAsAddon,
              addonPriceMonthly: isCore ? 0 : nextPrice,
            });
          }
        }
      }
      lastModulesHydratedAt = Date.now();
    } catch {
      // Non-fatal if doc does not exist yet
    }
  }

  public static getAllModules(): ModuleDefinition[] {
    return Array.from(MODULE_CATALOGUE.values()).sort(
      (a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99)
    );
  }

  public static getGloballyDisabledModules(): Set<ModuleId> {
    const disabled = new Set<ModuleId>();
    for (const mod of MODULE_CATALOGUE.values()) {
      if (!mod.isActive && !mod.isCoreFree && !CORE_FREE_MODULES.includes(mod.id)) {
        disabled.add(mod.id);
      }
    }
    return disabled;
  }

  public static getModuleById(id: ModuleId): ModuleDefinition | undefined {
    return MODULE_CATALOGUE.get(id);
  }

  public static getAllAddons(): AddonDefinition[] {
    return Array.from(ADDON_CATALOGUE.values());
  }

  public static getAddonById(id: string): AddonDefinition | undefined {
    return ADDON_CATALOGUE.get(id);
  }

  public static updateModuleStatus(
    id: ModuleId,
    isActive: boolean,
    canBePurchasedAsAddon?: boolean,
    addonPriceMonthly?: number
  ): ModuleDefinition {
    const existing = MODULE_CATALOGUE.get(id);
    if (!existing) {
      throw new Error(`Modulul ${id} nu a fost găsit în catalog.`);
    }

    const isCore = Boolean(existing.isCoreFree || CORE_FREE_MODULES.includes(id));
    if (isCore && !isActive) {
      throw new Error(`Modulul core gratuit '${existing.name}' nu poate fi dezactivat.`);
    }

    const validatedPrice =
      addonPriceMonthly !== undefined &&
      Number.isFinite(addonPriceMonthly) &&
      addonPriceMonthly >= 0
        ? Math.round(addonPriceMonthly * 100) / 100
        : existing.addonPriceMonthly;

    const updated: ModuleDefinition = {
      ...existing,
      isActive: isCore ? true : isActive,
      canBePurchasedAsAddon: isCore
        ? false
        : canBePurchasedAsAddon !== undefined
          ? canBePurchasedAsAddon
          : existing.canBePurchasedAsAddon,
      addonPriceMonthly: isCore ? 0 : validatedPrice,
    };

    MODULE_CATALOGUE.set(id, updated);
    return updated;
  }

  public static async updateModuleStatusAsync(
    id: ModuleId,
    isActive: boolean,
    canBePurchasedAsAddon?: boolean,
    addonPriceMonthly?: number
  ): Promise<ModuleDefinition> {
    await this.hydrateFromFirestore();
    const updated = this.updateModuleStatus(id, isActive, canBePurchasedAsAddon, addonPriceMonthly);

    const snapshot: Record<string, PersistedModuleOverride> = {};
    for (const mod of MODULE_CATALOGUE.values()) {
      snapshot[mod.id] = {
        isActive: mod.isActive,
        canBePurchasedAsAddon: mod.canBePurchasedAsAddon,
        ...(mod.addonPriceMonthly !== undefined ? { addonPriceMonthly: mod.addonPriceMonthly } : {}),
      };
    }

    if (process.env.NODE_ENV !== "test" || PersistentStoreService.isRemoteFirestoreConfigured()) {
      await PersistentStoreService.setAsync<PersistedModuleCatalogDoc>(
        COL_PLATFORM_SETTINGS,
        MODULE_CATALOG_DOC_ID,
        {
          id: MODULE_CATALOG_DOC_ID,
          modules: snapshot,
          updatedAt: new Date().toISOString(),
        }
      );
      lastModulesHydratedAt = Date.now();
    }

    return updated;
  }
}
