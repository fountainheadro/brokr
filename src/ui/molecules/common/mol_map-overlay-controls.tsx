import React from "react";
import { Minus, Plus } from "lucide-react";

/**
 * Shared icon size and Tailwind utility classes for all floating map overlay buttons
 * across the application.
 *
 * Dimensions match the secondary items in the main sidebar menu:
 * - Height: 48px on mobile (`h-[48px]`), 36px on desktop (`sm:h-9`)
 * - Typography: 14px on mobile (`text-[14px]`), 12px on desktop (`sm:text-[12px]`)
 * - Icons: 14px Lucide icons (`MAP_CONTROL_ICON_SIZE = 14`)
 *
 * Look & feel matches the Expand Map button:
 * white/95 surface, subtle gray-200 border, shadow-sm, rounded-lg, brand-navy text,
 * hover gray-50 + brand-gold accent.
 */
export const MAP_CONTROL_ICON_SIZE = 14;

const MAP_CONTROL_BASE_CLASS =
  "h-[48px] sm:h-9 rounded-lg border shadow-sm inline-flex items-center justify-center gap-2 font-sans text-[14px] sm:text-[12px] leading-none whitespace-nowrap transition-colors cursor-pointer select-none shrink-0 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed";

export const MAP_CONTROL_DEFAULT_SURFACE =
  "bg-white/95 backdrop-blur-xs border-gray-200/90 text-brand-navy font-medium hover:bg-gray-50 hover:text-brand-gold";

export const MAP_CONTROL_ACTIVE_SURFACE =
  "bg-brand-navy border-brand-navy text-white font-semibold hover:bg-brand-navy-hover";

/** Square icon-only map overlay button (48x48 mobile, 36x36 desktop) */
export const MAP_CONTROL_ICON_BTN_CLASS = `${MAP_CONTROL_BASE_CLASS} w-[48px] sm:w-9 ${MAP_CONTROL_DEFAULT_SURFACE}`;

/** Map overlay button that shows icon-only (square) on mobile and icon + label on desktop (`sm:`) */
export const getMapControlResponsiveBtnClass = (active = false): string =>
  `${MAP_CONTROL_BASE_CLASS} w-[48px] sm:w-auto sm:px-3 ${
    active ? MAP_CONTROL_ACTIVE_SURFACE : MAP_CONTROL_DEFAULT_SURFACE
  }`;

/** Map overlay button that always displays its label (and optional icon) */
export const getMapControlLabeledBtnClass = (active = false): string =>
  `${MAP_CONTROL_BASE_CLASS} px-3.5 sm:px-3 ${
    active ? MAP_CONTROL_ACTIVE_SURFACE : MAP_CONTROL_DEFAULT_SURFACE
  }`;

export interface MolMapZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  className?: string;
}

export const MolMapZoomControls: React.FC<MolMapZoomControlsProps> = React.memo(
  ({ onZoomIn, onZoomOut, className = "top-2.5 left-2.5 z-[400]" }) => {
    const stopMapEvent = (e: React.SyntheticEvent) => {
      e.stopPropagation();
    };

    return (
      <div
        data-map-ui="true"
        onMouseDown={stopMapEvent}
        onDoubleClick={stopMapEvent}
        className={`absolute flex flex-col gap-1.5 pointer-events-auto ${className}`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoomIn();
          }}
          className={MAP_CONTROL_ICON_BTN_CLASS}
          title="Mărește harta"
          aria-label="Mărește harta"
        >
          <Plus size={MAP_CONTROL_ICON_SIZE} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoomOut();
          }}
          className={MAP_CONTROL_ICON_BTN_CLASS}
          title="Micșorează harta"
          aria-label="Micșorează harta"
        >
          <Minus size={MAP_CONTROL_ICON_SIZE} />
        </button>
      </div>
    );
  }
);

MolMapZoomControls.displayName = "MolMapZoomControls";
