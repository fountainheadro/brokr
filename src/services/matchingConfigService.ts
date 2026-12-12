import type {
  MatchingAttributeRule,
  MatchingScope,
  MatchingScopeCatalog,
  MatchingScopeConfigRecord,
} from "../core/matching/typ_matching";
import { apiFetchJson } from "../lib/apiAuth";

export interface MatchingConfigBundle {
  scope: MatchingScope;
  catalog: MatchingScopeCatalog;
  config: MatchingScopeConfigRecord;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: {
    code?: string;
    message?: string;
  };
}

function unwrapEnvelope<T>(payload: ApiEnvelope<T>, fallbackError: string): T {
  if (!payload || payload.success !== true || !payload.data) {
    throw new Error(payload?.error?.message || fallbackError);
  }
  return payload.data;
}

/**
 * Backend API client for Super Admin Matching configurations.
 * Persists exclusively in Firestore via /api/platform/matching/configs (zero localStorage).
 */
export const matchingConfigService = {
  async fetchAllConfigs(
    signal?: AbortSignal
  ): Promise<Record<MatchingScope, MatchingConfigBundle>> {
    const res = await apiFetchJson<ApiEnvelope<Record<MatchingScope, MatchingConfigBundle>>>(
      "/api/platform/matching/configs",
      { method: "GET", signal }
    );
    return unwrapEnvelope(res, "Nu am putut încărca configurațiile de Matching.");
  },

  async fetchScopeConfig(
    scope: MatchingScope,
    signal?: AbortSignal
  ): Promise<MatchingConfigBundle> {
    const res = await apiFetchJson<ApiEnvelope<MatchingConfigBundle>>(
      `/api/platform/matching/configs/${scope}`,
      { method: "GET", signal }
    );
    return unwrapEnvelope(res, `Nu am putut încărca configurația Matching (${scope}).`);
  },

  async saveScopeConfig(
    scope: MatchingScope,
    attributes: readonly MatchingAttributeRule[]
  ): Promise<MatchingConfigBundle> {
    const res = await apiFetchJson<ApiEnvelope<MatchingConfigBundle>>(
      `/api/platform/matching/configs/${scope}`,
      {
        method: "PUT",
        body: { attributes },
      }
    );
    return unwrapEnvelope(res, `Nu am putut salva configurația Matching (${scope}).`);
  },

  async resetScopeConfig(scope: MatchingScope): Promise<MatchingConfigBundle> {
    const res = await apiFetchJson<ApiEnvelope<MatchingConfigBundle>>(
      `/api/platform/matching/configs/${scope}/reset`,
      { method: "POST" }
    );
    return unwrapEnvelope(res, `Nu am putut reseta configurația Matching (${scope}).`);
  },
};
