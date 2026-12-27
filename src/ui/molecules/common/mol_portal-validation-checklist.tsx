import React from "react";
import { AlertCircle, AlertTriangle, ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";
import { resolvePortalFieldTarget } from "../../../core/portals/cfg_portal-field-targets";

export interface MolPortalValidationChecklistProps {
  issues: PortalValidationIssue[];
  providerName?: string;
  compact?: boolean;
  className?: string;
  onFixIssue?: (issue: PortalValidationIssue) => void;
}

export const MolPortalValidationChecklist: React.FC<MolPortalValidationChecklistProps> = ({
  issues,
  providerName,
  compact = false,
  className = "",
  onFixIssue,
}) => {
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  if (errors.length === 0 && warnings.length === 0) {
    return (
      <div
        className={`flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[12px] sm:text-xs text-emerald-800 ${className}`}
      >
        <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
        <span>
          Proprietatea îndeplinește toate cerințele obligatorii
          {providerName ? ` pentru ${providerName}` : ""}.
        </span>
      </div>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      {errors.map((issue) => {
        const target = onFixIssue ? resolvePortalFieldTarget(issue.field) : null;
        return (
          <div
            key={`${issue.field}:${issue.code}:${issue.message}`}
            className={`flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50/70 ${
              compact ? "px-2.5 py-1.5" : "px-3 py-2"
            } text-[12px] sm:text-xs text-red-800`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-600" />
              <div className="min-w-0">
                <p className="font-medium leading-snug">{issue.message}</p>
                {!compact && (
                  <p className="mt-0.5 font-mono text-[11px] sm:text-[10px] text-red-700/80">
                    {issue.field} · {issue.code}
                  </p>
                )}
              </div>
            </div>
            {target && onFixIssue && (
              <button
                type="button"
                onClick={() => onFixIssue(issue)}
                className="shrink-0 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[12px] sm:text-[11px] font-semibold text-red-700 hover:text-red-900 hover:bg-red-100/80 hover:underline underline-offset-2 transition-colors cursor-pointer"
                title={`Mergi la câmpul ${target.label}`}
              >
                <span>Repară</span>
                <ArrowUpRight size={12} />
              </button>
            )}
          </div>
        );
      })}

      {warnings.map((issue) => {
        const target = onFixIssue ? resolvePortalFieldTarget(issue.field) : null;
        return (
          <div
            key={`${issue.field}:${issue.code}:${issue.message}`}
            className={`flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 ${
              compact ? "px-2.5 py-1.5" : "px-3 py-2"
            } text-[12px] sm:text-xs text-amber-800`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <p className="leading-snug">{issue.message}</p>
              </div>
            </div>
            {target && onFixIssue && (
              <button
                type="button"
                onClick={() => onFixIssue(issue)}
                className="shrink-0 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[12px] sm:text-[11px] font-semibold text-amber-800 hover:text-amber-950 hover:bg-amber-100/80 hover:underline underline-offset-2 transition-colors cursor-pointer"
                title={`Mergi la câmpul ${target.label}`}
              >
                <span>Repară</span>
                <ArrowUpRight size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
