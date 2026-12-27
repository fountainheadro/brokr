import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";

interface MolSingleRowZonesTextProps {
  zones: string[];
  gapClassName?: string;
}

/**
 * Single-row plain-text Zone summary for Lead/Cerere cards.
 * Shows as many full area names as fit cleanly on one row followed by ` +N`
 * for hidden areas (e.g. `Aviatorilor, Aviatiei +3`), with no tag/badge styling.
 */
export const MolSingleRowZonesText: React.FC<MolSingleRowZonesTextProps> = React.memo(
  ({ zones, gapClassName = "gap-1.5" }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const measureRef = useRef<HTMLDivElement | null>(null);

    const cleanZones = useMemo(
      () => zones.map((z) => z.trim()).filter(Boolean),
      [zones]
    );

    // visibleCount = number of zones displayed before `+hidden`; 0 means even 1 zone + `+N` overflows
    const [visibleCount, setVisibleCount] = useState<number>(cleanZones.length);

    useLayoutEffect(() => {
      if (cleanZones.length === 0) {
        setVisibleCount(0);
        return;
      }

      const recompute = () => {
        const containerEl = containerRef.current;
        const measureEl = measureRef.current;
        if (!containerEl || !measureEl) return;

        const available = containerEl.clientWidth;
        if (available <= 0) return;

        const fullEl = measureEl.querySelector<HTMLElement>("[data-zone-full='true']");
        if (fullEl && fullEl.offsetWidth <= available) {
          setVisibleCount(cleanZones.length);
          return;
        }

        if (cleanZones.length === 1) {
          setVisibleCount(1);
          return;
        }

        let best = 0;
        for (let k = cleanZones.length - 1; k >= 1; k -= 1) {
          const candidateEl = measureEl.querySelector<HTMLElement>(`[data-zone-k='${k}']`);
          if (candidateEl && candidateEl.offsetWidth <= available) {
            best = k;
            break;
          }
        }
        setVisibleCount(best);
      };

      recompute();

      let observer: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined" && containerRef.current) {
        observer = new ResizeObserver(() => recompute());
        observer.observe(containerRef.current);
      }

      let cancelled = false;
      if (typeof document !== "undefined" && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!cancelled) recompute();
        });
      }

      return () => {
        cancelled = true;
        observer?.disconnect();
      };
    }, [cleanZones]);

    const fullText = cleanZones.join(", ");
    const clampedVisible = Math.min(visibleCount, cleanZones.length);
    const hiddenCount =
      clampedVisible === 0 && cleanZones.length > 1
        ? cleanZones.length - 1
        : cleanZones.length - clampedVisible;

    return (
      <div
        className={`flex items-center ${gapClassName} text-[13px] sm:text-[11px] leading-snug min-w-0`}
        title={fullText ? `Zone: ${fullText}` : "Zone: -"}
      >
        <MapPin size={11} className="text-brand-gold shrink-0" />
        <div
          ref={containerRef}
          className="relative flex-1 min-w-0 overflow-hidden whitespace-nowrap"
        >
          {cleanZones.length === 0 ? (
            <span className="text-gray-400 font-normal">-</span>
          ) : clampedVisible === cleanZones.length ? (
            <span className="block truncate text-gray-700 font-normal">{fullText}</span>
          ) : clampedVisible === 0 ? (
            <span className="flex items-center min-w-0 text-gray-700 font-normal">
              <span className="truncate">{cleanZones[0]}</span>
              {hiddenCount > 0 && (
                <span className="shrink-0 whitespace-nowrap">&nbsp;+{hiddenCount}</span>
              )}
            </span>
          ) : (
            <span className="block truncate text-gray-700 font-normal">
              {cleanZones.slice(0, clampedVisible).join(", ")} +{hiddenCount}
            </span>
          )}

          {/* Offscreen mirror for exact single-row text width measurement */}
          {cleanZones.length > 0 && (
            <div
              ref={measureRef}
              aria-hidden="true"
              className="invisible pointer-events-none select-none absolute top-0 left-0 w-max text-[13px] sm:text-[11px] font-normal leading-snug whitespace-nowrap"
            >
              <span data-zone-full="true" className="inline-block">
                {fullText}
              </span>
              {cleanZones.length > 1 &&
                cleanZones.slice(0, -1).map((_, idx) => {
                  const k = idx + 1;
                  const hidden = cleanZones.length - k;
                  return (
                    <span key={k} data-zone-k={k} className="inline-block">
                      {cleanZones.slice(0, k).join(", ")} +{hidden}
                    </span>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    );
  }
);

MolSingleRowZonesText.displayName = "MolSingleRowZonesText";
