import React from "react";
import {
  Clock,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles,
  SplitSquareHorizontal,
} from "lucide-react";
import type { CoverAiPendingBatchJob } from "../../../utils/enhanceCoverPhotoAi";

export interface MolCoverAiControlsProps {
  showCoverAiActions?: boolean;
  showRotateActions?: boolean;
  isRotatingPhoto?: boolean;
  isEnhancingCoverAi: boolean;
  isSubmittingCoverBatch: boolean;
  isCheckingCoverBatch: boolean;
  isRevertingCoverAi: boolean;
  isAcceptingCoverAi: boolean;
  isBusyGlobal: boolean;
  hasBeforeAfter: boolean;
  showCoverBeforeAfter: boolean;
  pendingBatchJob: CoverAiPendingBatchJob | null;
  onEnhanceCoverAi: () => void;
  onSubmitCoverBatchAi: () => void;
  onCheckCoverBatchAi: () => void;
  onToggleCoverBeforeAfter: () => void;
  onRotateLeft?: () => void;
  onRotateRight?: () => void;
}

/**
 * Top-left overlay toolbar rendered on the active gallery photo:
 * - On the cover photo (index 0): `AI Copertă`, `Batch -50%`, and `Înainte / După` (if AI-modified).
 * - In edit mode (any selected photo): icon-only `Rotate Left` & `Rotate Right` secondary buttons.
 * - On any other photo modified with AI: keeps `Înainte / După` visible to re-enable comparison.
 */
export const MolCoverAiControls: React.FC<MolCoverAiControlsProps> = React.memo(
  ({
    showCoverAiActions = true,
    showRotateActions = false,
    isRotatingPhoto = false,
    isEnhancingCoverAi,
    isSubmittingCoverBatch,
    isCheckingCoverBatch,
    isRevertingCoverAi,
    isAcceptingCoverAi,
    isBusyGlobal,
    hasBeforeAfter,
    showCoverBeforeAfter,
    pendingBatchJob,
    onEnhanceCoverAi,
    onSubmitCoverBatchAi,
    onCheckCoverBatchAi,
    onToggleCoverBeforeAfter,
    onRotateLeft,
    onRotateRight,
  }) => {
    const anyActionRunning =
      isEnhancingCoverAi ||
      isSubmittingCoverBatch ||
      isCheckingCoverBatch ||
      isRevertingCoverAi ||
      isAcceptingCoverAi ||
      isRotatingPhoto ||
      isBusyGlobal;

    const hasPendingBatch = Boolean(
      pendingBatchJob &&
        (pendingBatchJob.status === "pending" || pendingBatchJob.status === "running")
    );

    return (
      <div
        className="absolute top-3 left-3 right-44 flex items-center flex-wrap gap-1.5 z-20 pointer-events-none"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {showCoverAiActions && (
          <>
            {/* Primary Quick AI Button (Real-time 1024px) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEnhanceCoverAi();
              }}
              disabled={anyActionRunning}
              className="pointer-events-auto h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-navy/90 hover:bg-brand-navy border border-brand-gold/70 text-white text-[13px] sm:text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
              title="Aplică retușarea profesională AI (1024px) exclusiv pe fotografia de copertă"
            >
              {isEnhancingCoverAi ? (
                <>
                  <Loader2 size={12} className="animate-spin text-brand-gold" />
                  <span>AI procesează...</span>
                </>
              ) : (
                <>
                  <Sparkles size={12} className="text-brand-gold" />
                  <span>AI Copertă</span>
                </>
              )}
            </button>

            {/* Secondary Batch (-50%) Button right next to the primary quick button */}
            {hasPendingBatch ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCheckCoverBatchAi();
                }}
                disabled={anyActionRunning}
                className="pointer-events-auto h-[40px] sm:h-7 px-2.5 rounded-md bg-amber-950/85 hover:bg-amber-950 border border-brand-gold/80 text-amber-100 text-[13px] sm:text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                title="Job Batch (-50%) în curs pentru copertă. Click pentru a verifica acum dacă rezultatul este gata."
              >
                {isCheckingCoverBatch ? (
                  <Loader2 size={11} className="animate-spin text-brand-gold" />
                ) : (
                  <Clock size={11} className="text-brand-gold animate-pulse" />
                )}
                <span>Batch în curs</span>
                {!isCheckingCoverBatch && <RefreshCw size={10} className="opacity-80" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSubmitCoverBatchAi();
                }}
                disabled={anyActionRunning}
                className="pointer-events-auto h-[40px] sm:h-7 px-2.5 rounded-md bg-black/65 hover:bg-black/85 border border-white/20 text-white text-[13px] sm:text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                title="Trimite doar fotografia de copertă în modul Batch Gemini (-50% cost, procesare asincronă)"
              >
                {isSubmittingCoverBatch ? (
                  <>
                    <Loader2 size={11} className="animate-spin text-brand-gold" />
                    <span>Se trimite...</span>
                  </>
                ) : (
                  <>
                    <Layers size={11} className="text-brand-gold" />
                    <span>Batch -50%</span>
                  </>
                )}
              </button>
            )}
          </>
        )}

        {/* Before / After toggle button — always visible right after Batch -50% for every AI-modified photo */}
        {hasBeforeAfter && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCoverBeforeAfter();
            }}
            disabled={isRevertingCoverAi || isAcceptingCoverAi || isRotatingPhoto}
            className={`pointer-events-auto h-[40px] sm:h-7 px-2.5 rounded-md text-[13px] sm:text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs border ${
              showCoverBeforeAfter
                ? "bg-brand-gold hover:bg-brand-gold-hover text-brand-navy border-brand-gold font-semibold"
                : "bg-black/65 hover:bg-black/85 text-white border-white/20"
            }`}
            title={
              showCoverBeforeAfter
                ? "Ieși din vizualizarea Înainte / După"
                : "Compară fotografia Înainte și După AI"
            }
          >
            <SplitSquareHorizontal size={12} />
            <span>Înainte / După</span>
          </button>
        )}

        {/* Edit-mode Rotate Left & Rotate Right icon-only secondary buttons */}
        {showRotateActions && onRotateLeft && onRotateRight && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRotateLeft();
              }}
              disabled={anyActionRunning}
              className="pointer-events-auto h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md bg-black/65 hover:bg-black/85 border border-white/20 text-white backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
              title="Rotește stânga 90°"
              aria-label="Rotește stânga 90°"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRotateRight();
              }}
              disabled={anyActionRunning}
              className="pointer-events-auto h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md bg-black/65 hover:bg-black/85 border border-white/20 text-white backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
              title="Rotește dreapta 90°"
              aria-label="Rotește dreapta 90°"
            >
              <RotateCw size={13} />
            </button>
          </>
        )}
      </div>
    );
  }
);

MolCoverAiControls.displayName = "MolCoverAiControls";
