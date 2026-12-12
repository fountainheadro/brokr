import { ValidationError } from "../errors/app_error";
import { PersistentStoreService } from "../database/svc_persistent-store";
import {
  MATCHING_CONFIG_SCHEMA_VERSION,
  type MatchingScope,
  type MatchingScopeCatalog,
  type MatchingScopeConfigRecord,
} from "./typ_matching";
import {
  buildDefaultAttributeRules,
  createDefaultMatchingConfigRecord,
  getMatchingCatalog,
  isMatchingConfigEqualToDefault,
  isValidMatchingScope,
} from "./cfg_matching-catalog";
import {
  reconcileStoredMatchingConfig,
  validateMatchingConfigInput,
} from "./svc_matching-config-validator";

export const COL_MATCHING_CONFIGS = "matching_configs";

export interface MatchingConfigBundle {
  scope: MatchingScope;
  catalog: MatchingScopeCatalog;
  config: MatchingScopeConfigRecord;
}

function assertValidScope(scope: unknown): MatchingScope {
  if (!isValidMatchingScope(scope)) {
    throw new ValidationError(
      `Scope-ul "${String(scope)}" este invalid. Folosește "rent" (Închirieri) sau "sale" (Vânzări).`,
      { scope: String(scope) }
    );
  }
  return scope;
}

/**
 * Firestore-backed persistence repository for Matching configurations.
 *
 * Stores two completely independent documents in `matching_configs`:
 * - `matching_configs/rent` (Închirieri)
 * - `matching_configs/sale` (Vânzări)
 *
 * Modifying or resetting one scope never reads or mutates the other scope.
 */
export class MatchingConfigRepository {
  public static getConfig(scope: MatchingScope): MatchingScopeConfigRecord {
    const validScope = assertValidScope(scope);
    const existing = PersistentStoreService.get<MatchingScopeConfigRecord>(
      COL_MATCHING_CONFIGS,
      validScope
    );
    if (existing && Array.isArray(existing.attributes)) {
      return reconcileStoredMatchingConfig(validScope, existing);
    }

    const seeded = createDefaultMatchingConfigRecord(validScope, "system", 1);
    return PersistentStoreService.seedDocumentIfMissing(
      COL_MATCHING_CONFIGS,
      validScope,
      seeded
    );
  }

  public static async getConfigAsync(scope: MatchingScope): Promise<MatchingScopeConfigRecord> {
    const validScope = assertValidScope(scope);

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGet<MatchingScopeConfigRecord>(
          COL_MATCHING_CONFIGS,
          validScope
        );
        if (remote && Array.isArray(remote.attributes)) {
          const reconciled = reconcileStoredMatchingConfig(validScope, remote);
          PersistentStoreService.setCacheOnly(COL_MATCHING_CONFIGS, validScope, reconciled);
          return reconciled;
        }
      } catch {
        // Fall through to cached or default seeded record
      }
    }

    return this.getConfig(validScope);
  }

  public static async getBundleAsync(scope: MatchingScope): Promise<MatchingConfigBundle> {
    const validScope = assertValidScope(scope);
    const config = await this.getConfigAsync(validScope);
    return {
      scope: validScope,
      catalog: getMatchingCatalog(validScope),
      config,
    };
  }

  public static async getAllBundlesAsync(): Promise<Record<MatchingScope, MatchingConfigBundle>> {
    const [rent, sale] = await Promise.all([
      this.getBundleAsync("rent"),
      this.getBundleAsync("sale"),
    ]);
    return { rent, sale };
  }

  public static async saveConfigAsync(
    scope: MatchingScope,
    rawPayload: unknown,
    updatedBy: string
  ): Promise<MatchingScopeConfigRecord> {
    const validScope = assertValidScope(scope);
    const validation = validateMatchingConfigInput(validScope, rawPayload);

    if (!validation.valid) {
      const firstError = validation.errors[0]?.message || "Configurație Matching invalidă.";
      throw new ValidationError(firstError, {
        scope: validScope,
        errors: validation.errors,
      });
    }

    const existing = await this.getConfigAsync(validScope);
    const nextRecord: MatchingScopeConfigRecord = {
      id: `matching_${validScope}`,
      scope: validScope,
      schemaVersion: MATCHING_CONFIG_SCHEMA_VERSION,
      version: (existing.version || 1) + 1,
      isDefault: isMatchingConfigEqualToDefault(validScope, validation.rules),
      attributes: validation.rules,
      updatedBy: (updatedBy || "super_admin").trim().slice(0, 160),
      updatedAt: new Date().toISOString(),
    };

    await PersistentStoreService.setAsync(COL_MATCHING_CONFIGS, validScope, nextRecord);
    return nextRecord;
  }

  public static async resetConfigAsync(
    scope: MatchingScope,
    updatedBy: string
  ): Promise<MatchingScopeConfigRecord> {
    const validScope = assertValidScope(scope);
    const existing = await this.getConfigAsync(validScope);
    const defaultRules = buildDefaultAttributeRules(validScope);

    const resetRecord: MatchingScopeConfigRecord = {
      id: `matching_${validScope}`,
      scope: validScope,
      schemaVersion: MATCHING_CONFIG_SCHEMA_VERSION,
      version: (existing.version || 1) + 1,
      isDefault: true,
      attributes: defaultRules,
      updatedBy: (updatedBy || "super_admin").trim().slice(0, 160),
      updatedAt: new Date().toISOString(),
    };

    await PersistentStoreService.setAsync(COL_MATCHING_CONFIGS, validScope, resetRecord);
    return resetRecord;
  }
}
