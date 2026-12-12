import React, { useState } from "react";
import { Check, Minus, X } from "lucide-react";
import {
  MATCHING_ROUNDS,
  type MatchingAttributeEvaluation,
  type MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";
import { OrgModalBase } from "../common/org_modal-base";

export interface OrgMatchingEvaluationModalProps {
  match: MatchingWorkspaceMatchItem | null;
  onClose: () => void;
}

function formatScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return "N/A";
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export function formatMatchingDisplayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Necompletat";
  if (typeof value === "boolean") return value ? "Da" : "Nu";
  if (typeof value === "number") return value.toLocaleString("ro-RO");
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const clean = value.map((item) => String(item).trim()).filter(Boolean);
    return clean.length > 0 ? clean.join(", ") : "Necompletat";
  }
  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    if ("min" in rec || "max" in rec) {
      const minVal = typeof rec.min === "number" ? rec.min : null;
      const maxVal = typeof rec.max === "number" ? rec.max : null;
      if (minVal !== null && maxVal !== null) {
        return `${minVal.toLocaleString("ro-RO")} – ${maxVal.toLocaleString("ro-RO")}`;
      }
      if (minVal !== null) return `min. ${minVal.toLocaleString("ro-RO")}`;
      if (maxVal !== null) return `max. ${maxVal.toLocaleString("ro-RO")}`;
      return "Necompletat";
    }
    if ("accepted" in rec || "excluded" in rec) {
      const accepted = Array.isArray(rec.accepted) ? rec.accepted.filter(Boolean) : [];
      const excluded = Array.isArray(rec.excluded) ? rec.excluded.filter(Boolean) : [];
      const parts: string[] = [];
      if (accepted.length > 0) parts.push(`Acceptă: ${accepted.join(", ")}`);
      if (excluded.length > 0) parts.push(`Exclude: ${excluded.join(", ")}`);
      return parts.length > 0 ? parts.join(" · ") : "Necompletat";
    }
  }
  return String(value);
}

function renderOutcomeCell(attr: MatchingAttributeEvaluation): React.ReactNode {
  if (attr.outcome === "matched") {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
        <Check size={13} />
        Potrivit
      </span>
    );
  }
  if (attr.outcome === "mismatched") {
    return (
      <div className="space-y-0.5">
        <span className="inline-flex items-center gap-1 font-medium text-rose-700">
          <X size={13} />
          Nepotrivit
        </span>
        {attr.mismatchReason && (
          <p className="text-[11px] text-rose-600/90 leading-snug">{attr.mismatchReason}</p>
        )}
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-gray-400">
      <Minus size={12} />
      Ignorat (necompletat)
    </span>
  );
}

/**
 * Detailed 4-round evaluation audit modal for an eligible Matching pair.
 * Shows exact round scores, overall score, and attribute-by-attribute comparison.
 */
export const OrgMatchingEvaluationModal: React.FC<OrgMatchingEvaluationModalProps> = ({
  match,
  onClose,
}) => {
  const [onlyFilled, setOnlyFilled] = useState(true);

  if (!match) return null;

  const { cerere, property, evaluation } = match;

  return (
    <OrgModalBase
      isOpen={Boolean(match)}
      onClose={onClose}
      size="xl"
      title={`Evaluare Matching — ${property.code} ↔ ${cerere.code}`}
      subtitle={`${property.title} · Cerere ${cerere.clientName || cerere.title}`}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-4 rounded-lg bg-[#051D35] text-white text-xs font-medium hover:bg-[#0b2a4a] transition-colors cursor-pointer"
        >
          Închide
        </button>
      }
    >
      <div className="space-y-5">
        {/* Top Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-200">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-gray-500">Scor general</p>
              <p className="text-xl font-bold text-[#051D35] tabular-nums">
                {formatScore(evaluation.overallScore)}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-gray-500">
                Atribute potrivite
              </p>
              <p className="text-sm font-semibold text-[#051D35] tabular-nums">
                {evaluation.totalMatchedAttributes} din {evaluation.totalFilledAttributes} completate
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-gray-500">Status</p>
              <p className="text-sm font-semibold text-emerald-700">Eligibilă (toate 4 rundele)</p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyFilled}
              onChange={(e) => setOnlyFilled(e.target.checked)}
              className="rounded border-gray-300 text-[#051D35] focus:ring-[#BE9662]"
            />
            <span>Afișează doar atributele completate în cerere</span>
          </label>
        </div>

        {/* 4 Sequential Rounds */}
        <div className="space-y-4">
          {MATCHING_ROUNDS.map((round) => {
            const roundEval = evaluation.rounds[round];
            const visibleAttrs = onlyFilled
              ? roundEval.attributeDetails.filter((attr) => attr.outcome !== "skipped")
              : roundEval.attributeDetails;

            return (
              <section
                key={round}
                className="border border-gray-200 rounded-xl overflow-hidden bg-white"
              >
                <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h4 className="font-title text-[12.5px] font-semibold text-[#051D35]">
                      Runda {round}
                    </h4>
                    <span className="text-[11px] text-gray-500 tabular-nums">
                      {roundEval.matchedCount}/{roundEval.filledCount} potrivite
                    </span>
                  </div>
                  <span className="text-[12.5px] font-semibold text-[#051D35] tabular-nums">
                    Scor: {formatScore(roundEval.score)}
                  </span>
                </div>

                {visibleAttrs.length === 0 ? (
                  <p className="px-4 py-3 text-[11.5px] text-gray-500">
                    Niciun atribut completat în cerere pentru Runda {round} (scor N/A).
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-gray-100 text-[10.5px] uppercase tracking-wider text-gray-500">
                          <th className="py-2 px-4 font-medium">Atribut</th>
                          <th className="py-2 px-3 font-medium">Regulă</th>
                          <th className="py-2 px-3 font-medium">Cerere</th>
                          <th className="py-2 px-3 font-medium">Proprietate</th>
                          <th className="py-2 px-4 font-medium">Rezultat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-[11.5px]">
                        {visibleAttrs.map((attr) => (
                          <tr key={attr.attributeId} className="align-top">
                            <td className="py-2 px-4 font-medium text-[#051D35]">
                              {attr.attributeLabel}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap text-gray-600">
                              {attr.isEliminatory ? (
                                <span className="font-semibold text-[#051D35]">Eliminatoriu</span>
                              ) : (
                                <span>Preferențial</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-gray-700">
                              {formatMatchingDisplayValue(attr.cerereValue)}
                            </td>
                            <td className="py-2 px-3 text-gray-700">
                              {formatMatchingDisplayValue(attr.propertyValue)}
                            </td>
                            <td className="py-2 px-4">{renderOutcomeCell(attr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </OrgModalBase>
  );
};
