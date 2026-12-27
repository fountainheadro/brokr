import React from "react";
import {
  MATCHING_ROUNDS,
  type MatchingRound,
  type MatchingScope,
} from "../../../core/matching/typ_matching";
import type {
  MatchingRoundStats,
  MatchingSectionRowView,
} from "../../../hooks/useMatchingBuilderState";
import { MolMatchingRoundHeader } from "../../molecules/matching/mol_matching-round-header";
import { MolMatchingAttributeItem } from "../../molecules/matching/mol_matching-attribute-item";

export type MatchingCellDropState = "idle" | "valid" | "hover" | "invalid" | "invalid-hover";

export interface OrgMatchingBuilderBoardProps {
  scope: MatchingScope;
  sectionRows: readonly MatchingSectionRowView[];
  roundStats: Record<MatchingRound, MatchingRoundStats>;
  isFiltered: boolean;
  onResetFilters: () => void;
  onToggleEliminatory: (attributeId: string, nextValue: boolean) => void;
  /** Phase 4 pointer drag-and-drop hooks. */
  onAttributePointerDragStart?: (
    event: React.PointerEvent<HTMLDivElement>,
    attributeId: string,
    sectionId: string,
    round: MatchingRound
  ) => void;
  draggingAttributeId?: string | null;
  getCellDropState?: (sectionId: string, round: MatchingRound) => MatchingCellDropState;
  isLoading?: boolean;
  disabled?: boolean;
}

const DROP_STATE_CELL_STYLES: Record<MatchingCellDropState, string> = {
  idle: "bg-white",
  valid: "bg-emerald-50/35 ring-1 ring-inset ring-emerald-300/80",
  hover: "bg-emerald-50/85 ring-2 ring-inset ring-emerald-500",
  invalid: "bg-gray-50/90 opacity-55",
  "invalid-hover": "bg-rose-50/70 ring-2 ring-inset ring-rose-300 opacity-75 cursor-not-allowed",
};

export const OrgMatchingBuilderBoard: React.FC<OrgMatchingBuilderBoardProps> = React.memo(
  ({
    scope,
    sectionRows,
    roundStats,
    isFiltered,
    onResetFilters,
    onToggleEliminatory,
    onAttributePointerDragStart,
    draggingAttributeId = null,
    getCellDropState,
    isLoading = false,
    disabled = false,
  }) => {
    const visibleRows = isFiltered
      ? sectionRows.filter((row) => row.totalMatchingFilter > 0)
      : sectionRows;

    if (isLoading) {
      return (
        <div className="flex-1 min-h-[420px] bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col">
          <div className="grid grid-cols-4 divide-x divide-gray-200 border-b border-gray-200 bg-gray-50">
            {MATCHING_ROUNDS.map((round) => (
              <div key={round} className="px-3.5 py-3 space-y-2">
                <div className="h-4 w-24 rounded bg-gray-200 animate-pulse" />
                <div className="h-3 w-36 rounded bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
          <div className="p-4 grid grid-cols-4 gap-3 flex-1">
            {MATCHING_ROUNDS.map((round) => (
              <div key={round} className="space-y-2.5">
                <div className="h-16 rounded-lg bg-gray-100 animate-pulse" />
                <div className="h-16 rounded-lg bg-gray-100 animate-pulse" />
                <div className="h-16 rounded-lg bg-gray-100 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div
        data-matching-builder-board={scope}
        className={`flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col ${
          draggingAttributeId ? "select-none" : ""
        }`}
      >
        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
          <div className="min-w-[980px] min-h-full flex flex-col">
            {/* Sticky 4-Column Round Headers */}
            <div className="sticky top-0 z-20 grid grid-cols-4 divide-x divide-gray-200 shadow-2xs">
              {MATCHING_ROUNDS.map((round) => (
                <MolMatchingRoundHeader
                  key={`${scope}_round_hdr_${round}`}
                  round={round}
                  stats={roundStats[round]}
                />
              ))}
            </div>

            {/* Horizontally Aligned Section Rows across all 4 Rounds */}
            {visibleRows.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center">
                <p className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
                  Niciun atribut nu corespunde filtrelor curente
                </p>
                <p className="text-[13px] sm:text-xs text-gray-500 mt-1 max-w-md">
                  Ajustează termenul de căutare sau schimbă filtrul de statut pentru a vizualiza
                  toate secțiunile și atributele din cele 4 runde.
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-4 h-[44px] sm:h-8 px-3.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-xs font-medium text-brand-navy transition-colors cursor-pointer"
                >
                  Resetează filtrele
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-200 flex-1 flex flex-col">
                {visibleRows.map((row) => (
                  <section
                    key={row.section.id}
                    data-matching-section-row={row.section.id}
                    aria-label={row.section.label}
                    className="grid grid-cols-4 divide-x divide-gray-200 items-stretch"
                  >
                    {MATCHING_ROUNDS.map((round) => {
                      const items = row.cells[round];
                      const dropState: MatchingCellDropState = getCellDropState
                        ? getCellDropState(row.section.id, round)
                        : "idle";

                      return (
                        <div
                          key={`${row.section.id}_r${round}`}
                          data-matching-drop-cell={`${row.section.id}:${round}`}
                          data-matching-section-id={row.section.id}
                          data-matching-round={round}
                          className={`p-3 flex flex-col transition-colors ${DROP_STATE_CELL_STYLES[dropState]}`}
                        >
                          {/* Aligned Section Header inside every Round Column */}
                          <div className="mb-2.5 pb-1.5 border-b border-gray-100 flex items-baseline justify-between gap-2 select-none">
                            <div className="min-w-0">
                              <h4 className="text-[14px] sm:text-[11.5px] font-semibold text-brand-navy truncate">
                                {row.section.label}
                              </h4>
                              {row.categoryLabel && (
                                <p className="text-[12px] sm:text-[10px] text-gray-400 truncate mt-0.5">
                                  {row.categoryLabel}
                                </p>
                              )}
                            </div>
                            <span className="text-[13px] sm:text-[10.5px] text-gray-400 tabular-nums shrink-0">
                              {items.length}
                            </span>
                          </div>

                          {/* Attribute List or Empty Aligned Drop Slot */}
                          {items.length > 0 ? (
                            <div className="space-y-2 flex-1 flex flex-col">
                              {items.map(({ definition, rule }) => (
                                <MolMatchingAttributeItem
                                  key={definition.id}
                                  definition={definition}
                                  rule={rule}
                                  onToggleEliminatory={onToggleEliminatory}
                                  onPointerDragStart={onAttributePointerDragStart}
                                  isDragging={draggingAttributeId === definition.id}
                                  disabled={disabled}
                                />
                              ))}
                              {dropState === "hover" && (
                                <div className="mt-auto pt-1">
                                  <div className="rounded-lg border border-dashed border-emerald-500 bg-emerald-50/80 px-2.5 py-2 text-center text-[13px] sm:text-[11px] font-medium text-emerald-800">
                                    Plasează aici (Runda {round})
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              className={`flex-1 min-h-[58px] rounded-lg border border-dashed flex items-center justify-center px-2.5 py-3 text-center transition-colors ${
                                dropState === "hover"
                                  ? "border-emerald-500 bg-emerald-50/80 text-emerald-800 font-medium"
                                  : dropState === "valid"
                                  ? "border-emerald-300 bg-emerald-50/25 text-emerald-700"
                                  : dropState === "invalid-hover"
                                  ? "border-rose-300 bg-rose-50/60 text-rose-700"
                                  : "border-gray-200 bg-gray-50/50 text-gray-400"
                              }`}
                            >
                              <span className="text-[13px] sm:text-[11px] leading-snug">
                                {dropState === "hover"
                                  ? `Plasează atributul aici (Runda ${round})`
                                  : dropState === "valid"
                                  ? "Zonă compatibilă"
                                  : dropState === "invalid-hover"
                                  ? "Secțiune diferită"
                                  : "Niciun atribut"}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);

OrgMatchingBuilderBoard.displayName = "OrgMatchingBuilderBoard";
