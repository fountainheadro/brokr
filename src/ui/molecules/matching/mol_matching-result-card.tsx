import React, { useState } from "react";
import {
  Building2,
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  Eye,
  RotateCcw,
  Send,
  UserRound,
  XCircle,
} from "lucide-react";
import {
  MATCHING_ROUNDS,
  type MatchingWorkflowStatus,
  type MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";

export interface MolMatchingResultCardProps {
  match: MatchingWorkspaceMatchItem;
  isUpdating: boolean;
  onChangeStatus: (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => void;
  onInspectEvaluation: (match: MatchingWorkspaceMatchItem) => void;
  onOpenRecord?: (recordId: string) => void;
}

function formatScore(score: number | null): string {
  if (score === null || Number.isNaN(score)) return "N/A";
  const rounded = Math.round(score * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function getScoreToneClass(score: number | null): string {
  if (score === null) return "text-gray-500";
  if (score >= 85) return "text-emerald-700";
  if (score >= 65) return "text-[#051D35]";
  return "text-amber-700";
}

function isSafeImageSrc(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  return /^https?:\/\//i.test(trimmed);
}

/**
 * Clean, single-elevation result card for an eligible Matching pair (Property ↔ Cerere).
 * Displays Overall Score, 4-round breakdown, clickable CRM record links, and direct status transitions.
 */
export const MolMatchingResultCard: React.FC<MolMatchingResultCardProps> = React.memo(
  ({ match, isUpdating, onChangeStatus, onInspectEvaluation, onOpenRecord }) => {
    const [imageError, setImageError] = useState(false);
    const { property, cerere, evaluation, workflowStatus } = match;

    const propertyMeta = [
      property.price,
      property.zone,
      property.rooms,
      property.usefulArea,
      property.floor,
    ].filter((part) => Boolean(part && part.trim()));

    const cerereMeta = [cerere.clientName, cerere.price, cerere.zone, cerere.rooms].filter((part) =>
      Boolean(part && part.trim())
    );

    const hasThumb = Boolean(property.coverThumbUrl && isSafeImageSrc(property.coverThumbUrl) && !imageError);

    return (
      <article className="bg-white border border-gray-200 rounded-xl px-4 py-3.5 hover:border-gray-300 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          {/* Property Thumbnail + Core Details */}
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpenRecord?.(property.id)}
              disabled={!onOpenRecord}
              className="w-20 h-16 rounded-lg overflow-hidden bg-gray-100 border border-gray-200 shrink-0 flex items-center justify-center text-gray-400 cursor-pointer disabled:cursor-default focus:outline-none focus:ring-2 focus:ring-[#BE9662]/40"
              title="Deschide fișa proprietății"
            >
              {hasThumb ? (
                <img
                  src={property.coverThumbUrl}
                  alt={property.title || property.code}
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Building2 size={20} className="text-gray-400" />
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(property.id)}
                  disabled={!onOpenRecord}
                  className="text-[13px] font-semibold text-[#051D35] hover:text-[#BE9662] transition-colors truncate text-left inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-default"
                >
                  <span className="font-mono text-[11px] font-semibold text-[#BE9662] shrink-0">
                    {property.code}
                  </span>
                  <span className="truncate">{property.title}</span>
                  {onOpenRecord && <ExternalLink size={12} className="shrink-0 opacity-60" />}
                </button>
              </div>

              {propertyMeta.length > 0 && (
                <p className="text-[12px] text-gray-600 truncate tabular-nums">
                  {propertyMeta.join(" · ")}
                </p>
              )}

              <div className="flex items-center gap-1.5 text-[11.5px] text-gray-500 min-w-0 pt-0.5">
                <UserRound size={12} className="text-gray-400 shrink-0" />
                <span className="shrink-0">Cerere:</span>
                <button
                  type="button"
                  onClick={() => onOpenRecord?.(cerere.id)}
                  disabled={!onOpenRecord}
                  className="font-medium text-[#051D35] hover:text-[#BE9662] transition-colors truncate text-left cursor-pointer disabled:cursor-default"
                >
                  <span className="font-mono text-[11px] mr-1">{cerere.code}</span>
                  {cerereMeta.length > 0 ? `— ${cerereMeta.join(" · ")}` : cerere.title}
                </button>
              </div>
            </div>
          </div>

          {/* Score + 4-Round Breakdown */}
          <div className="flex items-center justify-between lg:justify-end gap-5 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-gray-100 shrink-0">
            <div className="text-left lg:text-right">
              <div className="flex items-baseline lg:justify-end gap-2">
                <span
                  className={`text-[20px] font-bold tracking-tight tabular-nums leading-none ${getScoreToneClass(
                    evaluation.overallScore
                  )}`}
                >
                  {formatScore(evaluation.overallScore)}
                </span>
                <span className="text-[11px] text-gray-500 tabular-nums">
                  {evaluation.totalMatchedAttributes}/{evaluation.totalFilledAttributes} atribute
                </span>
              </div>

              <div className="mt-1 flex items-center gap-2 text-[11px] text-gray-500 tabular-nums">
                {MATCHING_ROUNDS.map((round) => {
                  const roundEval = evaluation.rounds[round];
                  return (
                    <span key={round} title={`Runda ${round}`}>
                      R{round}:{" "}
                      <strong className="font-medium text-[#051D35]">
                        {formatScore(roundEval?.score ?? null)}
                      </strong>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Workflow Actions */}
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              <button
                type="button"
                onClick={() => onInspectEvaluation(match)}
                className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-[11.5px] font-medium text-[#051D35] hover:bg-gray-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                title="Vezi detaliile evaluării pe runde și atribute"
              >
                <Eye size={13} className="text-gray-500" />
                <span>Detalii</span>
              </button>

              {workflowStatus !== "Propuse" && (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onChangeStatus(match, "Propuse")}
                  className="h-8 px-2.5 rounded-lg bg-[#051D35] text-white text-[11.5px] font-medium hover:bg-[#0b2a4a] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send size={12} />
                  <span>Propune</span>
                </button>
              )}

              {workflowStatus !== "Vizionare" && (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onChangeStatus(match, "Vizionare")}
                  className="h-8 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-800 text-[11.5px] font-medium hover:bg-emerald-100/70 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CalendarCheck size={12} />
                  <span>Vizionare</span>
                </button>
              )}

              {workflowStatus !== "Respinse" ? (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onChangeStatus(match, "Respinse")}
                  className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-gray-600 text-[11.5px] font-medium hover:border-rose-200 hover:text-rose-700 hover:bg-rose-50/50 disabled:opacity-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  title="Mută la Respinse"
                >
                  <XCircle size={12} />
                  <span>Respinge</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => onChangeStatus(match, "Noi")}
                  className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-[#051D35] text-[11.5px] font-medium hover:bg-gray-50 disabled:opacity-50 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  title="Readuce potrivirea în tab-ul Noi"
                >
                  <RotateCcw size={12} />
                  <span>La Noi</span>
                </button>
              )}

              {workflowStatus === "Propuse" && (
                <span className="sr-only">
                  <CheckCircle2 size={12} /> Status curent: Propuse
                </span>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }
);

MolMatchingResultCard.displayName = "MolMatchingResultCard";
