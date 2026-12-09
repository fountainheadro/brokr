import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Building2 } from "lucide-react";
import type { InterestedPropertySummary } from "../../../utils/leadPresentationUtils";

interface MolSingleRowPropertyTagsProps {
  label?: string;
  items: InterestedPropertySummary[];
  onItemClick?: (item: InterestedPropertySummary) => void;
  onFallbackClick?: () => void;
}

const GAP_PX = 6; // Tailwind gap-1.5 = 0.375rem = 6px
const SAFETY_BUFFER_PX = 2;

const resolveCleanPropertyLabel = (prop: InterestedPropertySummary): string => {
  const cleanCode = prop.code ? prop.code.replace(/^#+/, "").trim() : "";
  if (cleanCode) return cleanCode;
  const cleanId = prop.id ? prop.id.replace(/^#+/, "").trim() : "";
  return cleanId || prop.title;
};

/**
 * Single-row tag list for Lead/Cerere "Asocieri:" property badges (interested + agent-proposed).
 * Dynamically fits only tags that render completely on one row and shows a "+N"
 * overflow tag strictly for the hidden items (total minus displayed tags).
 */
export const MolSingleRowPropertyTags: React.FC<MolSingleRowPropertyTagsProps> = React.memo(
  ({ label = "Asocieri:", items, onItemClick, onFallbackClick }) => {
    const rowRef = useRef<HTMLDivElement | null>(null);
    const labelRef = useRef<HTMLSpanElement | null>(null);
    const measureRef = useRef<HTMLDivElement | null>(null);
    const [visibleCount, setVisibleCount] = useState<number>(items.length);

    const normalizedItems = useMemo(() => {
      const seenLabels = new Set<string>();
      const deduped: Array<{
        key: string;
        prop: InterestedPropertySummary;
        displayLabel: string;
      }> = [];
      for (let idx = 0; idx < items.length; idx += 1) {
        const prop = items[idx];
        const displayLabel = resolveCleanPropertyLabel(prop);
        const dedupeKey = (prop.id || displayLabel).toLowerCase();
        if (!displayLabel || seenLabels.has(dedupeKey)) continue;
        seenLabels.add(dedupeKey);
        deduped.push({
          key: prop.id || prop.code || `${prop.title}_${idx}`,
          prop,
          displayLabel,
        });
      }
      return deduped;
    }, [items]);

    useLayoutEffect(() => {
      if (normalizedItems.length === 0) {
        setVisibleCount(0);
        return;
      }

      const recompute = () => {
        const rowEl = rowRef.current;
        const labelEl = labelRef.current;
        const measureEl = measureRef.current;
        if (!rowEl || !labelEl || !measureEl) return;

        const rowWidth = rowEl.clientWidth;
        if (rowWidth <= 0) return;

        const labelWidth = labelEl.offsetWidth;
        const available = rowWidth - labelWidth - GAP_PX;

        const tagEls = measureEl.querySelectorAll<HTMLElement>("[data-measure-tag]");
        const tagWidths = Array.from(tagEls).map((el) => el.offsetWidth + 1);
        if (tagWidths.length !== normalizedItems.length) return;

        // If only 1 item, always show it (never hide a single item behind "+1")
        if (normalizedItems.length === 1) {
          setVisibleCount(1);
          return;
        }

        // Check if all tags fit completely on one row
        let totalAll = 0;
        for (let i = 0; i < tagWidths.length; i += 1) {
          totalAll += tagWidths[i] + (i > 0 ? GAP_PX : 0);
        }
        if (totalAll + SAFETY_BUFFER_PX <= available) {
          setVisibleCount(normalizedItems.length);
          return;
        }

        const singleOverflowEl = measureEl.querySelector<HTMLElement>(
          "[data-measure-overflow='single']"
        );
        const doubleOverflowEl = measureEl.querySelector<HTMLElement>(
          "[data-measure-overflow='double']"
        );
        const tripleOverflowEl = measureEl.querySelector<HTMLElement>(
          "[data-measure-overflow='triple']"
        );
        const singleOverflowW = singleOverflowEl ? singleOverflowEl.offsetWidth + 1 : 28;
        const doubleOverflowW = doubleOverflowEl ? doubleOverflowEl.offsetWidth + 1 : 34;
        const tripleOverflowW = tripleOverflowEl ? tripleOverflowEl.offsetWidth + 1 : 40;

        // Prefix sums of tag widths including inter-tag gaps
        const prefixWidths: number[] = new Array(tagWidths.length + 1).fill(0);
        for (let i = 0; i < tagWidths.length; i += 1) {
          prefixWidths[i + 1] = prefixWidths[i] + tagWidths[i] + (i > 0 ? GAP_PX : 0);
        }

        let nextVisible = 0;
        for (let count = normalizedItems.length - 1; count >= 0; count -= 1) {
          const hidden = normalizedItems.length - count;
          const overflowW =
            hidden >= 100
              ? tripleOverflowW
              : hidden >= 10
                ? doubleOverflowW
                : singleOverflowW;
          const needed =
            (count === 0 ? overflowW : prefixWidths[count] + GAP_PX + overflowW) +
            SAFETY_BUFFER_PX;
          if (needed <= available) {
            nextVisible = count;
            break;
          }
        }

        setVisibleCount(nextVisible);
      };

      recompute();

      let observer: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined" && rowRef.current) {
        observer = new ResizeObserver(() => recompute());
        observer.observe(rowRef.current);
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
    }, [normalizedItems]);

    const clampedVisible = Math.max(0, Math.min(visibleCount, normalizedItems.length));
    const visibleItems = normalizedItems.slice(0, clampedVisible);
    const hiddenItems = normalizedItems.slice(clampedVisible);
    const hiddenCount = normalizedItems.length - visibleItems.length;
    const hiddenTooltip =
      hiddenCount > 0
        ? hiddenItems
            .map((item) =>
              item.prop.title && item.prop.title !== item.displayLabel
                ? `${item.displayLabel} — ${item.prop.title}`
                : item.displayLabel
            )
            .join("\n")
        : undefined;

    return (
      <div
        ref={rowRef}
        className="relative flex flex-nowrap items-center gap-1.5 min-w-0 overflow-hidden"
      >
        <span
          ref={labelRef}
          className="text-[11px] font-normal text-[#051D35] shrink-0 whitespace-nowrap"
        >
          {label}
        </span>

        {normalizedItems.length === 0 ? (
          <span className="text-[11px] text-gray-400 font-normal">-</span>
        ) : (
          <>
            {visibleItems.map(({ key, prop, displayLabel }) => (
              <button
                key={key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onItemClick) {
                    onItemClick(prop);
                  } else {
                    onFallbackClick?.();
                  }
                }}
                title={
                  prop.title && prop.title !== displayLabel
                    ? `${displayLabel} — ${prop.title}`
                    : displayLabel
                }
                className="table-id-badge shrink-0 hover:border-gray-300 hover:text-[#051D35] transition-colors cursor-pointer"
              >
                <Building2 size={11} className="text-gray-400 shrink-0" />
                <span>{displayLabel}</span>
              </button>
            ))}

            {hiddenCount > 0 && (
              <span
                className="table-id-badge shrink-0"
                title={hiddenTooltip}
                aria-label={`Încă ${hiddenCount} proprietăți ascunse`}
              >
                +{hiddenCount}
              </span>
            )}

            {/* Offscreen mirror using transform-safe absolute w-max & identical button box model */}
            <div
              ref={measureRef}
              aria-hidden="true"
              className="invisible pointer-events-none select-none absolute top-0 left-0 w-max flex flex-nowrap items-center gap-1.5 whitespace-nowrap"
            >
              {normalizedItems.map(({ key, displayLabel }) => (
                <button
                  key={key}
                  type="button"
                  tabIndex={-1}
                  data-measure-tag="true"
                  className="table-id-badge shrink-0"
                >
                  <Building2 size={11} className="text-gray-400 shrink-0" />
                  <span>{displayLabel}</span>
                </button>
              ))}
              <span data-measure-overflow="single" className="table-id-badge shrink-0">
                +9
              </span>
              <span data-measure-overflow="double" className="table-id-badge shrink-0">
                +99
              </span>
              <span data-measure-overflow="triple" className="table-id-badge shrink-0">
                +999
              </span>
            </div>
          </>
        )}
      </div>
    );
  }
);

MolSingleRowPropertyTags.displayName = "MolSingleRowPropertyTags";
