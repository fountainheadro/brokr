import React from "react";
import { GripVertical } from "lucide-react";
import type {
  MatchingAttributeDefinition,
  MatchingAttributeRule,
  MatchingComparisonOperator,
} from "../../../core/matching/typ_matching";

export interface MolMatchingAttributeItemProps {
  definition: MatchingAttributeDefinition;
  rule: MatchingAttributeRule;
  onToggleEliminatory: (attributeId: string, nextValue: boolean) => void;
  /** Optional Phase 4 pointer-drag hook; unused in Phase 3 static builder UI. */
  onPointerDragStart?: (
    event: React.PointerEvent<HTMLDivElement>,
    attributeId: string,
    sectionId: string,
    round: MatchingAttributeRule["round"]
  ) => void;
  isDragging?: boolean;
  disabled?: boolean;
}

const OPERATOR_LABELS: Record<MatchingComparisonOperator, string> = {
  eq: "Egalitate exactă",
  eq_norm: "Potrivire exactă",
  lte: "Maxim (≤)",
  gte: "Minim (≥)",
  range: "Interval min–max",
  or_intersect: "Multi-select (OR)",
  boolean_eq: "Da / Nu",
  tenant_profile_compat: "Compatibilitate profil",
  tenant_pets_compat: "Compatibilitate animale",
  tenant_smokers_compat: "Compatibilitate fumători",
  sale_acquisition_compat: "Modalitate achiziție",
};

export const MolMatchingAttributeItem: React.FC<MolMatchingAttributeItemProps> = React.memo(
  ({
    definition,
    rule,
    onToggleEliminatory,
    onPointerDragStart,
    isDragging = false,
    disabled = false,
  }) => {
    const checkboxId = `matching-elim-${definition.id}`;
    const isElim = rule.isEliminatory;
    const operatorLabel = OPERATOR_LABELS[definition.operator] || "Comparare standard";

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!onPointerDragStart || disabled) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-drag="true"], input, label, button')) return;
      onPointerDragStart(e, definition.id, rule.sectionId, rule.round);
    };

    return (
      <div
        data-matching-attr-id={definition.id}
        data-matching-section-id={rule.sectionId}
        data-matching-round={rule.round}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        className={`group rounded-lg border px-2.5 py-2 transition-colors select-none ${
          isElim
            ? "bg-rose-50/45 border-rose-200/90 hover:border-rose-300"
            : "bg-white border-gray-200 hover:border-gray-300"
        } ${onPointerDragStart && !disabled ? "cursor-grab active:cursor-grabbing touch-none" : ""} ${
          isDragging ? "opacity-40" : ""
        }`}
      >
        <div className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className="mt-0.5 text-gray-300 group-hover:text-gray-400 transition-colors shrink-0"
          >
            <GripVertical size={13} />
          </span>

          <div className="min-w-0 flex-1">
            <div className="text-[14px] sm:text-[12px] font-medium text-brand-navy leading-snug break-words">
              {definition.label}
            </div>
            <div className="mt-0.5 text-[13px] sm:text-[10.5px] text-gray-500 leading-tight truncate">
              {operatorLabel}
            </div>
          </div>
        </div>

        <div className="mt-2 pt-1.5 border-t border-gray-200/60 flex items-center justify-between gap-2">
          <label
            htmlFor={checkboxId}
            data-no-drag="true"
            className={`inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] select-none ${
              disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={isElim}
              disabled={disabled}
              onChange={(e) => onToggleEliminatory(definition.id, e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-brand-navy cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
            />
            <span className={isElim ? "font-semibold text-rose-700" : "font-normal text-gray-600"}>
              Eliminatoriu
            </span>
          </label>

          <span
            className={`text-[13px] sm:text-[10.5px] whitespace-nowrap shrink-0 ${
              isElim ? "font-medium text-rose-700" : "text-gray-400"
            }`}
          >
            {isElim ? "Obligatoriu" : "Preferențial"}
          </span>
        </div>
      </div>
    );
  }
);

MolMatchingAttributeItem.displayName = "MolMatchingAttributeItem";
