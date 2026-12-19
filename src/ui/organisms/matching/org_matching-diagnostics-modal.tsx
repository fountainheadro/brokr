import React, { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import type {
  MatchingDiagnosticsPayload,
  MatchingScope,
} from "../../../core/matching/typ_matching";
import { matchingWorkspaceService } from "../../../services/matchingWorkspaceService";
import { isAbortError } from "../../../lib/apiAuth";
import { OrgModalBase } from "../common/org_modal-base";

function formatMatchingDisplayValue(value: unknown): string {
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

export interface OrgMatchingDiagnosticsModalProps {
  isOpen: boolean;
  scope: MatchingScope;
  cerereId: string | null;
  cerereLabel?: string;
  tenantId?: string;
  onClose: () => void;
  onOpenRecord?: (recordId: string) => void;
}

/**
 * Audit & diagnostics modal showing properties eliminated during Rounds 1–4 for a selected Cerere.
 * Strictly separated from eligible workspace tabs per Matching Engine rules.
 */
export const OrgMatchingDiagnosticsModal: React.FC<OrgMatchingDiagnosticsModalProps> = ({
  isOpen,
  scope,
  cerereId,
  cerereLabel,
  tenantId,
  onClose,
  onOpenRecord,
}) => {
  const [payload, setPayload] = useState<MatchingDiagnosticsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedPropertyId, setExpandedPropertyId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!isOpen || !cerereId) return;
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setExpandedPropertyId(null);

    matchingWorkspaceService
      .fetchDiagnostics(scope, cerereId, { tenantId, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setPayload(data);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Nu am putut încărca diagnosticul.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, scope, cerereId, tenantId, reloadTick]);

  return (
    <OrgModalBase
      isOpen={isOpen && Boolean(cerereId)}
      onClose={onClose}
      size="xl"
      title={`Diagnostic eliminări — ${payload?.cerere.code || cerereLabel || "Cerere"}`}
      subtitle={
        payload
          ? `${payload.eligible.length} eligibile · ${payload.eliminated.length} eliminate din ${payload.totalEvaluated} proprietăți evaluate (Config v${payload.configVersion})`
          : "Proprietățile eliminate nu apar în rezultatele eligibile și sunt afișate doar pentru audit."
      }
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-4 rounded-lg bg-brand-navy text-white text-xs font-medium hover:bg-brand-navy-hover transition-colors cursor-pointer"
        >
          Închide
        </button>
      }
    >
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-gray-500">
          <RefreshCw size={18} className="animate-spin text-brand-gold" />
          <span>Se încarcă diagnosticul evaluării...</span>
        </div>
      ) : error ? (
        <div className="py-8 text-center space-y-3">
          <p className="text-rose-700 font-medium">{error}</p>
          <button
            type="button"
            onClick={() => setReloadTick((prev) => prev + 1)}
            className="h-8 px-3 rounded-lg border border-gray-300 text-xs font-medium text-brand-navy hover:bg-gray-50 cursor-pointer"
          >
            Reîncearcă
          </button>
        </div>
      ) : !payload || payload.eliminated.length === 0 ? (
        <div className="py-10 text-center text-gray-500">
          Nu există proprietăți eliminate pentru această cerere.
        </div>
      ) : (
        <div className="space-y-2.5">
          {payload.eliminated.map(({ property, evaluation }) => {
            const isExpanded = expandedPropertyId === property.id;
            const elimRound = evaluation.eliminatedInRound;
            const failedEliminatory = elimRound
              ? evaluation.rounds[elimRound].attributeDetails.filter(
                  (attr) => attr.isEliminatory && attr.outcome === "mismatched"
                )
              : [];

            return (
              <div
                key={property.id}
                className="border border-gray-200 rounded-xl bg-white overflow-hidden"
              >
                <div className="px-4 py-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPropertyId((prev) => (prev === property.id ? null : property.id))
                    }
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <span className="mt-0.5 text-gray-400 shrink-0">
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-brand-gold">
                          {property.code}
                        </span>
                        <span className="text-[12.5px] font-semibold text-brand-navy truncate">
                          {property.title}
                        </span>
                        <span className="text-[11px] text-rose-700 font-medium">
                          · Eliminată în Runda {elimRound ?? "—"}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-gray-600 flex items-center gap-1.5">
                        <AlertTriangle size={12} className="text-rose-500 shrink-0" />
                        <span>{evaluation.eliminationReason || "Criteriu eliminatoriu neîndeplinit"}</span>
                      </p>
                    </div>
                  </button>

                  {onOpenRecord && (
                    <button
                      type="button"
                      onClick={() => onOpenRecord(property.id)}
                      className="h-7 px-2.5 rounded-lg border border-gray-200 text-[11px] font-medium text-brand-navy hover:bg-gray-50 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>Deschide</span>
                      <ExternalLink size={11} />
                    </button>
                  )}
                </div>

                {isExpanded && failedEliminatory.length > 0 && (
                  <div className="px-4 pb-3 pt-2 border-t border-gray-100 bg-gray-50/60">
                    <p className="text-[10.5px] uppercase tracking-wider text-gray-500 font-medium mb-2">
                      Atribute eliminatorii neîndeplinite în Runda {elimRound}
                    </p>
                    <div className="space-y-1.5">
                      {failedEliminatory.map((attr) => (
                        <div
                          key={attr.attributeId}
                          className="text-[11.5px] flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-gray-700"
                        >
                          <span className="font-semibold text-brand-navy">
                            {attr.attributeLabel}:
                          </span>
                          <span>
                            Cerere:{" "}
                            <strong className="font-medium">
                              {formatMatchingDisplayValue(attr.cerereValue)}
                            </strong>
                          </span>
                          <span>
                            Proprietate:{" "}
                            <strong className="font-medium">
                              {formatMatchingDisplayValue(attr.propertyValue)}
                            </strong>
                          </span>
                          {attr.mismatchReason && (
                            <span className="text-rose-600">({attr.mismatchReason})</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </OrgModalBase>
  );
};
