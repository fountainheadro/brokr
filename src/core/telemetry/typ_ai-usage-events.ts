/**
 * Canonical catalog of every AI-powered functionality in the platform,
 * USD pricing engine, and structured usage event schema for Super Admin → AI.
 */

export type AiFeatureId =
  | "cover_photo_ai"
  | "cover_photo_batch"
  | "photo_set_enhance"
  | "extract_property_full"
  | "extract_property_basic"
  | "generate_property_text"
  | "ai_voice_call";

export type AiFeatureTabId = "all" | "monitor" | "errors" | AiFeatureId;

export type AiUsageStatus = "success" | "rate_limited" | "error";

export interface AiFeatureDefinition {
  id: AiFeatureId;
  label: string;
  shortLabel: string;
  description: string;
  defaultModel: string;
  endpointLabel: string;
  isBatchDiscount?: boolean;
}

export const AI_FEATURE_CATALOG: ReadonlyArray<AiFeatureDefinition> = [
  {
    id: "cover_photo_ai",
    label: "AI Copertă",
    shortLabel: "AI Copertă",
    description:
      "Retușare profesională AI în timp real (1024px) aplicată pe fotografia de copertă din Detalii Proprietate.",
    defaultModel: "gemini-3.1-flash-lite-image",
    endpointLabel: "POST /api/properties/enhance-cover-ai",
  },
  {
    id: "cover_photo_batch",
    label: "AI Copertă Batch (-50%)",
    shortLabel: "Copertă Batch",
    description:
      "Procesare asincronă Gemini Batch API (-50% cost) pentru fotografia de copertă a proprietății.",
    defaultModel: "gemini-3.1-flash-lite-image",
    endpointLabel: "POST /api/properties/enhance-cover-ai/batch",
    isBatchDiscount: true,
  },
  {
    id: "photo_set_enhance",
    label: "Preset Pro Fotografii",
    shortLabel: "Preset Pro Foto",
    description:
      "Analiză multimodală a întregii galerii foto pentru uniformizarea culorilor, expunerii și contrastului.",
    defaultModel: "gemini-3.1-flash-lite",
    endpointLabel: "POST /api/properties/enhance-images",
  },
  {
    id: "extract_property_full",
    label: "Extracție Proprietate",
    shortLabel: "Extracție Completă",
    description:
      "Extragere completă CRM (caracteristici, dotări, clasificare poze și descriere) dintr-un anunț extern.",
    defaultModel: "gemini-4-hydrogen",
    endpointLabel: "POST /api/extract-data",
  },
  {
    id: "extract_property_basic",
    label: "Extracție Rapidă Lead",
    shortLabel: "Extracție Rapidă",
    description:
      "Extragere rapidă a datelor de bază ale anunțului (titlu, zonă, preț, telefon, categorie, tranzacție).",
    defaultModel: "gemini-3.1-flash-lite",
    endpointLabel: "POST /api/extract-basic",
  },
  {
    id: "generate_property_text",
    label: "Copywriter Titlu & Descriere",
    shortLabel: "Titlu & Descriere",
    description:
      "Generare la cerere a titlului standardizat și a rezumatului de marketing pentru proprietate.",
    defaultModel: "gemini-3.1-flash-lite",
    endpointLabel: "POST /api/generate-ai-text",
  },
  {
    id: "ai_voice_call",
    label: "Apeluri Vocale AI",
    shortLabel: "Apeluri AI",
    description:
      "Asistent vocal în timp real (Gemini Live) și extragere automată de notițe structurate din transcriere.",
    defaultModel: "gemini-3.8-live / gemini-4-hydrogen",
    endpointLabel: "WS /api/ai-call/stream",
  },
] as const;

export const AI_FEATURE_MAP: Record<AiFeatureId, AiFeatureDefinition> = AI_FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AiFeatureId, AiFeatureDefinition>
);

export function isValidAiFeatureId(val: unknown): val is AiFeatureId {
  return typeof val === "string" && val in AI_FEATURE_MAP;
}

export interface AiUsageActor {
  tenantId: string;
  agencyName?: string;
  agentUserId?: string;
  agentName?: string;
  agentEmail?: string;
}

export interface AiUsageEventRecord {
  id: string;
  kind: "ai_usage_event";
  featureId: AiFeatureId;
  featureLabel: string;
  tenantId: string;
  agencyName: string;
  agentUserId: string;
  agentName: string;
  agentEmail: string;
  model: string;
  isBatch: boolean;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  usedExactMetadata: boolean;
  status: AiUsageStatus;
  errorCode?: string;
  errorMessage?: string;
  httpStatus?: number;
  propertyId?: string;
  durationMs?: number;
  createdAt: string;
}

export interface AiErrorAgentBucket {
  agentKey: string;
  agentUserId: string;
  agentName: string;
  agentEmail: string;
  errorCount: number;
  rateLimitedCount: number;
  lastErrorAt: string;
  lastErrorMessage: string;
  lastErrorCode: string;
  events: AiUsageEventRecord[];
}

export interface AiErrorAgencyGroup {
  tenantId: string;
  agencyName: string;
  totalErrors: number;
  rateLimitedCount: number;
  otherErrorsCount: number;
  affectedAgentsCount: number;
  lastErrorAt: string;
  agents: AiErrorAgentBucket[];
}

export interface PlatformAiBudgetConfig {
  id: string;
  monthlyBudgetUsd: number;
  dailyTokenLimit: number;
  dailyRequestLimit: number;
  warningThresholdPct: number;
  criticalThresholdPct: number;
  billingPortalUrl: string;
  autoRecommendBatchOn429: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface PlatformAiAgencyQuotaAlert {
  tenantId: string;
  agencyName: string;
  tokensUsed: number;
  tokenLimit: number;
  percentUsed: number;
  requestCount: number;
  status: "warning" | "critical";
}

export interface PlatformAiHealthSnapshot {
  status: "healthy" | "warning" | "critical";
  headline: string;
  reasons: string[];
  checkedAtIso: string;
  apiKeyConfigured: boolean;
  resetAtIso: string;
  dateKeyPt: string;
  dailyTokens: {
    used: number;
    limit: number;
    remaining: number;
    percentUsed: number;
  };
  dailyRequests: {
    used: number;
    limit: number;
    remaining: number;
    percentUsed: number;
  };
  monthlyBudgetUsd: {
    spentUsd: number;
    limitUsd: number;
    remainingUsd: number;
    percentUsed: number;
    todayUsd: number;
    estimatedDaysLeft: number | null;
  };
  errors: {
    rateLimitedLast15m: number;
    rateLimitedLast24h: number;
    otherErrorsLast24h: number;
    totalErrorsLast24h: number;
    lastError: {
      id: string;
      createdAt: string;
      status: AiUsageStatus;
      errorCode: string;
      errorMessage: string;
      agencyName: string;
      tenantId: string;
      agentName: string;
      agentEmail: string;
      featureLabel: string;
      model: string;
    } | null;
  };
  agencyQuotaAlerts: PlatformAiAgencyQuotaAlert[];
  budgetConfig: PlatformAiBudgetConfig;
  paymentLinks: {
    aiStudioBillingUrl: string;
    aiStudioSpendUrl: string;
    aiStudioUsageUrl: string;
    cloudBillingUrl: string;
    cloudQuotasUrl: string;
    customBillingUrl: string | null;
  };
}

export interface AiFeatureTabSummary {
  featureId: AiFeatureId;
  label: string;
  shortLabel: string;
  description: string;
  defaultModel: string;
  requestsCount: number;
  successCount: number;
  rateLimitedCount: number;
  errorCount: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  uniqueAgenciesCount: number;
  uniqueAgentsCount: number;
  lastUsedAt: string | null;
}

export interface AiAgencyBreakdownRow {
  tenantId: string;
  agencyName: string;
  requestsCount: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  uniqueAgentsCount: number;
  topModel: string;
  lastUsedAt: string | null;
}

export interface AiPlatformUsageResponse {
  activeFeature: AiFeatureTabId;
  totals: {
    requestsCount: number;
    successCount: number;
    rateLimitedCount: number;
    errorCount: number;
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
    uniqueAgenciesCount: number;
    uniqueAgentsCount: number;
  };
  features: AiFeatureTabSummary[];
  agencyBreakdown: AiAgencyBreakdownRow[];
  agenciesFilterOptions: Array<{ tenantId: string; agencyName: string }>;
  events: AiUsageEventRecord[];
  totalMatchingEvents: number;
  totalErrorsCount: number;
  errorGroupsByAgency: AiErrorAgencyGroup[];
}

/**
 * USD pricing per 1,000,000 tokens aligned with Google Gemini Developer API rates.
 * Batch API calls receive a 50% discount (`isBatch = true`).
 */
export interface ModelUsdPricing {
  inputUsdPer1M: number;
  outputUsdPer1M: number;
  /** Default output token count when an image generation call returns an image without explicit usage metadata */
  defaultImageOutputTokens?: number;
}

export function resolveGeminiModelPricingUsd(model: string): ModelUsdPricing {
  const m = String(model || "").toLowerCase();

  // Image generation & editing models (e.g. gemini-3.1-flash-lite-image, gemini-nano-banana-3, gemini-3-pro-image)
  if (m.includes("image") || m.includes("banana")) {
    if (m.includes("pro") || m.includes("banana-3")) {
      return {
        inputUsdPer1M: 1.25,
        outputUsdPer1M: 60.0, // ~$0.077 per 1K image (~1290 tokens)
        defaultImageOutputTokens: 1290,
      };
    }
    return {
      inputUsdPer1M: 0.25,
      outputUsdPer1M: 30.0, // ~$0.0387 per 1024px image (1290 output tokens)
      defaultImageOutputTokens: 1290,
    };
  }

  // Live Audio models (gemini-3.8-live / gemini-4-live)
  if (m.includes("live")) {
    return {
      inputUsdPer1M: 0.5,
      outputUsdPer1M: 2.0,
    };
  }

  // Flash-Lite models (gemini-3.1-flash-lite / gemini-3.5-flash-lite)
  if (m.includes("flash-lite") || m.includes("lite")) {
    return {
      inputUsdPer1M: 0.1,
      outputUsdPer1M: 0.4,
    };
  }

  // Flash / Helium models
  if (m.includes("flash") || m.includes("helium")) {
    return {
      inputUsdPer1M: 0.3,
      outputUsdPer1M: 2.5,
    };
  }

  // Pro / Hydrogen / Neon / Carbon / Argon models
  if (
    m.includes("hydrogen") ||
    m.includes("neon") ||
    m.includes("carbon") ||
    m.includes("argon") ||
    m.includes("pro") ||
    m.includes("ultra")
  ) {
    return {
      inputUsdPer1M: 1.25,
      outputUsdPer1M: 10.0,
    };
  }

  return {
    inputUsdPer1M: 0.3,
    outputUsdPer1M: 2.5,
  };
}

export function roundUsd(value: number, decimals = 6): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function estimateGeminiCostUsd(params: {
  model: string;
  promptTokens: number;
  outputTokens: number;
  isBatch?: boolean;
}): number {
  const pricing = resolveGeminiModelPricingUsd(params.model);
  const multiplier = params.isBatch ? 0.5 : 1.0;
  const raw =
    ((Math.max(0, params.promptTokens) / 1_000_000) * pricing.inputUsdPer1M +
      (Math.max(0, params.outputTokens) / 1_000_000) * pricing.outputUsdPer1M) *
    multiplier;
  return roundUsd(raw, 6);
}

/**
 * Extracts exact token counts from BOTH `@google/genai` surfaces:
 * - `ai.models.generateContent` / Batch (`response.usageMetadata`)
 * - `ai.interactions.create` (`interaction.usage`)
 */
export function extractDetailedGeminiTokens(params: {
  model: string;
  response: any;
  isBatch?: boolean;
  fallbackPromptChars?: number;
  fallbackOutputChars?: number;
  isImageOutput?: boolean;
}): {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  usedExactMetadata: boolean;
} {
  const meta = params.response?.usageMetadata;
  const interactionUsage = params.response?.usage;

  const rawPrompt =
    typeof meta?.promptTokenCount === "number"
      ? meta.promptTokenCount
      : typeof interactionUsage?.total_input_tokens === "number"
        ? interactionUsage.total_input_tokens
        : typeof interactionUsage?.input_tokens === "number"
          ? interactionUsage.input_tokens
          : null;

  const rawCandidates =
    typeof meta?.candidatesTokenCount === "number"
      ? meta.candidatesTokenCount
      : typeof interactionUsage?.total_output_tokens === "number"
        ? interactionUsage.total_output_tokens
        : typeof interactionUsage?.output_tokens === "number"
          ? interactionUsage.output_tokens
          : null;

  const rawThoughts =
    typeof meta?.thoughtsTokenCount === "number"
      ? meta.thoughtsTokenCount
      : typeof interactionUsage?.total_thought_tokens === "number"
        ? interactionUsage.total_thought_tokens
        : 0;

  const rawTotal =
    typeof meta?.totalTokenCount === "number"
      ? meta.totalTokenCount
      : typeof interactionUsage?.total_tokens === "number"
        ? interactionUsage.total_tokens
        : null;

  const hasExactPrompt = rawPrompt !== null && Number.isFinite(rawPrompt) && rawPrompt >= 0;
  const hasExactOutput = rawCandidates !== null && Number.isFinite(rawCandidates) && rawCandidates >= 0;
  const hasExactTotal = rawTotal !== null && Number.isFinite(rawTotal) && rawTotal >= 0;

  const pricing = resolveGeminiModelPricingUsd(params.model);

  const promptTokens = hasExactPrompt
    ? Math.floor(rawPrompt!)
    : params.fallbackPromptChars
      ? Math.ceil(Math.max(0, params.fallbackPromptChars) / 4)
      : 0;

  let outputTokens: number;
  if (hasExactOutput) {
    outputTokens = Math.floor(rawCandidates!) + (Number.isFinite(rawThoughts) && rawThoughts > 0 ? Math.floor(rawThoughts) : 0);
  } else if (params.isImageOutput) {
    outputTokens = pricing.defaultImageOutputTokens ?? 1290;
  } else if (params.fallbackOutputChars) {
    outputTokens = Math.ceil(Math.max(0, params.fallbackOutputChars) / 4);
  } else {
    outputTokens = 0;
  }

  const totalTokens = hasExactTotal
    ? Math.max(Math.floor(rawTotal!), promptTokens + outputTokens)
    : promptTokens + outputTokens;

  const costUsd = estimateGeminiCostUsd({
    model: params.model,
    promptTokens,
    outputTokens,
    isBatch: params.isBatch,
  });

  return {
    promptTokens,
    outputTokens,
    totalTokens,
    costUsd,
    usedExactMetadata: hasExactPrompt || hasExactOutput || hasExactTotal,
  };
}

/**
 * Extracts verified agency + agent identity from an Express request carrying `tenantContext`.
 */
export function resolveAiActorFromRequest(req: any): AiUsageActor {
  const tc = req?.tenantContext;
  const authUser = req?.authUser;
  const tenantId = String(tc?.tenantId || "ten_brokr_default").trim() || "ten_brokr_default";
  const agencyName = String(tc?.tenantName || "").trim();
  const agentUserId = String(tc?.userId || authUser?.uid || "system").trim() || "system";
  const fullNameFromParts = `${String(tc?.userFirstName || "").trim()} ${String(
    tc?.userLastName || ""
  ).trim()}`.trim();
  const agentName =
    String(tc?.userName || "").trim() ||
    fullNameFromParts ||
    String(authUser?.name || "").trim() ||
    String(tc?.userEmail || authUser?.email || "").split("@")[0] ||
    "Agent";
  const agentEmail = String(tc?.userEmail || authUser?.email || "").trim();

  return {
    tenantId,
    agencyName,
    agentUserId,
    agentName,
    agentEmail,
  };
}
