export type AutomationAiSectionId = "titlu" | "descriere" | "caracteristici" | "fotografii";

export interface AgencyAiAssistConfig {
  titlu: boolean;
  descriere: boolean;
  caracteristici: boolean;
  fotografii: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AgencyAiAssistConfigRecord {
  id: string;
  tenantId: string;
  aiAssistConfig: AgencyAiAssistConfig;
  version: number;
  updatedBy: string;
  updatedAt: string;
}

export function createDefaultAiAssistConfig(): AgencyAiAssistConfig {
  return {
    titlu: false,
    descriere: false,
    caracteristici: false,
    fotografii: false,
  };
}

export function normalizeAiAssistConfig(raw: unknown): AgencyAiAssistConfig {
  const defaults = createDefaultAiAssistConfig();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }
  const input = raw as Record<string, unknown>;
  return {
    titlu: typeof input.titlu === "boolean" ? input.titlu : defaults.titlu,
    descriere: typeof input.descriere === "boolean" ? input.descriere : defaults.descriere,
    caracteristici:
      typeof input.caracteristici === "boolean" ? input.caracteristici : defaults.caracteristici,
    fotografii: typeof input.fotografii === "boolean" ? input.fotografii : defaults.fotografii,
    ...(typeof input.updatedAt === "string" && input.updatedAt
      ? { updatedAt: input.updatedAt }
      : {}),
    ...(typeof input.updatedBy === "string" && input.updatedBy
      ? { updatedBy: input.updatedBy }
      : {}),
  };
}
