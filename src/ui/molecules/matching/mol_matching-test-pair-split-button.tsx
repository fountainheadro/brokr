import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import {
  MATCHING_SCORE_BANDS,
  type MatchingScoreBandId,
} from "../../../core/matching/cfg_matching-score-colors";

export interface MolMatchingTestPairSplitButtonProps {
  txLabel: string;
  isCreating: boolean;
  disabled?: boolean;
  onCreateTestPair: (bandId: MatchingScoreBandId) => void;
}

/**
 * Split button for creating test Matching pairs at a chosen score threshold band
 * matching the 10-band color scale (90–100% down to 1–9%).
 */
export const MolMatchingTestPairSplitButton: React.FC<MolMatchingTestPairSplitButtonProps> =
  React.memo(({ txLabel, isCreating, disabled = false, onCreateTestPair }) => {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (!isOpen) return;
      const handleOutsideClick = (event: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(event.target as Node)
        ) {
          setIsOpen(false);
        }
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setIsOpen(false);
        }
      };
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleOutsideClick);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isOpen]);

    const isDisabled = isCreating || disabled;

    const handleSelectBand = (bandId: MatchingScoreBandId) => {
      setIsOpen(false);
      onCreateTestPair(bandId);
    };

    return (
      <div ref={containerRef} className="relative inline-flex items-stretch shrink-0">
        <div className="inline-flex items-stretch h-[40px] sm:h-7 rounded-lg border border-gray-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => handleSelectBand("90-100")}
            disabled={isDisabled}
            className="h-full px-2.5 text-[14px] sm:text-[11.5px] font-medium text-brand-navy hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            title={`Creează pereche test (${txLabel}) cu rată de potrivire 90–100%`}
          >
            <Plus size={12} className="text-brand-gold shrink-0" />
            <span>{isCreating ? "Se creează..." : "Pereche test"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            disabled={isDisabled}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            aria-label="Alege pragul ratei de potrivire pentru perechea test"
            title="Alege pragul ratei de potrivire"
            className="h-full px-1.5 border-l border-gray-200 text-gray-500 hover:text-brand-navy hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronDown
              size={12}
              className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
            />
          </button>
        </div>

        {isOpen && (
          <div
            role="menu"
            aria-label="Selectează rata de potrivire"
            className="absolute right-0 top-full mt-1.5 z-50 w-52 rounded-xl border border-gray-200 bg-white shadow-lg py-1.5 overflow-hidden"
          >
            <div className="px-3 py-1 border-b border-gray-100 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              Rată de potrivire ({txLabel})
            </div>
            <div className="py-1 max-h-80 overflow-y-auto custom-scrollbar">
              {MATCHING_SCORE_BANDS.map((band) => (
                <button
                  key={band.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectBand(band.id)}
                  className="w-full px-3 py-1.5 text-left hover:bg-gray-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 border ${band.badgeClass}`}
                      aria-hidden="true"
                    />
                    <span className="text-[14px] sm:text-[11.5px] font-semibold text-brand-navy tabular-nums">
                      {band.label}
                    </span>
                  </span>
                  <span className="text-[13px] sm:text-[10.5px] text-gray-500 truncate">
                    {band.shortDescription}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  });

MolMatchingTestPairSplitButton.displayName = "MolMatchingTestPairSplitButton";
