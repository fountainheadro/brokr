import React from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Loader2,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { getThumbnailImageUrl } from "../../../utils/imageUtils";
import { ProtectedPublicImage } from "../../../components/ProtectedPublicImage";
import { SectionEditButton } from "../../molecules/common/mol_detail-section-controls";
import { MolCoverAiControls } from "../../molecules/properties/mol_cover-ai-controls";
import { MolCoverBeforeAfter } from "../../molecules/properties/mol_cover-before-after";
import type { CoverAiPendingBatchJob } from "../../../utils/enhanceCoverPhotoAi";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";

export interface OrgPropertyPhotoGalleryPublicProps {
  mode: "public";
  images: string[];
  displayTitle: string;
  heroTitle: string;
  priceAmount: string;
  isRent: boolean;
  exactId: string;
  onOpenLightbox: (index: number) => void;
  onRefreshPublicProperty?: () => void;
}

export interface OrgPropertyPhotoGalleryInternalProps {
  mode: "internal";
  images: string[];
  displayTitle: string;
  carouselIndex: number;
  setCarouselIndex: React.Dispatch<React.SetStateAction<number>>;
  isEditingPhotos: boolean;
  setIsEditingPhotos: React.Dispatch<React.SetStateAction<boolean>>;
  isPhotosDirty: boolean;
  isSavingPhotos: boolean;
  isRemovingWatermarks: boolean;
  isRotatingPhoto?: boolean;
  photoSaveNotice?: string | null;
  isDraggingOverCard: boolean;
  setIsDraggingOverCard: React.Dispatch<React.SetStateAction<boolean>>;
  draggedSlotIndex: number | null;
  setDraggedSlotIndex: React.Dispatch<React.SetStateAction<number | null>>;
  dropTargetIndex: number | null;
  setDropTargetIndex: React.Dispatch<React.SetStateAction<number | null>>;
  photoFileInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenLightbox: (index: number) => void;
  onSavePhotos: () => void;
  onRemoveWatermarks: () => void;
  onCancelPhotos: () => void;
  onAddPhotoFiles: (files: FileList | File[]) => void | Promise<void>;
  onDeletePhotoAt: (index: number) => void;
  onReorderPhoto: (fromIdx: number, toIdx: number) => void;
  onRotatePhotoAt?: (index: number, direction: "left" | "right") => void;
  isEnhancingCoverAi: boolean;
  isSubmittingCoverBatch: boolean;
  isCheckingCoverBatch: boolean;
  isRevertingCoverAi: boolean;
  isAcceptingCoverAi: boolean;
  showCoverBeforeAfter: boolean;
  coverBeforeUrl: string | null;
  coverAfterUrl: string | null;
  coverEnhancementModeLabel?: string;
  pendingCoverBatchJob: CoverAiPendingBatchJob | null;
  onEnhanceCoverAi: () => void;
  onSubmitCoverBatchAi: () => void;
  onCheckCoverBatchAi: () => void;
  onToggleCoverBeforeAfter: () => void;
  onRevertCoverAi: () => void;
  onKeepEnhancedCoverAi: () => void;
  validationIssues?: PortalValidationIssue[];
}

export type OrgPropertyPhotoGalleryProps =
  | OrgPropertyPhotoGalleryPublicProps
  | OrgPropertyPhotoGalleryInternalProps;

/**
 * Unified property photo gallery organism handling both:
 * - `mode="public"`: Hero 5-slot collage using ProtectedPublicImage + connected Title/Price/ID card
 * - `mode="internal"`: Editable CRM carousel, drag-and-drop upload, reorderable thumbnails grid,
 *   plus AI cover photo enhancement controls.
 */
const INTERNAL_PHOTO_SLOT_MIME = "application/x-brokr-photo-slot";

export const OrgPropertyPhotoGallery: React.FC<OrgPropertyPhotoGalleryProps> = React.memo((props) => {
  const isInternalThumbDragRef = React.useRef(false);

  if (props.mode === "public") {
    const {
      images,
      displayTitle,
      heroTitle,
      priceAmount,
      isRent,
      exactId,
      onOpenLightbox,
      onRefreshPublicProperty,
    } = props;

    return (
      <div
        id="photos"
        className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
      >
        {images.length > 0 ? (
          <div className="w-full h-[50vh] lg:h-[420px] overflow-hidden grid grid-cols-3 md:grid-cols-4 grid-rows-1 gap-2 bg-gray-100 select-none">
            <div
              onClick={() => onOpenLightbox(0)}
              className="col-span-2 relative h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
            >
              <ProtectedPublicImage
                src={getThumbnailImageUrl(images[0], 1280)}
                alt={`${displayTitle} - foto principală`}
                fit="cover"
                priority="high"
                onAuthExpired={onRefreshPublicProperty}
                className="group-hover:scale-102 transition-transform duration-300"
              />
            </div>

            <div className="col-span-1 grid grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-2 h-full min-h-0">
              <div
                onClick={() => onOpenLightbox(1)}
                className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
              >
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(images[1] || images[0], images[1] ? 640 : 1280)}
                  alt={`${displayTitle} - foto 2`}
                  fit="cover"
                  onAuthExpired={onRefreshPublicProperty}
                  className="group-hover:scale-102 transition-transform duration-300"
                />
              </div>
              <div
                onClick={() => onOpenLightbox(2)}
                className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
              >
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(images[2] || images[0], images[2] ? 640 : 1280)}
                  alt={`${displayTitle} - foto 3`}
                  fit="cover"
                  onAuthExpired={onRefreshPublicProperty}
                  className="group-hover:scale-102 transition-transform duration-300"
                />
                <div className="flex md:hidden absolute inset-0 bg-black/55 group-hover:bg-black/65 transition-colors flex-col items-center justify-center text-center p-2 cursor-pointer z-10">
                  <span className="text-white text-[13px] sm:text-sm font-semibold underline underline-offset-4 decoration-2 font-sans tracking-wide leading-tight">
                    Toate imaginile ({images.length})
                  </span>
                  {images.length > 3 && (
                    <span className="text-gray-200 text-[13px] sm:text-xs mt-1 font-normal font-sans">
                      +{images.length - 2} imagini
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="hidden md:grid col-span-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-2 h-full min-h-0">
              <div
                onClick={() => onOpenLightbox(3)}
                className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
              >
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(images[3] || images[0], images[3] ? 640 : 1280)}
                  alt={`${displayTitle} - foto 4`}
                  fit="cover"
                  onAuthExpired={onRefreshPublicProperty}
                  className="group-hover:scale-102 transition-transform duration-300"
                />
              </div>
              <div
                onClick={() => onOpenLightbox(4)}
                className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
              >
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(images[4] || images[0], images[4] ? 640 : 1280)}
                  alt={`${displayTitle} - foto 5`}
                  fit="cover"
                  onAuthExpired={onRefreshPublicProperty}
                  className="group-hover:scale-102 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-black/55 group-hover:bg-black/65 transition-colors flex flex-col items-center justify-center text-center p-2 cursor-pointer z-10">
                  <span className="text-white text-[14px] sm:text-base md:text-lg font-semibold underline underline-offset-4 decoration-2 font-sans tracking-wide">
                    Toate imaginile ({images.length})
                  </span>
                  {images.length > 5 && (
                    <span className="text-gray-200 text-[13px] sm:text-xs mt-1 font-normal font-sans">
                      +{images.length - 4} imagini
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-10 text-center bg-gray-50 text-[13px] sm:text-xs text-gray-500">
            Nu există fotografii disponibile momentan.
          </div>
        )}

        <div className="p-5 bg-white border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <h1 className="font-title text-[23px] sm:text-[19px] font-semibold text-brand-navy leading-snug tracking-tight">
              {heroTitle}
            </h1>
            <div className="flex items-baseline gap-2">
              <span className="font-title text-[23px] sm:text-[19px] font-semibold text-brand-navy leading-snug tracking-tight tabular-nums">
                {priceAmount} €
              </span>
              {isRent && <span className="text-[16px] sm:text-[14px] font-normal text-gray-500">/ lună</span>}
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0 sm:border-l border-gray-200 sm:pl-5 py-1">
            <span className="font-title text-[16px] sm:text-[14px] font-normal text-gray-900 leading-snug tracking-tight tabular-nums">
              ID: {exactId}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const {
    images,
    displayTitle,
    carouselIndex,
    setCarouselIndex,
    isEditingPhotos,
    setIsEditingPhotos,
    isPhotosDirty,
    isSavingPhotos,
    isRemovingWatermarks,
    isRotatingPhoto = false,
    photoSaveNotice,
    isDraggingOverCard,
    setIsDraggingOverCard,
    draggedSlotIndex,
    setDraggedSlotIndex,
    dropTargetIndex,
    setDropTargetIndex,
    photoFileInputRef,
    onOpenLightbox,
    onSavePhotos,
    onRemoveWatermarks,
    onCancelPhotos,
    onAddPhotoFiles,
    onDeletePhotoAt,
    onReorderPhoto,
    onRotatePhotoAt,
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
    onEnhanceCoverAi,
    onSubmitCoverBatchAi,
    onCheckCoverBatchAi,
    onToggleCoverBeforeAfter,
    onRevertCoverAi,
    onKeepEnhancedCoverAi,
    validationIssues,
  } = props;

  const safeIndex = images.length > 0 ? Math.min(carouselIndex, images.length - 1) : 0;
  const isViewingCover = safeIndex === 0 && images.length > 0;
  const hasBeforeAfter = Boolean(coverBeforeUrl && coverAfterUrl);
  const isBeforeAfterActive = Boolean(showCoverBeforeAfter && hasBeforeAfter);
  const showRotateActions = Boolean(
    isEditingPhotos && !isBeforeAfterActive && images.length > 0 && onRotatePhotoAt
  );
  const hasPhotoError = Boolean(validationIssues?.some((i) => i.severity === "error"));

  const isExternalFileDrag = (e: React.DragEvent): boolean => {
    if (isInternalThumbDragRef.current || draggedSlotIndex !== null) {
      return false;
    }
    const types = Array.from(e.dataTransfer?.types || []);
    if (types.includes(INTERNAL_PHOTO_SLOT_MIME)) {
      return false;
    }
    // Dragging an in-page <img>/DOM node often injects "text/html" alongside "Files" in Chromium/WebKit
    if (types.includes("text/html")) {
      return false;
    }
    return types.includes("Files");
  };

  return (
    <>
      <div
        id="sec-imagini"
        className={`bg-white rounded-xl border ${
          hasPhotoError ? "border-red-300" : "border-gray-200"
        } overflow-hidden shadow-2xs font-sans scroll-mt-[104px] transition-shadow`}
      >
        <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
          <div className="flex items-center gap-3">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <Camera size={16} />
            </div>
            <div>
              <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">Galerie media</h2>
              <span className="text-[12px] sm:text-[10px] text-gray-500 font-normal font-sans">
                {images.length} {images.length === 1 ? "fotografie" : "fotografii"}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {photoSaveNotice && !isSavingPhotos && !isPhotosDirty && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[12px] sm:text-[10px] font-medium font-sans">
                <Check size={11} />
                <span>{photoSaveNotice}</span>
              </span>
            )}
            <SectionEditButton
              isEditing={isEditingPhotos}
              isDirty={isPhotosDirty}
              isSaving={isSavingPhotos}
              disabled={isRemovingWatermarks || isRotatingPhoto}
              onStartEdit={() => setIsEditingPhotos(true)}
              onCancel={onCancelPhotos}
              onSave={onSavePhotos}
            />
          </div>
        </div>
        {validationIssues && validationIssues.length > 0 && (
          <div className="px-5 pt-3">
            <AtmFieldValidationMessage issues={validationIssues} />
          </div>
        )}

        <div
          className="relative p-5 space-y-3 font-sans select-none"
          onDragEnter={(e) => {
            if (!isExternalFileDrag(e)) return;
            e.preventDefault();
            setIsDraggingOverCard(true);
          }}
          onDragOver={(e) => {
            if (!isExternalFileDrag(e)) return;
            e.preventDefault();
            setIsDraggingOverCard(true);
          }}
          onDragLeave={(e) => {
            if (!isDraggingOverCard) return;
            e.preventDefault();
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingOverCard(false);
            }
          }}
          onDrop={(e) => {
            const external = isExternalFileDrag(e);
            setIsDraggingOverCard(false);
            if (!external || isSavingPhotos || isRemovingWatermarks) return;
            e.preventDefault();
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void onAddPhotoFiles(e.dataTransfer.files);
            }
          }}
        >
          {isDraggingOverCard && draggedSlotIndex === null && (
            <div className="absolute inset-0 bg-brand-navy/85 backdrop-blur-xs z-30 flex flex-col items-center justify-center text-white pointer-events-none p-4 text-center border-2 border-dashed border-brand-gold transition-all">
              <div className="w-12 h-12 rounded-full bg-brand-gold/20 text-brand-gold flex items-center justify-center mb-2 animate-bounce">
                <Upload size={24} />
              </div>
              <p className="font-title text-[14px] sm:text-sm font-semibold tracking-wide">
                Plasează fotografiile aici
              </p>
              <p className="text-[13px] sm:text-xs text-gray-300 mt-1">
                Trage fișierele pentru a le adăuga în galerie
              </p>
            </div>
          )}

          <input
            ref={photoFileInputRef}
            type="file"
            multiple
            accept="image/*"
            disabled={isSavingPhotos || isRemovingWatermarks}
            onChange={(e) => {
              if (
                !isSavingPhotos &&
                !isRemovingWatermarks &&
                e.target.files &&
                e.target.files.length > 0
              ) {
                void onAddPhotoFiles(e.target.files);
              }
              e.target.value = "";
            }}
            className="hidden"
          />

          <div className="relative aspect-[16/10] sm:aspect-[16/9] max-h-[420px] w-full bg-gray-100 rounded-lg group select-none overflow-hidden border border-gray-200">
            {images.length > 0 ? (
              <>
                {isBeforeAfterActive && coverBeforeUrl && coverAfterUrl ? (
                  <MolCoverBeforeAfter
                    beforeSrc={getThumbnailImageUrl(coverBeforeUrl, 1024)}
                    afterSrc={getThumbnailImageUrl(coverAfterUrl, 1024)}
                    alt={`${displayTitle} - foto ${safeIndex + 1}`}
                    modeLabel={coverEnhancementModeLabel}
                    isKeepingBefore={isRevertingCoverAi}
                    isKeepingAfter={isAcceptingCoverAi}
                    onKeepBefore={onRevertCoverAi}
                    onKeepAfter={onKeepEnhancedCoverAi}
                  />
                ) : (
                  <img
                    src={getThumbnailImageUrl(
                      images[safeIndex] || images[0],
                      safeIndex === 0 ? 1024 : 1000
                    )}
                    alt={`${displayTitle} - foto ${safeIndex + 1}`}
                    draggable={false}
                    decoding="async"
                    onClick={() => onOpenLightbox(safeIndex)}
                    className="w-full h-full object-cover cursor-pointer group-hover:scale-102 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                )}

                {(isViewingCover || hasBeforeAfter || showRotateActions) && (
                  <MolCoverAiControls
                    showCoverAiActions={isViewingCover}
                    showRotateActions={showRotateActions}
                    isRotatingPhoto={isRotatingPhoto}
                    isEnhancingCoverAi={isEnhancingCoverAi}
                    isSubmittingCoverBatch={isSubmittingCoverBatch}
                    isCheckingCoverBatch={isCheckingCoverBatch}
                    isRevertingCoverAi={isRevertingCoverAi}
                    isAcceptingCoverAi={isAcceptingCoverAi}
                    isBusyGlobal={isSavingPhotos || isRemovingWatermarks}
                    hasBeforeAfter={hasBeforeAfter}
                    showCoverBeforeAfter={isBeforeAfterActive}
                    pendingBatchJob={pendingCoverBatchJob}
                    onEnhanceCoverAi={onEnhanceCoverAi}
                    onSubmitCoverBatchAi={onSubmitCoverBatchAi}
                    onCheckCoverBatchAi={onCheckCoverBatchAi}
                    onToggleCoverBeforeAfter={onToggleCoverBeforeAfter}
                    onRotateLeft={
                      onRotatePhotoAt ? () => onRotatePhotoAt(safeIndex, "left") : undefined
                    }
                    onRotateRight={
                      onRotatePhotoAt ? () => onRotatePhotoAt(safeIndex, "right") : undefined
                    }
                  />
                )}

                <div className="absolute top-3 right-3 flex items-center gap-2 z-20">
                  {isEditingPhotos && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePhotoAt(safeIndex);
                      }}
                      className="h-[40px] sm:h-7 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[13px] sm:text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                      title="Șterge fotografia curentă"
                    >
                      <X size={11} />
                      <span>Șterge</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenLightbox(safeIndex)}
                    className="h-[40px] sm:h-7 px-2 rounded-md bg-black/65 hover:bg-black/85 text-white text-[13px] sm:text-[11px] font-normal backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer tabular-nums"
                    title="Deschide galeria completă"
                  >
                    <Camera size={11} className="text-brand-gold" />
                    <span>
                      {safeIndex + 1} / {images.length}
                    </span>
                  </button>
                </div>

                {images.length > 1 && !isBeforeAfterActive && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCarouselIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                      title="Fotografia anterioară"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCarouselIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                      title="Fotografia următoare"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </>
                )}
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-2 p-4 text-center">
                <Camera size={32} className="text-gray-300" />
                <span className="text-[13px] sm:text-xs font-normal">Nicio fotografie disponibilă</span>
              </div>
            )}
          </div>

          <div className="pt-1">
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
              {images.map((imgUrl, actualIndex) => {
                const isSelected = safeIndex === actualIndex;
                const isDragTarget = dropTargetIndex === actualIndex;
                return (
                  <div
                    key={`${actualIndex}-${imgUrl.slice(0, 64)}-${imgUrl.length}`}
                    draggable={true}
                    onDragStart={(e) => {
                      isInternalThumbDragRef.current = true;
                      setIsDraggingOverCard(false);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData(INTERNAL_PHOTO_SLOT_MIME, String(actualIndex));
                      e.dataTransfer.setData("text/plain", String(actualIndex));
                      setDraggedSlotIndex(actualIndex);
                    }}
                    onDragOver={(e) => {
                      if (!isInternalThumbDragRef.current && draggedSlotIndex === null) {
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      if (draggedSlotIndex !== null && draggedSlotIndex !== actualIndex) {
                        setDropTargetIndex(actualIndex);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropTargetIndex === actualIndex) setDropTargetIndex(null);
                    }}
                    onDrop={(e) => {
                      const isInternalDrop =
                        isInternalThumbDragRef.current ||
                        draggedSlotIndex !== null ||
                        Array.from(e.dataTransfer?.types || []).includes(INTERNAL_PHOTO_SLOT_MIME);
                      if (!isInternalDrop) {
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      const fromIdxStr =
                        e.dataTransfer.getData(INTERNAL_PHOTO_SLOT_MIME) ||
                        e.dataTransfer.getData("text/plain");
                      const fromIdx =
                        fromIdxStr !== "" ? parseInt(fromIdxStr, 10) : draggedSlotIndex;
                      if (fromIdx !== null && !Number.isNaN(fromIdx) && fromIdx !== actualIndex) {
                        onReorderPhoto(fromIdx, actualIndex);
                      }
                      isInternalThumbDragRef.current = false;
                      setDraggedSlotIndex(null);
                      setDropTargetIndex(null);
                      setIsDraggingOverCard(false);
                    }}
                    onDragEnd={() => {
                      isInternalThumbDragRef.current = false;
                      setDraggedSlotIndex(null);
                      setDropTargetIndex(null);
                      setIsDraggingOverCard(false);
                    }}
                    onClick={() => setCarouselIndex(actualIndex)}
                    className={`relative aspect-square rounded-lg overflow-hidden border cursor-pointer transition-all group ${
                      isSelected
                        ? "border-brand-gold ring-2 ring-brand-gold shadow-xs"
                        : "border-gray-200 hover:border-gray-400"
                    } ${isDragTarget ? "scale-105 ring-2 ring-brand-navy border-brand-navy" : ""}`}
                    title={`Foto ${actualIndex + 1} (Trage pentru rearanjare)`}
                  >
                    <img
                      src={getThumbnailImageUrl(imgUrl, 180)}
                      alt={`Foto ${actualIndex + 1}`}
                      draggable={false}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover select-none pointer-events-none"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" />
                    <span className="absolute bottom-1 left-1 px-1 py-0 rounded bg-black/60 text-white text-[11px] sm:text-[9px] pointer-events-none tabular-nums">
                      {actualIndex + 1}
                    </span>
                    {isEditingPhotos && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePhotoAt(actualIndex);
                        }}
                        className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                        title="Șterge fotografia"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                disabled={isSavingPhotos || isRemovingWatermarks}
                onClick={() => photoFileInputRef.current?.click()}
                className={`aspect-square rounded-lg border-2 border-dashed flex items-center justify-center transition-all group shadow-2xs ${
                  isSavingPhotos || isRemovingWatermarks
                    ? "border-brand-gold/50 bg-amber-50/40 text-brand-gold cursor-wait"
                    : "border-gray-300 hover:border-brand-gold hover:bg-amber-50/20 text-gray-400 hover:text-brand-gold cursor-pointer"
                }`}
                title={
                  isRemovingWatermarks
                    ? "Se elimină watermark-urile..."
                    : isSavingPhotos
                      ? "Se încarcă și se salvează fotografiile..."
                      : "Încarcă fotografii de pe dispozitiv"
                }
              >
                {isSavingPhotos || isRemovingWatermarks ? (
                  <Loader2 size={20} className="animate-spin text-brand-gold" />
                ) : (
                  <Plus
                    size={20}
                    className="group-hover:scale-125 group-hover:text-brand-gold transition-all duration-200"
                  />
                )}
              </button>
            </div>

            {isSavingPhotos && !isRemovingWatermarks && (
              <div className="mt-3 flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-[13px] sm:text-xs text-brand-navy">
                <Loader2 size={14} className="animate-spin text-brand-gold shrink-0" />
                <span className="font-medium">
                  Se încarcă și se salvează fotografiile pe proprietate...
                </span>
              </div>
            )}

            {images.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-gray-50/90 border border-gray-200 text-[13px] sm:text-xs">
                <div className="flex items-center gap-2 min-w-0 text-gray-600">
                  <Eraser size={14} className="text-brand-navy shrink-0" />
                  <span className="font-normal">
                    Elimină watermark-urile detectate pe toate fotografiile din galerie.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isRemovingWatermarks || isSavingPhotos}
                  onClick={onRemoveWatermarks}
                  className="px-3 py-1.5 rounded-md text-[13px] sm:text-[11px] font-semibold bg-brand-navy hover:bg-brand-navy/90 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs shrink-0"
                  title="Aplică eliminarea de watermark pe toate fotografiile adăugate"
                >
                  {isRemovingWatermarks ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>Se elimină watermark-urile...</span>
                    </>
                  ) : (
                    <>
                      <Eraser size={12} />
                      <span>Elimină watermark</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {!isSavingPhotos && !isRemovingWatermarks && !isPhotosDirty && photoSaveNotice && (
              <div className="mt-3 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-50/80 border border-emerald-200 text-[13px] sm:text-xs text-emerald-800">
                <Check size={14} className="text-emerald-600 shrink-0" />
                <span className="font-medium">{photoSaveNotice}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
});

OrgPropertyPhotoGallery.displayName = "OrgPropertyPhotoGallery";
