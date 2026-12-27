import React from "react";
import { Ban, CheckCircle2, GripVertical, MoveHorizontal } from "lucide-react";
import type { MatchingActiveDragState } from "../../../hooks/useMatchingBuilderDnd";

export interface MolMatchingDragGhostProps {
  activeDrag: MatchingActiveDragState | null;
}

export const MolMatchingDragGhost: React.FC<MolMatchingDragGhostProps> = React.memo(
  ({ activeDrag }) => {
    if (!activeDrag) return null;

    const isSameSection = activeDrag.isOverValidSection && activeDrag.hoveredRound !== null;
    const isMovingToNewRound =
      isSameSection && activeDrag.hoveredRound !== activeDrag.fromRound;
    const isOverDifferentSection =
      activeDrag.hoveredSectionId !== null && activeDrag.hoveredSectionId !== activeDrag.sectionId;

    let statusText = "Trage pe una dintre cele 4 runde ale secțiunii";
    let statusClass = "text-gray-500";
    let borderClass = "border-brand-navy/35";
    let StatusIcon = MoveHorizontal;

    if (isMovingToNewRound) {
      statusText = `Mută în Runda ${activeDrag.hoveredRound}`;
      statusClass = "text-emerald-700 font-semibold";
      borderClass = "border-emerald-500";
      StatusIcon = CheckCircle2;
    } else if (isSameSection && activeDrag.hoveredRound === activeDrag.fromRound) {
      statusText = `Poziția curentă — Runda ${activeDrag.fromRound}`;
      statusClass = "text-gray-600 font-medium";
      borderClass = "border-brand-gold";
      StatusIcon = MoveHorizontal;
    } else if (isOverDifferentSection) {
      statusText = "Secțiune diferită — mutare nepermisă";
      statusClass = "text-rose-700 font-semibold";
      borderClass = "border-rose-400";
      StatusIcon = Ban;
    }

    return (
      <div
        aria-hidden="true"
        style={{
          transform: `translate3d(${activeDrag.clientX + 14}px, ${activeDrag.clientY + 14}px, 0)`,
        }}
        className={`fixed top-0 left-0 z-[1500] pointer-events-none w-[248px] rounded-lg border-2 bg-white/95 backdrop-blur-xs shadow-lg px-3 py-2.5 ${borderClass}`}
      >
        <div className="flex items-start gap-2">
          <GripVertical size={13} className="mt-0.5 text-brand-gold shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy leading-snug truncate">
              {activeDrag.attributeLabel}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[13px] sm:text-[10.5px] text-gray-500">
              <span className="truncate">{activeDrag.sectionLabel}</span>
              <span
                className={
                  activeDrag.isEliminatory ? "font-semibold text-rose-700 shrink-0" : "shrink-0"
                }
              >
                {activeDrag.isEliminatory ? "Eliminatoriu" : "Preferențial"}
              </span>
            </div>
          </div>
        </div>

        <div
          className={`mt-2 pt-1.5 border-t border-gray-100 flex items-center gap-1.5 text-[13px] sm:text-[11px] ${statusClass}`}
        >
          <StatusIcon size={12} className="shrink-0" />
          <span className="truncate">{statusText}</span>
        </div>
      </div>
    );
  }
);

MolMatchingDragGhost.displayName = "MolMatchingDragGhost";
