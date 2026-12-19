import React, { useCallback, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

export interface MolCoverBeforeAfterProps {
  beforeSrc: string;
  afterSrc: string;
  alt: string;
  modeLabel?: string;
}

/**
 * Interactive Before/After split comparison slider strictly for the Property Details cover photo.
 * Uses CSS clip-path for pixel-accurate alignment and supports mouse, touch, and keyboard input.
 */
export const MolCoverBeforeAfter: React.FC<MolCoverBeforeAfterProps> = React.memo(
  ({ beforeSrc, afterSrc, alt, modeLabel }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState<number>(50);
    const [isDragging, setIsDragging] = useState<boolean>(false);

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
        aria-label="Comparație Înainte și După pentru fotografia de copertă"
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
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#051D35] border-2 border-[#BE9662] text-white shadow-lg flex items-center justify-center">
            <MoveHorizontal size={15} className="text-[#BE9662]" />
          </div>
        </div>

        {/* Bottom corner Before / After labels (kept clear of top overlay buttons) */}
        <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/70 text-white text-[10px] font-semibold tracking-wide backdrop-blur-xs pointer-events-none z-10">
          Înainte (Original)
        </div>
        <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-[#051D35]/85 border border-[#BE9662]/60 text-white text-[10px] font-semibold tracking-wide backdrop-blur-xs pointer-events-none z-10">
          După ({modeLabel || "AI 1024px"})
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
