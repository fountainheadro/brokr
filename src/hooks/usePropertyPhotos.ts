import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Lead, leadsService } from "../services/leadsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { getCleanDisplayImageUrl, getThumbnailImageUrl } from "../utils/imageUtils";
import { getImageIdentityKey, normalizeStoredImageUrl } from "../utils/publicContentUtils";
import { regeneratePropertyImages } from "../utils/regeneratePropertyImages";
import { enhancePropertyImages } from "../utils/enhancePropertyImages";
import {
  checkCoverPhotoBatchStatus,
  enhanceCoverPhotoRealtime,
  isSameCoverPhotoUrl,
  revertCoverPhotoToOriginal,
  submitCoverPhotoBatch,
  type CoverAiPendingBatchJob,
} from "../utils/enhanceCoverPhotoAi";
import { prefetchProtectedPublicImage } from "../components/ProtectedPublicImage";

export interface UsePropertyPhotosParams {
  lead: Lead;
  allImages: string[];
  isPublicShared: boolean;
  tenantId?: string;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onPhotosSaved?: () => void;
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
  const [isRegeneratingImages, setIsRegeneratingImages] = useState<boolean>(false);
  const [isEnhancingImages, setIsEnhancingImages] = useState<boolean>(false);
  const [isEnhancingCoverAi, setIsEnhancingCoverAi] = useState<boolean>(false);
  const [isSubmittingCoverBatch, setIsSubmittingCoverBatch] = useState<boolean>(false);
  const [isCheckingCoverBatch, setIsCheckingCoverBatch] = useState<boolean>(false);
  const [isRevertingCoverAi, setIsRevertingCoverAi] = useState<boolean>(false);
  const [showCoverBeforeAfter, setShowCoverBeforeAfter] = useState<boolean>(false);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);

  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number>(0);

  const [isDraggingOverCard, setIsDraggingOverCard] = useState<boolean>(false);
  const [draggedSlotIndex, setDraggedSlotIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingPhotos) {
      setImagesList(allImages);
      setIsPhotosDirty(false);
    }
  }, [allImages, isEditingPhotos]);

  useEffect(() => {
    setShowCoverBeforeAfter(false);
    setCarouselIndex(0);
  }, [lead?.id]);

  useEffect(() => {
    if (carouselIndex !== 0 && showCoverBeforeAfter) {
      setShowCoverBeforeAfter(false);
    }
  }, [carouselIndex, showCoverBeforeAfter]);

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

  const handleSavePhotos = useCallback(async () => {
    if (!lead?.id || isSavingPhotos) return;
    setIsSavingPhotos(true);
    try {
      const finalStoredPhotos: string[] = [];
      const seenStoredIds = new Set<string>();

      for (let i = 0; i < imagesList.length; i++) {
        const photo = imagesList[i];
        if (!photo || typeof photo !== "string") continue;

        if (photo.startsWith("data:")) {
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
            throw new Error(errJson?.error || "Eroare la încărcarea fotografiei pe server.");
          }
          const uploadData = await res.json();
          const uploadedUrl = typeof uploadData?.url === "string" ? uploadData.url.trim() : "";
          if (uploadedUrl) {
            const idKey = getImageIdentityKey(uploadedUrl) || uploadedUrl;
            if (!seenStoredIds.has(idKey)) {
              seenStoredIds.add(idKey);
              finalStoredPhotos.push(uploadedUrl);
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
          const idKey = getImageIdentityKey(normUrl) || normUrl;
          if (!normUrl || !retainedIdSet.has(idKey) || localSeen.has(idKey)) continue;
          localSeen.add(idKey);
          out.push(
            typeof item === "string" ? { original: normUrl } : { ...item, original: normUrl }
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
        ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
        ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
      };

      const storageMediaUrls = finalStoredPhotos.filter((u) => u.includes("/api/storage/media/"));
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

      await publishPublicShareSnapshot({ ...lead, ...localPatch }, { tenantId, force: true });
      onUpdateLead?.(localPatch);

      setImagesList(finalStoredPhotos.map((u) => getCleanDisplayImageUrl(u) || u));
      setIsEditingPhotos(false);
      setIsPhotosDirty(false);
      onPhotosSaved?.();
      toast.success("Fotografiile au fost salvate cu succes!");
    } catch (err: any) {
      console.error("Failed to save photos:", err);
      toast.error(err?.message || "Eroare la salvarea fotografiilor.");
    } finally {
      setIsSavingPhotos(false);
    }
  }, [imagesList, isSavingPhotos, lead, onPhotosSaved, onUpdateLead, tenantId]);

  const handleCancelPhotos = useCallback(() => {
    setImagesList(allImages);
    setIsEditingPhotos(false);
    setIsPhotosDirty(false);
  }, [allImages]);

  const handleRegenerateImages = useCallback(async () => {
    if (!lead?.id || isRegeneratingImages || isEnhancingImages) return;
    if (imagesList.length === 0) {
      toast.error("Nu există fotografii disponibile pentru regenerare.");
      return;
    }
    setIsRegeneratingImages(true);
    const loadingToastId = toast.loading(
      `Se regenerează ${imagesList.length} ${imagesList.length === 1 ? "fotografie" : "fotografii"} (ascundere watermark)...`
    );
    try {
      const result = await regeneratePropertyImages({
        lead,
        currentImages: imagesList,
        tenantId,
        onUpdateLead,
      });
      setImagesList(result.images);
      toast.dismiss(loadingToastId);
      if (result.inpaintedCount > 0) {
        toast.success(
          `Au fost procesate ${result.processedCount}/${result.totalCount} fotografii și curățate ${result.inpaintedCount} watermark-uri.`,
          { duration: 5000 }
        );
      } else {
        toast.success(
          `Toate cele ${result.processedCount}/${result.totalCount} fotografii au fost regenerate și reîmprospătate.`,
          { duration: 4000 }
        );
      }
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to regenerate images:", err);
      toast.error(err?.message || "Eroare la regenerarea imaginilor.");
    } finally {
      setIsRegeneratingImages(false);
    }
  }, [imagesList, isEnhancingImages, isRegeneratingImages, lead, onUpdateLead, tenantId]);

  const handleEnhanceImages = useCallback(async () => {
    if (!lead?.id || isEnhancingImages || isRegeneratingImages) return;
    if (imagesList.length === 0) {
      toast.error("Nu există fotografii disponibile pentru îmbunătățire.");
      return;
    }
    setIsEnhancingImages(true);
    const loadingToastId = toast.loading(
      `Se analizează și uniformizează setul de ${imagesList.length} ${imagesList.length === 1 ? "fotografie" : "fotografii"} (balans alb, expunere, umbre, claritate)...`
    );
    try {
      const result = await enhancePropertyImages({
        lead,
        currentImages: imagesList,
        tenantId,
        onUpdateLead,
      });
      setImagesList(result.images);
      toast.dismiss(loadingToastId);
      if (result.enhancedCount > 0) {
        toast.success(
          `Au fost uniformizate și îmbunătățite ${result.enhancedCount}/${result.totalCount} fotografii pe baza analizei setului complet.`,
          { duration: 5000 }
        );
      } else {
        toast.success(
          `Toate cele ${result.processedCount}/${result.totalCount} fotografii au fost procesate și reîmprospătate.`,
          { duration: 4000 }
        );
      }
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to enhance images:", err);
      toast.error(err?.message || "Eroare la îmbunătățirea fotografiilor.");
    } finally {
      setIsEnhancingImages(false);
    }
  }, [imagesList, isEnhancingImages, isRegeneratingImages, lead, onUpdateLead, tenantId]);

  // Derived cover-only Before / After comparison state
  const currentCoverUrl = imagesList[0] || "";
  const coverAiMeta = lead?.aiCoverEnhancement || null;
  const hasActiveCoverComparison = Boolean(
    !isPublicShared &&
      currentCoverUrl &&
      coverAiMeta?.originalUrl &&
      coverAiMeta?.enhancedUrl &&
      isSameCoverPhotoUrl(coverAiMeta.enhancedUrl, currentCoverUrl) &&
      !isSameCoverPhotoUrl(coverAiMeta.originalUrl, coverAiMeta.enhancedUrl)
  );
  const coverBeforeUrl = hasActiveCoverComparison
    ? getCleanDisplayImageUrl(coverAiMeta!.originalUrl) || coverAiMeta!.originalUrl
    : null;
  const coverAfterUrl = hasActiveCoverComparison
    ? getCleanDisplayImageUrl(coverAiMeta!.enhancedUrl) || coverAiMeta!.enhancedUrl
    : null;
  const coverEnhancementModeLabel =
    coverAiMeta?.mode === "batch" ? "AI Batch -50% · 1024px" : "AI Pro · 1024px";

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
      isEnhancingImages ||
      isRegeneratingImages ||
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
    isCheckingCoverBatch,
    isEnhancingCoverAi,
    isEnhancingImages,
    isPublicShared,
    isRegeneratingImages,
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
      isEnhancingImages ||
      isRegeneratingImages ||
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
    isCheckingCoverBatch,
    isEnhancingCoverAi,
    isEnhancingImages,
    isPublicShared,
    isRegeneratingImages,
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
    if (!lead?.id || isPublicShared || isRevertingCoverAi || !hasActiveCoverComparison) return;
    setIsRevertingCoverAi(true);
    try {
      const restored = await revertCoverPhotoToOriginal({
        lead,
        currentImages: imagesList,
        tenantId,
        onUpdateLead,
      });
      setImagesList(restored);
      setShowCoverBeforeAfter(false);
      toast.success("Fotografia originală de copertă a fost restaurată.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la restaurarea fotografiei originale de copertă.");
    } finally {
      setIsRevertingCoverAi(false);
    }
  }, [hasActiveCoverComparison, imagesList, isPublicShared, isRevertingCoverAi, lead, onUpdateLead, tenantId]);

  const handleToggleCoverBeforeAfter = useCallback(() => {
    if (!hasActiveCoverComparison) return;
    setCarouselIndex(0);
    setShowCoverBeforeAfter((prev) => !prev);
  }, [hasActiveCoverComparison]);

  const handleAddPhotoFiles = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (fileArray.length === 0) {
      toast.error("Vă rugăm să selectați fișiere imagine valide (JPG, PNG, WEBP).");
      return;
    }
    const newImgs: string[] = [];
    let readCount = 0;
    fileArray.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result && typeof e.target.result === "string") {
          newImgs.push(e.target.result);
        }
        readCount++;
        if (readCount === fileArray.length) {
          setImagesList((prev) => [...prev, ...newImgs]);
          setIsPhotosDirty(true);
          setIsEditingPhotos(true);
          toast.success(
            `${newImgs.length} ${newImgs.length === 1 ? "fotografie adăugată" : "fotografii adăugate"}!`
          );
        }
      };
      reader.readAsDataURL(file);
    });
  }, []);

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

  return {
    imagesList,
    galleryImages,
    isEditingPhotos,
    setIsEditingPhotos,
    isPhotosDirty,
    isSavingPhotos,
    isRegeneratingImages,
    isEnhancingImages,
    isEnhancingCoverAi,
    isSubmittingCoverBatch,
    isCheckingCoverBatch,
    isRevertingCoverAi,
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
    handleCancelPhotos,
    handleRegenerateImages,
    handleEnhanceImages,
    handleEnhanceCoverAi,
    handleSubmitCoverBatchAi,
    handleCheckCoverBatchAi,
    handleRevertCoverAi,
    handleToggleCoverBeforeAfter,
    handleAddPhotoFiles,
    handleDeletePhotoAt,
    handleReorderPhoto,
  };
}
