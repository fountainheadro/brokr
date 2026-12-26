import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Lead, leadsService } from "../services/leadsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { getCleanDisplayImageUrl, getThumbnailImageUrl } from "../utils/imageUtils";
import { getImageIdentityKey, normalizeStoredImageUrl } from "../utils/publicContentUtils";
import {
  acceptEnhancedCoverPhoto,
  checkCoverPhotoBatchStatus,
  enhanceCoverPhotoRealtime,
  findAiPhotoComparisonEntry,
  isSameCoverPhotoUrl,
  revertCoverPhotoToOriginal,
  submitCoverPhotoBatch,
  type CoverAiPendingBatchJob,
} from "../utils/enhanceCoverPhotoAi";
import { prefetchProtectedPublicImage } from "../components/ProtectedPublicImage";
import {
  loadImageElementFromUrl,
  rotateImageElementToDataUrl,
} from "../utils/rotateImageDataUrl";

export interface UsePropertyPhotosParams {
  lead: Lead;
  allImages: string[];
  isPublicShared: boolean;
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onPhotosSaved?: () => void;
}

const IMAGE_FILE_EXT_REGEX = /\.(?:jpe?g|png|webp|gif|bmp|avif|jfif)$/i;
const CLIENT_COMPRESS_THRESHOLD_BYTES = 3.5 * 1024 * 1024;
const CLIENT_MAX_DIMENSION_PX = 2048;

function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith("image/") && !file.type.includes("svg")) {
    return true;
  }
  return IMAGE_FILE_EXT_REGEX.test(file.name || "");
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string" && reader.result.startsWith("data:")) {
        resolve(reader.result);
      } else {
        reject(new Error(`Nu s-a putut citi fișierul „${file.name}”.`));
      }
    };
    reader.onerror = () => reject(new Error(`Eroare la citirea fișierului „${file.name}”.`));
    reader.onabort = () => reject(new Error(`Citirea fișierului „${file.name}” a fost întreruptă.`));
    reader.readAsDataURL(file);
  });
}

/** Downscales oversized camera images client-side so uploads stay well below server limits. */
async function prepareManualPhotoDataUrl(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.size <= CLIENT_COMPRESS_THRESHOLD_BYTES || file.type === "image/gif") {
    return rawDataUrl;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return rawDataUrl;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawDataUrl;
    });
    const maxSide = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const scale = maxSide > CLIENT_MAX_DIMENSION_PX ? CLIENT_MAX_DIMENSION_PX / maxSide : 1;
    const targetW = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return rawDataUrl;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressed = canvas.toDataURL("image/jpeg", 0.88);
    return compressed.length < rawDataUrl.length ? compressed : rawDataUrl;
  } catch {
    return rawDataUrl;
  }
}

function extractApiErrorMessage(errJson: any, fallback: string): string {
  if (!errJson || typeof errJson !== "object") return fallback;
  if (typeof errJson.error === "string" && errJson.error.trim()) return errJson.error.trim();
  if (typeof errJson.error?.message === "string" && errJson.error.message.trim()) {
    return errJson.error.message.trim();
  }
  if (typeof errJson.message === "string" && errJson.message.trim()) return errJson.message.trim();
  return fallback;
}

export function usePropertyPhotos({
  lead,
  allImages,
  isPublicShared,
  tenantId,
  onUpdateLead,
  onPhotosSaved,
}: UsePropertyPhotosParams) {
  const [imagesList, setImagesList] = useState<string[]>(allImages);
  const [isEditingPhotos, setIsEditingPhotos] = useState<boolean>(false);
  const [isPhotosDirty, setIsPhotosDirty] = useState<boolean>(false);
  const [isSavingPhotos, setIsSavingPhotos] = useState<boolean>(false);
  const [isRemovingWatermarks, setIsRemovingWatermarks] = useState<boolean>(false);
  const [isRotatingPhoto, setIsRotatingPhoto] = useState<boolean>(false);
  const [photoSaveNotice, setPhotoSaveNotice] = useState<string | null>(null);
  const [isEnhancingCoverAi, setIsEnhancingCoverAi] = useState<boolean>(false);
  const [isSubmittingCoverBatch, setIsSubmittingCoverBatch] = useState<boolean>(false);
  const [isCheckingCoverBatch, setIsCheckingCoverBatch] = useState<boolean>(false);
  const [isRevertingCoverAi, setIsRevertingCoverAi] = useState<boolean>(false);
  const [isAcceptingCoverAi, setIsAcceptingCoverAi] = useState<boolean>(false);
  const [showCoverBeforeAfter, setShowCoverBeforeAfter] = useState<boolean>(false);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);

  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number>(0);

  const [isDraggingOverCard, setIsDraggingOverCard] = useState<boolean>(false);
  const [draggedSlotIndex, setDraggedSlotIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement>(null);
  const imagesListRef = useRef<string[]>(imagesList);
  imagesListRef.current = imagesList;
  const isEditingPhotosRef = useRef<boolean>(isEditingPhotos);
  isEditingPhotosRef.current = isEditingPhotos;
  const isSavingPhotosRef = useRef<boolean>(isSavingPhotos);
  isSavingPhotosRef.current = isSavingPhotos;
  const isRemovingWatermarksRef = useRef<boolean>(isRemovingWatermarks);
  isRemovingWatermarksRef.current = isRemovingWatermarks;
  const isRotatingPhotoRef = useRef<boolean>(isRotatingPhoto);
  isRotatingPhotoRef.current = isRotatingPhoto;
  const rotatedOriginRef = useRef<Map<string, { sourceUrl: string; angle: number }>>(new Map());
  const rotatedImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const prevAllImagesSigRef = useRef<string>(allImages.join("\n"));
  const saveNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveNoticeTimerRef.current !== null) {
        window.clearTimeout(saveNoticeTimerRef.current);
        saveNoticeTimerRef.current = null;
      }
    };
  }, []);

  const flashPhotoSaveNotice = useCallback((message: string) => {
    if (saveNoticeTimerRef.current !== null) {
      window.clearTimeout(saveNoticeTimerRef.current);
    }
    setPhotoSaveNotice(message);
    saveNoticeTimerRef.current = window.setTimeout(() => {
      setPhotoSaveNotice(null);
      saveNoticeTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(() => {
    const nextSig = allImages.join("\n");
    if (nextSig !== prevAllImagesSigRef.current) {
      prevAllImagesSigRef.current = nextSig;
      if (!isEditingPhotosRef.current && !isSavingPhotosRef.current) {
        setImagesList(allImages);
        setIsPhotosDirty(false);
      }
    }
  }, [allImages]);

  useEffect(() => {
    setShowCoverBeforeAfter(false);
    setCarouselIndex(0);
    setIsEditingPhotos(false);
    setIsPhotosDirty(false);
    setPhotoSaveNotice(null);
    rotatedOriginRef.current.clear();
    rotatedImageCacheRef.current.clear();
    setImagesList(allImages);
    prevAllImagesSigRef.current = allImages.join("\n");
  }, [lead?.id]);

  useEffect(() => {
    setShowCoverBeforeAfter(false);
  }, [carouselIndex]);

  const galleryImages = isPublicShared ? allImages : imagesList;

  const openLightboxAt = useCallback(
    (index: number) => {
      if (galleryImages.length === 0) return;
      const clamped = Math.max(0, Math.min(index, galleryImages.length - 1));
      setSelectedPhotoIndex(clamped);
      setIsGalleryOpen(true);
    },
    [galleryImages.length]
  );

  // Lightbox keyboard navigation
  useEffect(() => {
    if (!isGalleryOpen || galleryImages.length === 0) return;
    const handleLightboxKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsGalleryOpen(false);
      } else if (e.key === "ArrowRight" && galleryImages.length > 1) {
        setSelectedPhotoIndex((prev) => (prev >= galleryImages.length - 1 ? 0 : prev + 1));
      } else if (e.key === "ArrowLeft" && galleryImages.length > 1) {
        setSelectedPhotoIndex((prev) => (prev <= 0 ? galleryImages.length - 1 : prev - 1));
      }
    };
    window.addEventListener("keydown", handleLightboxKeyDown);
    return () => window.removeEventListener("keydown", handleLightboxKeyDown);
  }, [isGalleryOpen, galleryImages.length]);

  useEffect(() => {
    if (selectedPhotoIndex >= galleryImages.length && galleryImages.length > 0) {
      setSelectedPhotoIndex(0);
    }
  }, [galleryImages.length, selectedPhotoIndex]);

  // Silently prefetch adjacent lightbox photos (+1, +2, -1) on public share pages
  useEffect(() => {
    if (!isGalleryOpen || !isPublicShared || galleryImages.length <= 1) return;
    const len = galleryImages.length;
    const indices = Array.from(
      new Set([
        (selectedPhotoIndex + 1) % len,
        (selectedPhotoIndex - 1 + len) % len,
        (selectedPhotoIndex + 2) % len,
      ])
    ).filter((idx) => idx !== selectedPhotoIndex);
    for (const idx of indices) {
      const url = galleryImages[idx] ? getThumbnailImageUrl(galleryImages[idx], 1280) : "";
      if (url) prefetchProtectedPublicImage(url, "normal");
    }
  }, [isGalleryOpen, isPublicShared, selectedPhotoIndex, galleryImages]);

  const persistPhotosList = useCallback(
    async (
      sourceImages: string[],
      options?: {
        successMessage?: string;
        noticeLabel?: string;
        silentLoadingToast?: boolean;
      }
    ): Promise<boolean> => {
      if (!lead?.id || isSavingPhotosRef.current) return false;
      isSavingPhotosRef.current = true;
      setIsSavingPhotos(true);
      const pendingDataCount = sourceImages.filter(
        (photo) => typeof photo === "string" && photo.startsWith("data:")
      ).length;
      const loadingToastId = options?.silentLoadingToast
        ? undefined
        : toast.loading(
            pendingDataCount > 0
              ? `Se încarcă și se salvează ${pendingDataCount} ${
                  pendingDataCount === 1 ? "fotografie" : "fotografii"
                }...`
              : "Se salvează modificările galeriei..."
          );

      try {
        const finalStoredPhotos: string[] = [];
        const seenStoredIds = new Set<string>();
        const replacedOriginIdToNewUrl = new Map<string, string>();

        for (let i = 0; i < sourceImages.length; i++) {
          const photo = sourceImages[i];
          if (!photo || typeof photo !== "string") continue;

          if (photo.startsWith("data:")) {
            const originMeta = rotatedOriginRef.current.get(photo);
            const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
            const res = await fetch("/api/upload-photo", {
              method: "POST",
              headers: authHeaders,
              body: JSON.stringify({
                dataUrl: photo,
                propertyId: lead.propertyId || lead.id,
                fileName: `prop_${lead.propertyId || lead.id}_${Date.now()}_${i}.jpg`,
              }),
            });
            if (!res.ok) {
              const errJson = await res.json().catch(() => ({}));
              throw new Error(
                extractApiErrorMessage(errJson, "Eroare la încărcarea fotografiei pe server.")
              );
            }
            const uploadData = await res.json().catch(() => null);
            const uploadedUrl =
              typeof uploadData?.url === "string" ? uploadData.url.trim() : "";
            if (!uploadedUrl) {
              throw new Error("Serverul nu a returnat adresa fotografiei încărcate.");
            }
            const idKey = getImageIdentityKey(uploadedUrl) || uploadedUrl;
            if (!seenStoredIds.has(idKey)) {
              seenStoredIds.add(idKey);
              finalStoredPhotos.push(uploadedUrl);
            }
            if (originMeta?.sourceUrl && !originMeta.sourceUrl.startsWith("data:")) {
              const normOrigin = normalizeStoredImageUrl(originMeta.sourceUrl);
              const originIdKey = getImageIdentityKey(normOrigin) || normOrigin;
              if (originIdKey) {
                replacedOriginIdToNewUrl.set(originIdKey, uploadedUrl);
              }
            }
          } else {
            const canonicalUrl = normalizeStoredImageUrl(photo);
            if (!canonicalUrl || canonicalUrl.startsWith("blob:")) continue;
            const idKey = getImageIdentityKey(canonicalUrl) || canonicalUrl;
            if (!seenStoredIds.has(idKey)) {
              seenStoredIds.add(idKey);
              finalStoredPhotos.push(canonicalUrl);
            }
          }
        }

        const newCover = finalStoredPhotos[0] || "";
        const retainedIdSet = new Set(
          finalStoredPhotos.map((u) => getImageIdentityKey(u) || u)
        );

        const existingCrmImagini = lead?.extractedData?.crmData?.imagini || {
          living: [],
          camera: [],
          bucatarie: [],
          baie: [],
          alteSpatii: [],
        };

        const filterAndNormalizeCategory = (arr: unknown) => {
          if (!Array.isArray(arr)) return [];
          const out: any[] = [];
          const localSeen = new Set<string>();
          for (const item of arr) {
            const rawUrl = typeof item === "string" ? item : item?.original;
            const normUrl = normalizeStoredImageUrl(rawUrl);
            const origIdKey = getImageIdentityKey(normUrl) || normUrl;
            const substitutedUrl =
              (origIdKey && replacedOriginIdToNewUrl.get(origIdKey)) || normUrl;
            const finalIdKey = getImageIdentityKey(substitutedUrl) || substitutedUrl;
            if (!substitutedUrl || !retainedIdSet.has(finalIdKey) || localSeen.has(finalIdKey)) {
              continue;
            }
            localSeen.add(finalIdKey);
            out.push(
              typeof item === "string"
                ? { original: substitutedUrl }
                : { ...item, original: substitutedUrl }
            );
          }
          return out;
        };

        const updatedCrmImagini: any = {
          living: filterAndNormalizeCategory(existingCrmImagini.living),
          camera: filterAndNormalizeCategory(existingCrmImagini.camera),
          bucatarie: filterAndNormalizeCategory(existingCrmImagini.bucatarie),
          baie: filterAndNormalizeCategory(existingCrmImagini.baie),
          alteSpatii: filterAndNormalizeCategory(existingCrmImagini.alteSpatii),
        };

        const allFoundIds = new Set<string>();
        (["living", "camera", "bucatarie", "baie", "alteSpatii"] as const).forEach((cat) => {
          updatedCrmImagini[cat]?.forEach((item: any) => {
            const u = typeof item === "string" ? item : item?.original;
            const idKey = getImageIdentityKey(u) || u;
            if (idKey) allFoundIds.add(idKey);
          });
        });

        finalStoredPhotos.forEach((img) => {
          const idKey = getImageIdentityKey(img) || img;
          if (!allFoundIds.has(idKey)) {
            updatedCrmImagini.alteSpatii.push({ original: img });
            allFoundIds.add(idKey);
          }
        });

        const nextExtractedData = lead.extractedData?.crmData
          ? ({
              ...lead.extractedData,
              crmData: {
                ...(lead.extractedData.crmData as any),
                imagini: updatedCrmImagini,
              },
            } as any)
          : lead.extractedData;

        const payload: Partial<Lead> = {
          coverImage: newCover,
          images: finalStoredPhotos,
          ...(nextExtractedData ? { extractedData: nextExtractedData } : {}),
        };

        const persisted = await leadsService.updateLeadData(lead.id, payload);
        const localPatch: Partial<Lead> = {
          ...payload,
          ...(Array.isArray(persisted?.images) ? { images: persisted.images } : {}),
          ...(persisted?.coverImage !== undefined ? { coverImage: persisted.coverImage } : {}),
          ...(persisted?.extractedData ? { extractedData: persisted.extractedData } : {}),
          ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
          ...(persisted?.isDetached !== undefined ? { isDetached: persisted.isDetached } : {}),
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
          ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
        };

        const cleanDisplayImages = finalStoredPhotos.map((u) => getCleanDisplayImageUrl(u) || u);
        prevAllImagesSigRef.current = cleanDisplayImages.join("\n");
        rotatedOriginRef.current.clear();
        rotatedImageCacheRef.current.clear();
        setImagesList(cleanDisplayImages);
        setIsEditingPhotos(false);
        setIsPhotosDirty(false);
        onUpdateLead?.(localPatch);
        onPhotosSaved?.();

        const storageMediaUrls = finalStoredPhotos.filter((u) =>
          u.includes("/api/storage/media/")
        );
        if (storageMediaUrls.length > 0) {
          try {
            const syncHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
            await fetch("/api/storage/sync-public-media", {
              method: "POST",
              headers: syncHeaders,
              body: JSON.stringify({ urls: storageMediaUrls }),
            });
          } catch {
            // Non-fatal; fresh uploads already sync inside /api/upload-photo
          }
        }

        try {
          await publishPublicShareSnapshot(
            { ...lead, ...localPatch },
            { tenantId, force: true }
          );
        } catch (shareErr) {
          console.warn("[usePropertyPhotos] Non-fatal public share sync error:", shareErr);
        }

        const confirmationMsg =
          options?.successMessage || "Fotografiile au fost salvate cu succes pe proprietate!";
        if (loadingToastId) toast.dismiss(loadingToastId);
        toast.success(confirmationMsg);
        flashPhotoSaveNotice(options?.noticeLabel || "Fotografii salvate");
        return true;
      } catch (err: any) {
        if (loadingToastId) toast.dismiss(loadingToastId);
        console.error("Failed to save photos:", err);
        toast.error(err?.message || "Eroare la salvarea fotografiilor.");
        return false;
      } finally {
        isSavingPhotosRef.current = false;
        setIsSavingPhotos(false);
      }
    },
    [flashPhotoSaveNotice, lead, onPhotosSaved, onUpdateLead, tenantId]
  );

  const handleSavePhotos = useCallback(async () => {
    await persistPhotosList(imagesListRef.current);
  }, [persistPhotosList]);

  const handleRemoveWatermarks = useCallback(async () => {
    if (
      !lead?.id ||
      isPublicShared ||
      isSavingPhotosRef.current ||
      isRemovingWatermarksRef.current
    ) {
      return;
    }
    const currentImages = imagesListRef.current.filter(
      (img) => typeof img === "string" && img.trim().length > 0
    );
    if (currentImages.length === 0) {
      toast.error("Nu există fotografii în galerie pentru eliminarea watermark-urilor.");
      return;
    }

    isRemovingWatermarksRef.current = true;
    setIsRemovingWatermarks(true);
    const loadingToastId = toast.loading(
      `Se aplică eliminarea watermark-urilor pe ${currentImages.length} ${
        currentImages.length === 1 ? "fotografie" : "fotografii"
      }...`
    );

    try {
      const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/properties/remove-watermarks", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          propertyId: lead.propertyId || lead.id,
          images: currentImages,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          extractApiErrorMessage(errJson, "Eroare la eliminarea watermark-urilor.")
        );
      }
      const data = await res.json().catch(() => null);
      const nextImages: string[] = Array.isArray(data?.images) ? data.images : [];
      if (nextImages.length === 0) {
        throw new Error("Serverul nu a returnat fotografiile procesate.");
      }

      const cleanedCount = Number(data?.cleanedCount || 0);
      const storedCount = Number(data?.storedCount || 0);
      const processedCount = Number(data?.processedCount || nextImages.length);
      const urlsChanged =
        nextImages.length !== currentImages.length ||
        nextImages.some((u, idx) => u !== currentImages[idx]);

      toast.dismiss(loadingToastId);

      if (urlsChanged || storedCount > 0 || isPhotosDirty) {
        const successMsg =
          cleanedCount > 0
            ? `Watermark eliminat pe ${cleanedCount} din ${processedCount} ${
                processedCount === 1 ? "fotografie" : "fotografii"
              } și salvat pe proprietate!`
            : "Fotografiile au fost procesate și salvate pe proprietate (fără watermark-uri detectate).";
        const noticeLabel =
          cleanedCount > 0
            ? `Watermark eliminat (${cleanedCount}/${processedCount})`
            : "Fotografii salvate";
        await persistPhotosList(nextImages, {
          successMessage: successMsg,
          noticeLabel,
          silentLoadingToast: true,
        });
      } else {
        toast.success(
          "Analiză completă: nu au fost detectate watermark-uri noi pe fotografiile din galerie."
        );
        flashPhotoSaveNotice("Fără watermark-uri detectate");
      }
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[usePropertyPhotos] Manual watermark removal failed:", err);
      toast.error(err?.message || "Eroare la eliminarea watermark-urilor.");
    } finally {
      isRemovingWatermarksRef.current = false;
      setIsRemovingWatermarks(false);
    }
  }, [flashPhotoSaveNotice, isPhotosDirty, isPublicShared, lead?.id, lead?.propertyId, persistPhotosList]);

  const handleCancelPhotos = useCallback(() => {
    rotatedOriginRef.current.clear();
    rotatedImageCacheRef.current.clear();
    setImagesList(allImages);
    setIsEditingPhotos(false);
    setIsPhotosDirty(false);
    setPhotoSaveNotice(null);
  }, [allImages]);

  // Derived per-photo Before / After comparison state for whichever photo is currently selected
  const safeCarouselIndex =
    imagesList.length > 0 ? Math.min(carouselIndex, imagesList.length - 1) : 0;
  const selectedPhotoUrl = imagesList[safeCarouselIndex] || "";
  const coverAiMeta = lead?.aiCoverEnhancement || null;
  const activePhotoComparison = !isPublicShared
    ? findAiPhotoComparisonEntry(coverAiMeta, selectedPhotoUrl)
    : null;
  const hasActiveCoverComparison = Boolean(
    activePhotoComparison?.originalUrl &&
      activePhotoComparison?.enhancedUrl &&
      !isSameCoverPhotoUrl(activePhotoComparison.originalUrl, activePhotoComparison.enhancedUrl)
  );
  const coverBeforeUrl = hasActiveCoverComparison
    ? getCleanDisplayImageUrl(activePhotoComparison!.originalUrl) ||
      activePhotoComparison!.originalUrl
    : null;
  const coverAfterUrl = hasActiveCoverComparison
    ? getCleanDisplayImageUrl(activePhotoComparison!.enhancedUrl) ||
      activePhotoComparison!.enhancedUrl
    : null;
  const coverEnhancementModeLabel =
    activePhotoComparison?.mode === "batch" ? "AI Batch -50% · 1024px" : "AI Pro · 1024px";

  useEffect(() => {
    if (!hasActiveCoverComparison && showCoverBeforeAfter) {
      setShowCoverBeforeAfter(false);
    }
  }, [hasActiveCoverComparison, showCoverBeforeAfter]);

  const pendingCoverBatchJob: CoverAiPendingBatchJob | null =
    !isPublicShared &&
    coverAiMeta?.pendingBatchJob &&
    (coverAiMeta.pendingBatchJob.status === "pending" ||
      coverAiMeta.pendingBatchJob.status === "running")
      ? coverAiMeta.pendingBatchJob
      : null;

  const handleEnhanceCoverAi = useCallback(async () => {
    if (
      !lead?.id ||
      isPublicShared ||
      isEnhancingCoverAi ||
      isSubmittingCoverBatch ||
      isCheckingCoverBatch ||
      isRevertingCoverAi ||
      isAcceptingCoverAi ||
      isSavingPhotos
    ) {
      return;
    }
    if (!imagesList[0]) {
      toast.error("Nu există o fotografie de copertă disponibilă.");
      return;
    }
    setIsEnhancingCoverAi(true);
    const loadingToastId = toast.loading(
      "Se aplică retușarea profesională AI (1024px) exclusiv pe fotografia de copertă..."
    );
    try {
      const result = await enhanceCoverPhotoRealtime({
        lead,
        currentImages: imagesList,
        tenantId,
        onUpdateLead,
      });
      setImagesList(result.images);
      setCarouselIndex(0);
      setShowCoverBeforeAfter(true);
      toast.dismiss(loadingToastId);
      toast.success(
        "Fotografia de copertă a fost îmbunătățită AI (1024px). Poți compara acum Înainte / După.",
        { duration: 4500 }
      );
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to AI-enhance cover photo:", err);
      toast.error(err?.message || "Eroare la îmbunătățirea AI a fotografiei de copertă.");
    } finally {
      setIsEnhancingCoverAi(false);
    }
  }, [
    imagesList,
    isAcceptingCoverAi,
    isCheckingCoverBatch,
    isEnhancingCoverAi,
    isPublicShared,
    isRevertingCoverAi,
    isSavingPhotos,
    isSubmittingCoverBatch,
    lead,
    onUpdateLead,
    tenantId,
  ]);

  const handleSubmitCoverBatchAi = useCallback(async () => {
    if (
      !lead?.id ||
      isPublicShared ||
      isSubmittingCoverBatch ||
      isEnhancingCoverAi ||
      isCheckingCoverBatch ||
      isRevertingCoverAi ||
      isAcceptingCoverAi ||
      isSavingPhotos
    ) {
      return;
    }
    if (!imagesList[0]) {
      toast.error("Nu există o fotografie de copertă disponibilă.");
      return;
    }
    setIsSubmittingCoverBatch(true);
    const loadingToastId = toast.loading(
      "Se trimite fotografia de copertă în coada Gemini Batch (-50% cost)..."
    );
    try {
      await submitCoverPhotoBatch({
        lead,
        currentImages: imagesList,
        onUpdateLead,
      });
      toast.dismiss(loadingToastId);
      toast.success(
        "Job Batch (-50%) trimis pentru copertă! Rezultatul se va aplica automat imediat ce procesarea Gemini se finalizează.",
        { duration: 5500 }
      );
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to submit Batch cover enhance:", err);
      toast.error(err?.message || "Eroare la trimiterea job-ului Batch pentru copertă.");
    } finally {
      setIsSubmittingCoverBatch(false);
    }
  }, [
    imagesList,
    isAcceptingCoverAi,
    isCheckingCoverBatch,
    isEnhancingCoverAi,
    isPublicShared,
    isRevertingCoverAi,
    isSavingPhotos,
    isSubmittingCoverBatch,
    lead,
    onUpdateLead,
  ]);

  const handleCheckCoverBatchAi = useCallback(
    async (silent = false) => {
      if (!lead?.id || isPublicShared || !pendingCoverBatchJob?.jobId || isCheckingCoverBatch) {
        return;
      }
      setIsCheckingCoverBatch(true);
      try {
        const result = await checkCoverPhotoBatchStatus({
          lead,
          currentImages: imagesList,
          jobId: pendingCoverBatchJob.jobId,
          tenantId,
          onUpdateLead,
        });
        if (result.status === "succeeded" && result.images) {
          setImagesList(result.images);
          setCarouselIndex(0);
          setShowCoverBeforeAfter(true);
          toast.success(
            "Job-ul Batch (-50%) s-a finalizat! Coperta nouă a fost aplicată — poți vedea comparația Înainte / După.",
            { duration: 5000 }
          );
        } else if (result.status === "failed") {
          toast.error(result.errorMessage || "Job-ul Batch Gemini a eșuat.");
        } else if (!silent) {
          toast(
            result.status === "running"
              ? "Job-ul Batch (-50%) este în curs de procesare la Gemini. Verifică din nou peste câteva minute."
              : "Job-ul Batch (-50%) este în coada Gemini. Verifică din nou peste câteva minute.",
            { duration: 3500 }
          );
        }
      } catch (err: any) {
        if (!silent) {
          toast.error(err?.message || "Eroare la verificarea statusului Batch.");
        }
      } finally {
        setIsCheckingCoverBatch(false);
      }
    },
    [
      imagesList,
      isCheckingCoverBatch,
      isPublicShared,
      lead,
      onUpdateLead,
      pendingCoverBatchJob?.jobId,
      tenantId,
    ]
  );

  // Gently check pending Batch job once on view open and every 45s while viewing this property
  const checkBatchRef = useRef(handleCheckCoverBatchAi);
  checkBatchRef.current = handleCheckCoverBatchAi;
  useEffect(() => {
    const activeJobId = pendingCoverBatchJob?.jobId;
    if (isPublicShared || !activeJobId) return;
    const initialTimer = window.setTimeout(() => {
      void checkBatchRef.current(true);
    }, 3000);
    const intervalId = window.setInterval(() => {
      void checkBatchRef.current(true);
    }, 45_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [isPublicShared, pendingCoverBatchJob?.jobId]);

  const handleRevertCoverAi = useCallback(async () => {
    if (
      !lead?.id ||
      isPublicShared ||
      isRevertingCoverAi ||
      isAcceptingCoverAi ||
      !hasActiveCoverComparison
    ) {
      return;
    }
    setIsRevertingCoverAi(true);
    try {
      const restored = await revertCoverPhotoToOriginal({
        lead,
        currentImages: imagesList,
        targetIndex: safeCarouselIndex,
        targetPhotoUrl: selectedPhotoUrl,
        tenantId,
        onUpdateLead,
      });
      setImagesList(restored);
      setShowCoverBeforeAfter(false);
      toast.success("Fotografia originală a fost păstrată.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la păstrarea fotografiei originale.");
    } finally {
      setIsRevertingCoverAi(false);
    }
  }, [
    hasActiveCoverComparison,
    imagesList,
    isAcceptingCoverAi,
    isPublicShared,
    isRevertingCoverAi,
    lead,
    onUpdateLead,
    safeCarouselIndex,
    selectedPhotoUrl,
    tenantId,
  ]);

  const handleKeepEnhancedCoverAi = useCallback(async () => {
    if (
      !lead?.id ||
      isPublicShared ||
      isAcceptingCoverAi ||
      isRevertingCoverAi ||
      !hasActiveCoverComparison
    ) {
      return;
    }
    setIsAcceptingCoverAi(true);
    try {
      const accepted = await acceptEnhancedCoverPhoto({
        lead,
        currentImages: imagesList,
        targetIndex: safeCarouselIndex,
        targetPhotoUrl: selectedPhotoUrl,
        tenantId,
        onUpdateLead,
      });
      setImagesList(accepted);
      setShowCoverBeforeAfter(false);
      toast.success("Fotografia îmbunătățită AI a fost păstrată.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la păstrarea fotografiei îmbunătățite AI.");
    } finally {
      setIsAcceptingCoverAi(false);
    }
  }, [
    hasActiveCoverComparison,
    imagesList,
    isAcceptingCoverAi,
    isPublicShared,
    isRevertingCoverAi,
    lead,
    onUpdateLead,
    safeCarouselIndex,
    selectedPhotoUrl,
    tenantId,
  ]);

  const handleToggleCoverBeforeAfter = useCallback(() => {
    if (!hasActiveCoverComparison) return;
    setShowCoverBeforeAfter((prev) => !prev);
  }, [hasActiveCoverComparison]);

  const handleAddPhotoFiles = useCallback(
    async (files: FileList | File[]) => {
      if (isSavingPhotosRef.current) return;
      const fileArray = Array.from(files).filter(isSupportedImageFile);
      if (fileArray.length === 0) {
        toast.error("Vă rugăm să selectați fișiere imagine valide (JPG, PNG, WEBP).");
        return;
      }

      const settled = await Promise.allSettled(fileArray.map(prepareManualPhotoDataUrl));
      const newImgs: string[] = [];
      let failedCount = 0;
      for (const result of settled) {
        if (result.status === "fulfilled" && result.value) {
          newImgs.push(result.value);
        } else {
          failedCount++;
        }
      }

      if (failedCount > 0 && newImgs.length === 0) {
        toast.error("Nu s-au putut citi fotografiile selectate. Încercați alte fișiere JPG/PNG/WEBP.");
        return;
      }
      if (failedCount > 0) {
        toast.error(
          `${failedCount} ${failedCount === 1 ? "fișier nu a putut fi citit" : "fișiere nu au putut fi citite"}.`
        );
      }
      if (newImgs.length === 0) return;

      const wasAlreadyEditing = isEditingPhotosRef.current;
      const nextImages = [...imagesListRef.current, ...newImgs];
      setImagesList(nextImages);
      setIsPhotosDirty(true);
      setIsEditingPhotos(true);

      if (!wasAlreadyEditing && lead?.id) {
        // Direct add via `+` or drag-and-drop in View mode: immediately upload & save with confirmation
        await persistPhotosList(nextImages, {
          successMessage: `${newImgs.length} ${
            newImgs.length === 1
              ? "fotografie a fost salvată cu succes pe proprietate!"
              : "fotografii au fost salvate cu succes pe proprietate!"
          }`,
        });
      } else {
        toast(
          `${newImgs.length} ${
            newImgs.length === 1 ? "fotografie pregătită" : "fotografii pregătite"
          }. Apasă «Salvează» pentru a salva pe proprietate.`
        );
      }
    },
    [lead?.id, persistPhotosList]
  );

  const handleDeletePhotoAt = useCallback((indexToDelete: number) => {
    setImagesList((prev) => {
      const next = prev.filter((_, i) => i !== indexToDelete);
      setCarouselIndex((curr) => (curr >= next.length ? Math.max(0, next.length - 1) : curr));
      return next;
    });
    if (indexToDelete === 0) {
      setShowCoverBeforeAfter(false);
    }
    setIsPhotosDirty(true);
  }, []);

  const handleReorderPhoto = useCallback((fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setImagesList((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    if (fromIdx === 0 || toIdx === 0) {
      setShowCoverBeforeAfter(false);
    }
    setIsPhotosDirty(true);
    setIsEditingPhotos(true);
    setCarouselIndex(toIdx);
  }, []);

  const handleRotatePhotoAt = useCallback(
    async (indexToRotate: number, direction: "left" | "right") => {
      if (
        !isEditingPhotosRef.current ||
        isSavingPhotosRef.current ||
        isRemovingWatermarksRef.current ||
        isRotatingPhotoRef.current
      ) {
        return;
      }

      const currentList = imagesListRef.current;
      const currentUrl = currentList[indexToRotate];
      if (!currentUrl || typeof currentUrl !== "string") return;

      const existingOrigin = rotatedOriginRef.current.get(currentUrl);
      const sourceUrl = existingOrigin ? existingOrigin.sourceUrl : currentUrl;
      const currentAngle = existingOrigin ? existingOrigin.angle : 0;
      const delta = direction === "right" ? 90 : -90;
      const nextAngle = (((currentAngle + delta) % 360) + 360) % 360;

      if (nextAngle === 0) {
        rotatedOriginRef.current.delete(currentUrl);
        const restoredList = [...currentList];
        restoredList[indexToRotate] = sourceUrl;
        setImagesList((prev) => {
          if (prev[indexToRotate] !== currentUrl) return prev;
          const next = [...prev];
          next[indexToRotate] = sourceUrl;
          return next;
        });
        const stillDirty =
          restoredList.length !== allImages.length ||
          restoredList.some((u, idx) => u !== allImages[idx]);
        setIsPhotosDirty(stillDirty);
        return;
      }

      isRotatingPhotoRef.current = true;
      setIsRotatingPhoto(true);
      try {
        let imgEl = rotatedImageCacheRef.current.get(sourceUrl);
        if (!imgEl) {
          imgEl = await loadImageElementFromUrl(sourceUrl);
          rotatedImageCacheRef.current.set(sourceUrl, imgEl);
        }

        const rotatedDataUrl = rotateImageElementToDataUrl(imgEl, nextAngle as 90 | 180 | 270);
        rotatedOriginRef.current.delete(currentUrl);
        rotatedOriginRef.current.set(rotatedDataUrl, { sourceUrl, angle: nextAngle });

        setImagesList((prev) => {
          if (prev[indexToRotate] !== currentUrl) return prev;
          const next = [...prev];
          next[indexToRotate] = rotatedDataUrl;
          return next;
        });
        if (indexToRotate === 0) {
          setShowCoverBeforeAfter(false);
        }
        setIsPhotosDirty(true);
      } catch (err: any) {
        console.error("[usePropertyPhotos] Failed to rotate photo:", err);
        toast.error(err?.message || "Nu s-a putut roti fotografia selectată.");
      } finally {
        isRotatingPhotoRef.current = false;
        setIsRotatingPhoto(false);
      }
    },
    [allImages]
  );

  return {
    imagesList,
    galleryImages,
    isEditingPhotos,
    setIsEditingPhotos,
    isPhotosDirty,
    isSavingPhotos,
    isRemovingWatermarks,
    isRotatingPhoto,
    photoSaveNotice,
    isEnhancingCoverAi,
    isSubmittingCoverBatch,
    isCheckingCoverBatch,
    isRevertingCoverAi,
    isAcceptingCoverAi,
    showCoverBeforeAfter,
    coverBeforeUrl,
    coverAfterUrl,
    coverEnhancementModeLabel,
    pendingCoverBatchJob,
    carouselIndex,
    setCarouselIndex,
    isGalleryOpen,
    setIsGalleryOpen,
    selectedPhotoIndex,
    setSelectedPhotoIndex,
    openLightboxAt,
    isDraggingOverCard,
    setIsDraggingOverCard,
    draggedSlotIndex,
    setDraggedSlotIndex,
    dropTargetIndex,
    setDropTargetIndex,
    photoFileInputRef,
    handleSavePhotos,
    handleRemoveWatermarks,
    handleCancelPhotos,
    handleEnhanceCoverAi,
    handleSubmitCoverBatchAi,
    handleCheckCoverBatchAi,
    handleRevertCoverAi,
    handleKeepEnhancedCoverAi,
    handleToggleCoverBeforeAfter,
    handleAddPhotoFiles,
    handleDeletePhotoAt,
    handleReorderPhoto,
    handleRotatePhotoAt,
  };
}
