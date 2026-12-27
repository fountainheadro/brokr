import React, { useCallback, useRef, useState } from "react";
import { Check, Loader2, MoveHorizontal } from "lucide-react";

export interface MolCoverBeforeAfterProps {
  beforeSrc: string;
  afterSrc: string;
  alt: string;
  modeLabel?: string;
  isKeepingBefore?: boolean;
  isKeepingAfter?: boolean;
  onKeepBefore?: () => void;
  onKeepAfter?: () => void;
}

/**
 * Interactive Before/After split comparison slider strictly for the Property Details cover photo.
 * Provides a dedicated "Păstrează" button on each side (Înainte / Original and După / AI)
 * so the user can directly keep either version.
 */
export const MolCoverBeforeAfter: React.FC<MolCoverBeforeAfterProps> = React.memo(
  ({
    beforeSrc,
    afterSrc,
    alt,
    modeLabel,
    isKeepingBefore = false,
    isKeepingAfter = false,
    onKeepBefore,
    onKeepAfter,
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState<number>(50);
    const [isDragging, setIsDragging] = useState<boolean>(false);

    const isSavingChoice = isKeepingBefore || isKeepingAfter;

    const updatePositionFromClientX = useCallback((clientX: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setPosition(Math.max(2, Math.min(98, pct)));
    }, []);

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsDragging(true);
        updatePositionFromClientX(e.clientX);
      },
      [updatePositionFromClientX]
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isDragging) return;
        e.stopPropagation();
        updatePositionFromClientX(e.clientX);
      },
      [isDragging, updatePositionFromClientX]
    );

    const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setIsDragging(false);
    }, []);

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full h-full select-none touch-none cursor-ew-resize overflow-hidden bg-gray-900"
        role="group"
        aria-label="Comparație Înainte și După pentru fotografia selectată"
      >
        {/* AFTER image (full background layer, visible on the right side) */}
        <img
          src={afterSrc}
          alt={`${alt} - După`}
          draggable={false}
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />

        {/* BEFORE image (clipped to left portion [0 .. position%]) */}
        <img
          src={beforeSrc}
          alt={`${alt} - Înainte`}
          draggable={false}
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
        />

        {/* Vertical divider line + circular handle */}
        <div
          style={{ left: `${position}%` }}
          className="absolute top-0 bottom-0 -translate-x-1/2 w-[2px] bg-white/95 shadow-[0_0_10px_rgba(0,0,0,0.65)] pointer-events-none z-10"
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full bg-brand-navy border-2 border-brand-gold text-white shadow-lg flex items-center justify-center">
            <MoveHorizontal size={15} className="text-brand-gold" />
          </div>
        </div>

        {/* Left (BEFORE / Original) badge + Păstrează button */}
        <div
          className="absolute bottom-3 left-3 flex items-center gap-1.5 z-20"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="h-[40px] sm:h-7 px-2.5 rounded-md bg-black/75 text-white text-[12px] sm:text-[10px] font-semibold tracking-wide backdrop-blur-xs flex items-center pointer-events-none">
            Înainte (Original)
          </span>
          {onKeepBefore && (
            <button
              type="button"
              disabled={isSavingChoice}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onKeepBefore();
              }}
              className="h-[40px] sm:h-7 px-2.5 rounded-md bg-white/95 hover:bg-white text-brand-navy border border-gray-300 text-[13px] sm:text-[11px] font-semibold backdrop-blur-xs flex items-center gap-1 shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              title="Păstrează fotografia originală"
            >
              {isKeepingBefore ? (
                <Loader2 size={11} className="animate-spin text-brand-navy" />
              ) : (
                <Check size={12} className="text-brand-navy" />
              )}
              <span>Păstrează</span>
            </button>
          )}
        </div>

        {/* Right (AFTER / AI Enhanced) badge + Păstrează button */}
        <div
          className="absolute bottom-3 right-3 flex items-center gap-1.5 z-20"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {onKeepAfter && (
            <button
              type="button"
              disabled={isSavingChoice}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onKeepAfter();
              }}
              className="h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-gold hover:bg-brand-gold-hover text-brand-navy border border-brand-gold text-[13px] sm:text-[11px] font-semibold backdrop-blur-xs flex items-center gap-1 shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              title="Păstrează fotografia îmbunătățită AI"
            >
              {isKeepingAfter ? (
                <Loader2 size={11} className="animate-spin text-brand-navy" />
              ) : (
                <Check size={12} className="text-brand-navy" />
              )}
              <span>Păstrează</span>
            </button>
          )}
          <span className="h-[40px] sm:h-7 px-2.5 rounded-md bg-brand-navy/85 border border-brand-gold/60 text-white text-[12px] sm:text-[10px] font-semibold tracking-wide backdrop-blur-xs flex items-center pointer-events-none">
            După ({modeLabel || "AI 1024px"})
          </span>
        </div>

        {/* Accessible range input for keyboard navigation */}
        <input
          type="range"
          min={2}
          max={98}
          value={Math.round(position)}
          onChange={(e) => setPosition(Number(e.target.value))}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Poziție comparație Înainte / După"
          className="sr-only"
        />
      </div>
    );
  }
);

MolCoverBeforeAfter.displayName = "MolCoverBeforeAfter";
