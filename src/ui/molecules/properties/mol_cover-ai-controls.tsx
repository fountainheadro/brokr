import React from "react";
import {
  Clock,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  SplitSquareHorizontal,
} from "lucide-react";
import type { CoverAiPendingBatchJob } from "../../../utils/enhanceCoverPhotoAi";

export interface MolCoverAiControlsProps {
  isEnhancingCoverAi: boolean;
  isSubmittingCoverBatch: boolean;
  isCheckingCoverBatch: boolean;
  isRevertingCoverAi: boolean;
  isBusyGlobal: boolean;
  hasBeforeAfter: boolean;
  showCoverBeforeAfter: boolean;
  pendingBatchJob: CoverAiPendingBatchJob | null;
  onEnhanceCoverAi: () => void;
  onSubmitCoverBatchAi: () => void;
  onCheckCoverBatchAi: () => void;
  onToggleCoverBeforeAfter: () => void;
  onRevertCoverAi: () => void;
}

/**
 * Top-left overlay toolbar rendered exclusively on top of the cover photo (index 0),
 * aligned on the exact same top row (`top-3`) and height (`h-7`) as the `Șterge` button.
 */
export const MolCoverAiControls: React.FC<MolCoverAiControlsProps> = React.memo(
  ({
    isEnhancingCoverAi,
    isSubmittingCoverBatch,
    isCheckingCoverBatch,
    isRevertingCoverAi,
    isBusyGlobal,
    hasBeforeAfter,
    showCoverBeforeAfter,
    pendingBatchJob,
    onEnhanceCoverAi,
    onSubmitCoverBatchAi,
    onCheckCoverBatchAi,
    onToggleCoverBeforeAfter,
    onRevertCoverAi,
  }) => {
    const anyActionRunning =
      isEnhancingCoverAi ||
      isSubmittingCoverBatch ||
      isCheckingCoverBatch ||
      isRevertingCoverAi ||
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
        {/* Primary Quick AI Button (Real-time 1024px) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnhanceCoverAi();
          }}
          disabled={anyActionRunning}
          className="pointer-events-auto h-7 px-2.5 rounded-md bg-[#051D35]/90 hover:bg-[#051D35] border border-[#BE9662]/70 text-white text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
          title="Aplică retușarea profesională AI (1024px) exclusiv pe fotografia de copertă"
        >
          {isEnhancingCoverAi ? (
            <>
              <Loader2 size={12} className="animate-spin text-[#BE9662]" />
              <span>AI procesează...</span>
            </>
          ) : (
            <>
              <Sparkles size={12} className="text-[#BE9662]" />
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
            className="pointer-events-auto h-7 px-2.5 rounded-md bg-amber-950/85 hover:bg-amber-950 border border-[#BE9662]/80 text-amber-100 text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
            title="Job Batch (-50%) în curs pentru copertă. Click pentru a verifica acum dacă rezultatul este gata."
          >
            {isCheckingCoverBatch ? (
              <Loader2 size={11} className="animate-spin text-[#BE9662]" />
            ) : (
              <Clock size={11} className="text-[#BE9662] animate-pulse" />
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
            className="pointer-events-auto h-7 px-2.5 rounded-md bg-black/65 hover:bg-black/85 border border-white/20 text-white text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
            title="Trimite doar fotografia de copertă în modul Batch Gemini (-50% cost, procesare asincronă)"
          >
            {isSubmittingCoverBatch ? (
              <>
                <Loader2 size={11} className="animate-spin text-[#BE9662]" />
                <span>Se trimite...</span>
              </>
            ) : (
              <>
                <Layers size={11} className="text-[#BE9662]" />
                <span>Batch -50%</span>
              </>
            )}
          </button>
        )}

        {/* Before / After toggle button — strictly for cover photo once enhanced */}
        {hasBeforeAfter && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCoverBeforeAfter();
            }}
            disabled={isRevertingCoverAi}
            className={`pointer-events-auto h-7 px-2.5 rounded-md text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs border ${
              showCoverBeforeAfter
                ? "bg-[#BE9662] hover:bg-[#a88250] text-[#051D35] border-[#BE9662] font-semibold"
                : "bg-black/65 hover:bg-black/85 text-white border-white/20"
            }`}
            title={
              showCoverBeforeAfter
                ? "Ieși din vizualizarea Înainte / După"
                : "Compară fotografia de copertă Înainte și După AI"
            }
          >
            <SplitSquareHorizontal size={12} />
            <span>Înainte / După</span>
          </button>
        )}

        {/* Quick revert to original cover when viewing Before/After */}
        {hasBeforeAfter && showCoverBeforeAfter && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRevertCoverAi();
            }}
            disabled={anyActionRunning}
            className="pointer-events-auto h-7 px-2 rounded-md bg-black/65 hover:bg-black/85 border border-white/20 text-white text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
            title="Revino la fotografia originală de copertă"
          >
            {isRevertingCoverAi ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <RotateCcw size={11} />
            )}
            <span>Original</span>
          </button>
        )}
      </div>
    );
  }
);

MolCoverAiControls.displayName = "MolCoverAiControls";
