import { Lead, leadsService } from "../services/leadsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { getCleanDisplayImageUrl } from "./imageUtils";
import { getImageIdentityKey } from "./publicContentUtils";

export interface CoverAiPendingBatchJob {
  jobId: string;
  originalCoverUrl: string;
  status: "pending" | "running" | "failed";
  createdAt: string;
  errorMessage?: string;
}

export interface CoverAiEnhancementMeta {
  originalUrl: string;
  enhancedUrl: string;
  mode: "realtime" | "batch";
  model?: string;
  width?: number;
  height?: number;
  enhancedAt: string;
  pendingBatchJob?: CoverAiPendingBatchJob | null;
}

export interface CoverAiRealtimeResult {
  originalCoverUrl: string;
  enhancedCoverUrl: string;
  width?: number;
  height?: number;
  model?: string;
  durationMs?: number;
  images: string[];
  aiCoverEnhancement: CoverAiEnhancementMeta;
}

export interface CoverAiBatchSubmitResult {
  jobId: string;
  status: "pending" | "running" | "failed";
  originalCoverUrl: string;
  createdAt: string;
  aiCoverEnhancement: CoverAiEnhancementMeta;
}

export interface CoverAiBatchPollResult {
  jobId: string;
  status: "pending" | "running" | "succeeded" | "failed";
  rawState?: string;
  originalCoverUrl: string;
  enhancedCoverUrl?: string;
  errorMessage?: string;
  images?: string[];
  aiCoverEnhancement?: CoverAiEnhancementMeta;
}

const CRM_IMAGE_CATEGORIES = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;

function stripDisplayWidthParam(urlStr: string): string {
  if (!urlStr || typeof urlStr !== "string") return "";
  const trimmed = urlStr.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;
  const qIndex = trimmed.indexOf("?");
  if (qIndex === -1) return trimmed;
  const base = trimmed.slice(0, qIndex);
  const params = new URLSearchParams(trimmed.slice(qIndex + 1));
  params.delete("w");
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function normalizeUrlForApi(raw: string): string {
  return stripDisplayWidthParam(getCleanDisplayImageUrl(raw) || raw);
}

export function isSameCoverPhotoUrl(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const normA = normalizeUrlForApi(a);
  const normB = normalizeUrlForApi(b);
  if (normA === normB) return true;
  const idA = getImageIdentityKey(normA);
  const idB = getImageIdentityKey(normB);
  return Boolean(idA && idB && idA === idB);
}

/**
 * Resolves the clean source URL to feed into Gemini for cover enhancement.
 * If the current cover photo was already enhanced previously, re-uses the original
 * un-edited cover photo as source so repeated runs never degrade quality and
 * Before/After always compares against the true original.
 */
export function resolveCoverSourceForEnhancement(
  lead: Lead,
  currentCoverUrl: string
): string {
  const existing = lead.aiCoverEnhancement;
  if (
    existing?.originalUrl &&
    existing?.enhancedUrl &&
    isSameCoverPhotoUrl(existing.enhancedUrl, currentCoverUrl)
  ) {
    return normalizeUrlForApi(existing.originalUrl);
  }
  return normalizeUrlForApi(currentCoverUrl);
}

/**
 * Replaces ONLY the cover photo (slot 0 + lead.coverImage + matching category entry)
 * leaving all other gallery photos 100% untouched, persists to Firestore,
 * refreshes the public share snapshot, and notifies the parent view.
 */
async function persistCoverReplacementOnly(params: {
  lead: Lead;
  currentImages: string[];
  previousCoverUrl: string;
  nextCoverUrl: string;
  aiCoverEnhancement: CoverAiEnhancementMeta | null;
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<string[]> {
  const {
    lead,
    currentImages,
    previousCoverUrl,
    nextCoverUrl,
    aiCoverEnhancement,
    tenantId,
    onUpdateLead,
  } = params;

  if (!lead?.id) {
    throw new Error("ID-ul proprietății lipsește.");
  }

  const nextCleanCover = normalizeUrlForApi(nextCoverUrl);
  const prevCleanCover = normalizeUrlForApi(previousCoverUrl);

  // Build updated images array modifying ONLY index 0 (the cover photo)
  const baseImages =
    currentImages.length > 0
      ? currentImages.map((u) => normalizeUrlForApi(u)).filter(Boolean)
      : [prevCleanCover].filter(Boolean);

  const nextImages = [...baseImages];
  if (nextImages.length === 0) {
    nextImages.push(nextCleanCover);
  } else {
    nextImages[0] = nextCleanCover;
  }

  // Replace ONLY the matching cover entry inside extractedData.crmData.imagini
  const existingCrmImagini = lead.extractedData?.crmData?.imagini;
  let updatedCrmImagini: any = undefined;
  if (existingCrmImagini && typeof existingCrmImagini === "object") {
    updatedCrmImagini = { ...existingCrmImagini };
    let replacedInCategory = false;

    for (const cat of CRM_IMAGE_CATEGORIES) {
      if (Array.isArray(existingCrmImagini[cat])) {
        updatedCrmImagini[cat] = existingCrmImagini[cat].map((item: any) => {
          const itemUrl =
            typeof item === "string"
              ? item
              : item && typeof item === "object" && typeof item.original === "string"
                ? item.original
                : "";
          if (!replacedInCategory && itemUrl && isSameCoverPhotoUrl(itemUrl, prevCleanCover)) {
            replacedInCategory = true;
            return typeof item === "string" ? nextCleanCover : { ...item, original: nextCleanCover };
          }
          return item;
        });
      }
    }
  }

  const firestoreUpdates: Record<string, any> = {
    coverImage: nextCleanCover,
    images: nextImages,
    aiCoverEnhancement: aiCoverEnhancement ?? null,
  };
  if (updatedCrmImagini) {
    firestoreUpdates["extractedData.crmData.imagini"] = updatedCrmImagini;
  }

  await leadsService.updateLeadData(lead.id, firestoreUpdates);

  const nextExtractedData = updatedCrmImagini
    ? {
        ...lead.extractedData,
        crmData: {
          ...(lead.extractedData?.crmData as any),
          imagini: updatedCrmImagini,
        },
      }
    : lead.extractedData;

  const partialLeadUpdate: Partial<Lead> = {
    coverImage: nextCleanCover,
    images: nextImages,
    aiCoverEnhancement: aiCoverEnhancement ?? null,
    ...(nextExtractedData ? { extractedData: nextExtractedData as any } : {}),
  };

  onUpdateLead?.(partialLeadUpdate);

  try {
    await publishPublicShareSnapshot(
      {
        ...lead,
        ...partialLeadUpdate,
      },
      { tenantId, force: true }
    );
  } catch {
    // Non-blocking: Firestore record is already updated
  }

  return nextImages.map((u) => getCleanDisplayImageUrl(u) || u);
}

/**
 * Real-time AI cover enhancement (1024px longest side) for the cover photo ONLY.
 */
export async function enhanceCoverPhotoRealtime(params: {
  lead: Lead;
  currentImages: string[];
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<CoverAiRealtimeResult> {
  const { lead, currentImages, tenantId, onUpdateLead } = params;
  if (!lead?.id) throw new Error("ID-ul proprietății lipsește.");

  const activeCover = currentImages[0] || lead.coverImage || "";
  if (!activeCover) {
    throw new Error("Nu există o fotografie de copertă disponibilă.");
  }

  const sourceCoverUrl = resolveCoverSourceForEnhancement(lead, activeCover);
  const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
  const bodyJson = JSON.stringify({
    propertyId: lead.id,
    coverImage: sourceCoverUrl,
  });

  let response: Response | null = null;
  let errPayload: any = {};

  for (let attempt = 0; attempt < 2; attempt++) {
    response = await fetch("/api/properties/enhance-cover-ai", {
      method: "POST",
      headers,
      body: bodyJson,
    });
    if (response.ok) break;

    errPayload = await response.json().catch(() => null);
    const isProxyRestartBlip =
      attempt === 0 &&
      (response.status === 502 || response.status === 503) &&
      (!errPayload || (!errPayload?.error?.message && typeof errPayload?.error !== "string"));

    if (isProxyRestartBlip) {
      await new Promise((r) => window.setTimeout(r, 2500));
      continue;
    }
    break;
  }

  if (!response || !response.ok) {
    const status = response?.status ?? 502;
    const msg =
      errPayload?.error?.message ||
      (typeof errPayload?.error === "string" ? errPayload.error : "") ||
      `Îmbunătățirea AI a copertei a eșuat (HTTP ${status}). Reîncercați în câteva secunde.`;
    throw new Error(msg);
  }

  const rawOkText = await response.text().catch(() => "");
  let payload: any = null;
  try {
    payload = rawOkText.trim() ? JSON.parse(rawOkText) : null;
  } catch {
    throw new Error(
      `Serverul a returnat un răspuns invalid la generarea copertei AI (HTTP ${response.status}). Reîncercați.`
    );
  }
  const data = payload?.data || payload;
  const enhancedCoverUrl =
    typeof data?.enhancedCoverUrl === "string" ? data.enhancedCoverUrl.trim() : "";

  if (!enhancedCoverUrl) {
    throw new Error("Serverul nu a returnat URL-ul noii fotografii de copertă.");
  }

  const aiCoverEnhancement: CoverAiEnhancementMeta = {
    originalUrl: sourceCoverUrl,
    enhancedUrl: enhancedCoverUrl,
    mode: "realtime",
    model: typeof data?.model === "string" ? data.model : undefined,
    width: typeof data?.width === "number" ? data.width : undefined,
    height: typeof data?.height === "number" ? data.height : undefined,
    enhancedAt: new Date().toISOString(),
    pendingBatchJob: null,
  };

  const updatedDisplayImages = await persistCoverReplacementOnly({
    lead,
    currentImages,
    previousCoverUrl: activeCover,
    nextCoverUrl: enhancedCoverUrl,
    aiCoverEnhancement,
    tenantId,
    onUpdateLead,
  });

  return {
    originalCoverUrl: sourceCoverUrl,
    enhancedCoverUrl,
    width: aiCoverEnhancement.width,
    height: aiCoverEnhancement.height,
    model: aiCoverEnhancement.model,
    durationMs: typeof data?.durationMs === "number" ? data.durationMs : undefined,
    images: updatedDisplayImages,
    aiCoverEnhancement,
  };
}

/**
 * Submits ONLY the cover photo to Gemini Batch API (-50% discount) and persists
 * the pending job metadata on the property record.
 */
export async function submitCoverPhotoBatch(params: {
  lead: Lead;
  currentImages: string[];
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<CoverAiBatchSubmitResult> {
  const { lead, currentImages, onUpdateLead } = params;
  if (!lead?.id) throw new Error("ID-ul proprietății lipsește.");

  const activeCover = currentImages[0] || lead.coverImage || "";
  if (!activeCover) {
    throw new Error("Nu există o fotografie de copertă disponibilă.");
  }

  const sourceCoverUrl = resolveCoverSourceForEnhancement(lead, activeCover);
  const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
  const response = await fetch("/api/properties/enhance-cover-ai/batch", {
    method: "POST",
    headers,
    body: JSON.stringify({
      propertyId: lead.id,
      coverImage: sourceCoverUrl,
    }),
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    const msg =
      errPayload?.error?.message ||
      (typeof errPayload?.error === "string" ? errPayload.error : "") ||
      `Trimiterea Batch a eșuat (HTTP ${response.status}).`;
    throw new Error(msg);
  }

  const payload = await response.json();
  const data = payload?.data || payload;
  const jobId = typeof data?.jobId === "string" ? data.jobId.trim() : "";
  if (!jobId) {
    throw new Error("Serverul nu a returnat ID-ul job-ului Batch.");
  }

  const createdAt =
    typeof data?.createdAt === "string" ? data.createdAt : new Date().toISOString();
  const status: "pending" | "running" | "failed" =
    data?.status === "running" ? "running" : data?.status === "failed" ? "failed" : "pending";

  const pendingBatchJob: CoverAiPendingBatchJob = {
    jobId,
    originalCoverUrl: sourceCoverUrl,
    status,
    createdAt,
  };

  const prevMeta = lead.aiCoverEnhancement;
  const nextMeta: CoverAiEnhancementMeta = {
    originalUrl: prevMeta?.originalUrl || sourceCoverUrl,
    enhancedUrl: prevMeta?.enhancedUrl || "",
    mode: prevMeta?.mode || "batch",
    model: prevMeta?.model,
    width: prevMeta?.width,
    height: prevMeta?.height,
    enhancedAt: prevMeta?.enhancedAt || "",
    pendingBatchJob,
  };

  await leadsService.updateLeadData(lead.id, { aiCoverEnhancement: nextMeta });
  onUpdateLead?.({ aiCoverEnhancement: nextMeta });

  return {
    jobId,
    status,
    originalCoverUrl: sourceCoverUrl,
    createdAt,
    aiCoverEnhancement: nextMeta,
  };
}

/**
 * Checks status of a pending Gemini Batch job for the cover photo.
 * If succeeded, automatically replaces ONLY the cover photo and updates Firestore.
 */
export async function checkCoverPhotoBatchStatus(params: {
  lead: Lead;
  currentImages: string[];
  jobId: string;
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<CoverAiBatchPollResult> {
  const { lead, currentImages, jobId, tenantId, onUpdateLead } = params;
  if (!lead?.id) throw new Error("ID-ul proprietății lipsește.");

  const headers = await getApiAuthHeaders();
  const response = await fetch(
    `/api/properties/enhance-cover-ai/batch/${encodeURIComponent(jobId)}`,
    {
      method: "GET",
      headers,
    }
  );

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    const msg =
      errPayload?.error?.message ||
      (typeof errPayload?.error === "string" ? errPayload.error : "") ||
      `Verificarea statusului Batch a eșuat (HTTP ${response.status}).`;
    throw new Error(msg);
  }

  const payload = await response.json();
  const data = payload?.data || payload;
  const status = data?.status as "pending" | "running" | "succeeded" | "failed";
  const originalCoverUrl =
    typeof data?.originalCoverUrl === "string" && data.originalCoverUrl.trim()
      ? data.originalCoverUrl.trim()
      : lead.aiCoverEnhancement?.pendingBatchJob?.originalCoverUrl ||
        currentImages[0] ||
        lead.coverImage ||
        "";

  if (status === "succeeded" && typeof data?.enhancedCoverUrl === "string" && data.enhancedCoverUrl) {
    const activeCover = currentImages[0] || lead.coverImage || originalCoverUrl;
    const aiCoverEnhancement: CoverAiEnhancementMeta = {
      originalUrl: originalCoverUrl,
      enhancedUrl: data.enhancedCoverUrl,
      mode: "batch",
      model: typeof data?.model === "string" ? data.model : undefined,
      width: typeof data?.width === "number" ? data.width : undefined,
      height: typeof data?.height === "number" ? data.height : undefined,
      enhancedAt: new Date().toISOString(),
      pendingBatchJob: null,
    };

    const updatedDisplayImages = await persistCoverReplacementOnly({
      lead,
      currentImages,
      previousCoverUrl: activeCover,
      nextCoverUrl: data.enhancedCoverUrl,
      aiCoverEnhancement,
      tenantId,
      onUpdateLead,
    });

    return {
      jobId,
      status: "succeeded",
      rawState: data?.rawState,
      originalCoverUrl,
      enhancedCoverUrl: data.enhancedCoverUrl,
      images: updatedDisplayImages,
      aiCoverEnhancement,
    };
  }

  if (status === "failed") {
    const prevMeta = lead.aiCoverEnhancement;
    const cleanedMeta: CoverAiEnhancementMeta | null = prevMeta?.enhancedUrl
      ? { ...prevMeta, pendingBatchJob: null }
      : null;
    await leadsService.updateLeadData(lead.id, { aiCoverEnhancement: cleanedMeta });
    onUpdateLead?.({ aiCoverEnhancement: cleanedMeta });

    return {
      jobId,
      status: "failed",
      rawState: data?.rawState,
      originalCoverUrl,
      errorMessage:
        typeof data?.errorMessage === "string"
          ? data.errorMessage
          : "Job-ul Batch Gemini a eșuat.",
    };
  }

  return {
    jobId,
    status: status === "running" ? "running" : "pending",
    rawState: data?.rawState,
    originalCoverUrl,
  };
}

/**
 * Reverts ONLY the cover photo back to its original pre-AI version (Păstrează - Înainte).
 */
export async function revertCoverPhotoToOriginal(params: {
  lead: Lead;
  currentImages: string[];
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<string[]> {
  const { lead, currentImages, tenantId, onUpdateLead } = params;
  const meta = lead.aiCoverEnhancement;
  if (!meta?.originalUrl) {
    throw new Error("Nu există o fotografie originală salvată pentru copertă.");
  }

  const activeCover = currentImages[0] || lead.coverImage || meta.enhancedUrl;
  return persistCoverReplacementOnly({
    lead,
    currentImages,
    previousCoverUrl: activeCover,
    nextCoverUrl: meta.originalUrl,
    aiCoverEnhancement: null,
    tenantId,
    onUpdateLead,
  });
}

/**
 * Confirms and keeps the newly generated AI cover photo permanently (Păstrează - După),
 * clearing the pending Before/After comparison metadata.
 */
export async function acceptEnhancedCoverPhoto(params: {
  lead: Lead;
  currentImages: string[];
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<string[]> {
  const { lead, currentImages, tenantId, onUpdateLead } = params;
  const meta = lead.aiCoverEnhancement;
  if (!meta?.enhancedUrl) {
    throw new Error("Nu există o fotografie îmbunătățită AI salvată pentru copertă.");
  }

  const activeCover = currentImages[0] || lead.coverImage || meta.enhancedUrl;
  const enhancedAlreadyActive =
    isSameCoverPhotoUrl(activeCover, meta.enhancedUrl) &&
    isSameCoverPhotoUrl(lead.coverImage, meta.enhancedUrl);

  // When the AI-enhanced photo is already persisted as coverImage & images[0],
  // only clear the comparison metadata instead of re-sending the entire images/crmData payload.
  if (enhancedAlreadyActive && lead.id) {
    await leadsService.updateLeadData(lead.id, { aiCoverEnhancement: null });
    const partialLeadUpdate: Partial<Lead> = { aiCoverEnhancement: null };
    onUpdateLead?.(partialLeadUpdate);
    try {
      await publishPublicShareSnapshot(
        {
          ...lead,
          ...partialLeadUpdate,
        },
        { tenantId, force: true }
      );
    } catch {
      // Non-blocking: Firestore record is already updated
    }
    const baseImages =
      currentImages.length > 0
        ? currentImages.map((u) => getCleanDisplayImageUrl(u) || u)
        : [getCleanDisplayImageUrl(meta.enhancedUrl) || meta.enhancedUrl];
    return baseImages;
  }

  return persistCoverReplacementOnly({
    lead,
    currentImages,
    previousCoverUrl: activeCover,
    nextCoverUrl: meta.enhancedUrl,
    aiCoverEnhancement: null,
    tenantId,
    onUpdateLead,
  });
}
