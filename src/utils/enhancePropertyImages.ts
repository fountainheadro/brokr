import { Lead, leadsService } from "../services/leadsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { getCleanDisplayImageUrl } from "./imageUtils";

export interface EnhancePropertyImagesResult {
  enhanceVersion: string;
  model?: string;
  setTargetMood?: string;
  referenceCount?: number;
  analysisDurationMs?: number;
  totalCount: number;
  processedCount: number;
  enhancedCount: number;
  failedCount: number;
  avgDurationMs: number;
  images: string[];
  coverImage: string;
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

/**
 * Calls POST /api/properties/enhance-images to apply the $0/photo server-side
 * real-estate enhancement preset (auto-exposure + CLAHE shadow recovery +
 * neutral white balance + light denoise + sharpening, without altering room geometry)
 * to ALL photos of a property, persists updated URLs to Firestore, refreshes the
 * public share snapshot, and notifies the parent component immediately.
 */
export async function enhancePropertyImages(params: {
  lead: Lead;
  currentImages: string[];
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
}): Promise<EnhancePropertyImagesResult> {
  const { lead, currentImages, tenantId, onUpdateLead } = params;
  if (!lead?.id) {
    throw new Error("ID-ul proprietății lipsește.");
  }

  const normalizedList = Array.from(
    new Set(
      currentImages
        .map((u) => stripDisplayWidthParam(u))
        .filter((u) => typeof u === "string" && u.length > 0)
    )
  );

  if (normalizedList.length === 0) {
    throw new Error("Nu există fotografii disponibile pentru îmbunătățire.");
  }

  const normalizedCover = lead.coverImage
    ? stripDisplayWidthParam(getCleanDisplayImageUrl(lead.coverImage) || lead.coverImage)
    : normalizedList[0];

  const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
  const response = await fetch("/api/properties/enhance-images", {
    method: "POST",
    headers,
    body: JSON.stringify({
      propertyId: lead.id,
      images: normalizedList,
      coverImage: normalizedCover,
    }),
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    const msg =
      errPayload?.error?.message ||
      (typeof errPayload?.error === "string" ? errPayload.error : "") ||
      `Îmbunătățirea fotografiilor a eșuat (HTTP ${response.status}).`;
    throw new Error(msg);
  }

  const payload = await response.json();
  const data = payload?.data || payload;
  const enhancedImages: string[] =
    Array.isArray(data?.images) && data.images.length > 0 ? data.images : normalizedList;
  const enhancedCover: string =
    typeof data?.coverImage === "string" && data.coverImage.trim()
      ? data.coverImage.trim()
      : enhancedImages[0] || "";
  const urlMap: Record<string, string> =
    data?.urlMap && typeof data.urlMap === "object" ? data.urlMap : {};

  const mapUrl = (raw: string): string => {
    if (!raw || typeof raw !== "string") return raw;
    const cleaned = stripDisplayWidthParam(getCleanDisplayImageUrl(raw) || raw);
    return urlMap[raw] || urlMap[cleaned] || cleaned;
  };

  // Remap all categories in extractedData.crmData.imagini so every gallery view reflects enhanced URLs
  const existingCrmImagini = lead.extractedData?.crmData?.imagini;
  let updatedCrmImagini: any = undefined;
  if (existingCrmImagini && typeof existingCrmImagini === "object") {
    updatedCrmImagini = { ...existingCrmImagini };
    const seenInCategories = new Set<string>();
    for (const cat of CRM_IMAGE_CATEGORIES) {
      if (Array.isArray(existingCrmImagini[cat])) {
        updatedCrmImagini[cat] = existingCrmImagini[cat].map((item: any) => {
          if (typeof item === "string") {
            const mapped = mapUrl(item);
            if (mapped) seenInCategories.add(mapped);
            return mapped;
          }
          if (item && typeof item === "object" && typeof item.original === "string") {
            const mapped = mapUrl(item.original);
            if (mapped) seenInCategories.add(mapped);
            return { ...item, original: mapped };
          }
          return item;
        });
      } else {
        updatedCrmImagini[cat] = [];
      }
    }

    for (const img of enhancedImages) {
      if (!seenInCategories.has(img)) {
        updatedCrmImagini.alteSpatii = [...(updatedCrmImagini.alteSpatii || []), { original: img }];
        seenInCategories.add(img);
      }
    }
  }

  const firestoreUpdates: Record<string, any> = {
    coverImage: enhancedCover,
    images: enhancedImages,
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
    coverImage: enhancedCover,
    images: enhancedImages,
    ...(nextExtractedData ? { extractedData: nextExtractedData as any } : {}),
  };

  onUpdateLead?.(partialLeadUpdate);

  // Refresh public share snapshot so shared links immediately display the enhanced photos
  try {
    await publishPublicShareSnapshot(
      {
        ...lead,
        ...partialLeadUpdate,
      },
      { tenantId, force: true }
    );
  } catch {
    // Non-blocking: Firestore property record is already updated
  }

  return {
    enhanceVersion: String(data?.enhanceVersion || Date.now()),
    model: typeof data?.model === "string" ? data.model : undefined,
    setTargetMood: typeof data?.setTargetMood === "string" ? data.setTargetMood : undefined,
    referenceCount: typeof data?.referenceCount === "number" ? data.referenceCount : undefined,
    analysisDurationMs: typeof data?.analysisDurationMs === "number" ? data.analysisDurationMs : undefined,
    totalCount: Number(data?.totalCount ?? enhancedImages.length),
    processedCount: Number(data?.processedCount ?? enhancedImages.length),
    enhancedCount: Number(data?.enhancedCount ?? 0),
    failedCount: Number(data?.failedCount ?? 0),
    avgDurationMs: Number(data?.avgDurationMs ?? 0),
    images: enhancedImages,
    coverImage: enhancedCover,
  };
}
