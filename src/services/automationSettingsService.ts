import { auth } from "../lib/firebase";
import { getApiAuthHeaders } from "../lib/apiAuth";
import {
  AgencyAutomationConfigRecord,
  DEFAULT_TITLE_AUTOMATION_RULE,
  TitleAutomationRule,
  normalizeTitleAutomationRule,
} from "../core/automation/typ_title-automation";
import {
  AgencyPhotoEnhancementConfigRecord,
  PhotoEnhancementConfig,
  createDefaultPhotoEnhancementConfig,
  normalizePhotoEnhancementConfig,
} from "../core/automation/typ_photo-automation";
import {
  AgencyAiAssistConfigRecord,
  AgencyAiAssistConfig,
  createDefaultAiAssistConfig,
  normalizeAiAssistConfig,
} from "../core/automation/typ_ai-assist-automation";

const STORAGE_KEY_PREFIX = "brokr_title_automation_rule";
const PHOTO_STORAGE_KEY_PREFIX = "brokr_photo_automation_config";
const AI_ASSIST_STORAGE_KEY_PREFIX = "brokr_ai_assist_automation_config";

function getCacheKey(tenantId?: string): string {
  return tenantId ? `${STORAGE_KEY_PREFIX}_${tenantId}` : STORAGE_KEY_PREFIX;
}

function getPhotoCacheKey(tenantId?: string): string {
  return tenantId ? `${PHOTO_STORAGE_KEY_PREFIX}_${tenantId}` : PHOTO_STORAGE_KEY_PREFIX;
}

function getAiAssistCacheKey(tenantId?: string): string {
  return tenantId ? `${AI_ASSIST_STORAGE_KEY_PREFIX}_${tenantId}` : AI_ASSIST_STORAGE_KEY_PREFIX;
}

export function getCachedAiAssistConfig(tenantId?: string): AgencyAiAssistConfig {
  if (typeof window !== "undefined") {
    try {
      const raw =
        window.localStorage.getItem(getAiAssistCacheKey(tenantId)) ||
        window.localStorage.getItem(AI_ASSIST_STORAGE_KEY_PREFIX);
      if (raw) {
        return normalizeAiAssistConfig(JSON.parse(raw));
      }
    } catch {
      // ignore storage errors
    }
  }
  return createDefaultAiAssistConfig();
}

function setCachedAiAssistConfig(config: AgencyAiAssistConfig, tenantId?: string): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(config);
    window.localStorage.setItem(AI_ASSIST_STORAGE_KEY_PREFIX, serialized);
    if (tenantId) {
      window.localStorage.setItem(getAiAssistCacheKey(tenantId), serialized);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedPhotoConfig(tenantId?: string): PhotoEnhancementConfig {
  if (typeof window !== "undefined") {
    try {
      const raw =
        window.localStorage.getItem(getPhotoCacheKey(tenantId)) ||
        window.localStorage.getItem(PHOTO_STORAGE_KEY_PREFIX);
      if (raw) {
        return normalizePhotoEnhancementConfig(JSON.parse(raw));
      }
    } catch {
      // ignore storage errors
    }
  }
  return createDefaultPhotoEnhancementConfig();
}

function setCachedPhotoConfig(config: PhotoEnhancementConfig, tenantId?: string): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(config);
    window.localStorage.setItem(PHOTO_STORAGE_KEY_PREFIX, serialized);
    if (tenantId) {
      window.localStorage.setItem(getPhotoCacheKey(tenantId), serialized);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedTitleRule(tenantId?: string): TitleAutomationRule {
  if (typeof window !== "undefined") {
    try {
      const raw =
        window.localStorage.getItem(getCacheKey(tenantId)) ||
        window.localStorage.getItem(STORAGE_KEY_PREFIX);
      if (raw) {
        return normalizeTitleAutomationRule(JSON.parse(raw));
      }
    } catch {
      // ignore storage errors
    }
  }
  return normalizeTitleAutomationRule(DEFAULT_TITLE_AUTOMATION_RULE);
}

function setCachedTitleRule(rule: TitleAutomationRule, tenantId?: string): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(rule);
    window.localStorage.setItem(STORAGE_KEY_PREFIX, serialized);
    if (tenantId) {
      window.localStorage.setItem(getCacheKey(tenantId), serialized);
    }
  } catch {
    // ignore storage errors
  }
}

export const automationSettingsService = {
  async fetchTitleRule(tenantId?: string): Promise<AgencyAutomationConfigRecord | null> {
    if (!auth.currentUser) {
      return {
        id: `auto_${tenantId || "default"}`,
        tenantId: tenantId || "ten_brokr_default",
        titleRule: getCachedTitleRule(tenantId),
        version: 1,
        updatedBy: "local",
        updatedAt: new Date().toISOString(),
      };
    }

    const headers = await getApiAuthHeaders();
    const res = await fetch("/api/tenant/automation/title-rule", { headers });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la încărcarea regulii de automatizare.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    const normalizedRule = normalizeTitleAutomationRule(record.titleRule);
    setCachedTitleRule(normalizedRule, record.tenantId || tenantId);
    return {
      ...record,
      titleRule: normalizedRule,
    };
  },

  async saveTitleRule(
    rule: TitleAutomationRule,
    tenantId?: string
  ): Promise<AgencyAutomationConfigRecord> {
    const normalized = normalizeTitleAutomationRule(rule);
    setCachedTitleRule(normalized, tenantId);

    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/tenant/automation/title-rule", {
      method: "PUT",
      headers,
      body: JSON.stringify({ titleRule: normalized }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la salvarea regulii de automatizare.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    const savedRule = normalizeTitleAutomationRule(record.titleRule);
    setCachedTitleRule(savedRule, record.tenantId || tenantId);
    return {
      ...record,
      titleRule: savedRule,
    };
  },

  async resetTitleRule(tenantId?: string): Promise<AgencyAutomationConfigRecord> {
    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/tenant/automation/title-rule/reset", {
      method: "POST",
      headers,
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la resetarea regulii de automatizare.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    const resetRule = normalizeTitleAutomationRule(record.titleRule);
    setCachedTitleRule(resetRule, record.tenantId || tenantId);
    return {
      ...record,
      titleRule: resetRule,
    };
  },

  async fetchPlatformDefaultTitleRule(): Promise<AgencyAutomationConfigRecord> {
    const headers = await getApiAuthHeaders();
    const res = await fetch("/api/platform/automation/title-rule", { headers });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la încărcarea regulii implicite a platformei.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    return {
      ...record,
      titleRule: normalizeTitleAutomationRule(record.titleRule),
    };
  },

  async savePlatformDefaultTitleRule(
    rule: TitleAutomationRule
  ): Promise<AgencyAutomationConfigRecord> {
    const normalized = normalizeTitleAutomationRule(rule);
    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/platform/automation/title-rule", {
      method: "PUT",
      headers,
      body: JSON.stringify({ titleRule: normalized }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la salvarea regulii implicite a platformei.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    return {
      ...record,
      titleRule: normalizeTitleAutomationRule(record.titleRule),
    };
  },

  async resetPlatformDefaultTitleRule(): Promise<AgencyAutomationConfigRecord> {
    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/platform/automation/title-rule/reset", {
      method: "POST",
      headers,
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la resetarea regulii implicite a platformei.");
    }
    const record = json.data as AgencyAutomationConfigRecord;
    return {
      ...record,
      titleRule: normalizeTitleAutomationRule(record.titleRule),
    };
  },

  async fetchPhotoConfig(
    tenantId?: string
  ): Promise<AgencyPhotoEnhancementConfigRecord | null> {
    if (!auth.currentUser) {
      return {
        id: `auto_${tenantId || "default"}`,
        tenantId: tenantId || "ten_brokr_default",
        photoConfig: getCachedPhotoConfig(tenantId),
        version: 1,
        updatedBy: "local",
        updatedAt: new Date().toISOString(),
      };
    }

    const headers = await getApiAuthHeaders();
    const res = await fetch("/api/tenant/automation/photo-config", { headers });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(
        json?.error?.message || "Eroare la încărcarea setărilor AI pentru fotografii."
      );
    }
    const record = json.data as AgencyPhotoEnhancementConfigRecord;
    const normalized = normalizePhotoEnhancementConfig(record.photoConfig);
    setCachedPhotoConfig(normalized, record.tenantId || tenantId);
    return {
      ...record,
      photoConfig: normalized,
    };
  },

  async savePhotoConfig(
    photoConfig: PhotoEnhancementConfig,
    tenantId?: string
  ): Promise<AgencyPhotoEnhancementConfigRecord> {
    const normalized = normalizePhotoEnhancementConfig(photoConfig);
    setCachedPhotoConfig(normalized, tenantId);

    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/tenant/automation/photo-config", {
      method: "PUT",
      headers,
      body: JSON.stringify({ photoConfig: normalized }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Eroare la salvarea setărilor AI pentru fotografii.");
    }
    const record = json.data as AgencyPhotoEnhancementConfigRecord;
    const saved = normalizePhotoEnhancementConfig(record.photoConfig);
    setCachedPhotoConfig(saved, record.tenantId || tenantId);
    return {
      ...record,
      photoConfig: saved,
    };
  },

  async resetPhotoConfig(tenantId?: string): Promise<AgencyPhotoEnhancementConfigRecord> {
    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/tenant/automation/photo-config/reset", {
      method: "POST",
      headers,
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(
        json?.error?.message || "Eroare la resetarea setărilor AI pentru fotografii."
      );
    }
    const record = json.data as AgencyPhotoEnhancementConfigRecord;
    const reset = normalizePhotoEnhancementConfig(record.photoConfig);
    setCachedPhotoConfig(reset, record.tenantId || tenantId);
    return {
      ...record,
      photoConfig: reset,
    };
  },

  async fetchAiAssistConfig(tenantId?: string): Promise<AgencyAiAssistConfigRecord | null> {
    if (!auth.currentUser) {
      return {
        id: `auto_${tenantId || "default"}`,
        tenantId: tenantId || "ten_brokr_default",
        aiAssistConfig: getCachedAiAssistConfig(tenantId),
        version: 1,
        updatedBy: "local",
        updatedAt: new Date().toISOString(),
      };
    }

    const headers = await getApiAuthHeaders();
    const res = await fetch("/api/tenant/automation/ai-assist-config", { headers });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(
        json?.error?.message || "Eroare la încărcarea setărilor de asistență AI."
      );
    }
    const record = json.data as AgencyAiAssistConfigRecord;
    const normalized = normalizeAiAssistConfig(record.aiAssistConfig);
    setCachedAiAssistConfig(normalized, record.tenantId || tenantId);
    return {
      ...record,
      aiAssistConfig: normalized,
    };
  },

  async saveAiAssistConfig(
    aiAssistConfig: AgencyAiAssistConfig,
    tenantId?: string
  ): Promise<AgencyAiAssistConfigRecord> {
    const normalized = normalizeAiAssistConfig(aiAssistConfig);
    setCachedAiAssistConfig(normalized, tenantId);

    const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const res = await fetch("/api/tenant/automation/ai-assist-config", {
      method: "PUT",
      headers,
      body: JSON.stringify({ aiAssistConfig: normalized }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(
        json?.error?.message || "Eroare la salvarea setărilor de asistență AI."
      );
    }
    const record = json.data as AgencyAiAssistConfigRecord;
    const saved = normalizeAiAssistConfig(record.aiAssistConfig);
    setCachedAiAssistConfig(saved, record.tenantId || tenantId);
    return {
      ...record,
      aiAssistConfig: saved,
    };
  },

  getCachedTitleRule,
  getCachedPhotoConfig,
  getCachedAiAssistConfig,
};
