import React from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";

export interface AtmFieldValidationMessageProps {
  issues?: PortalValidationIssue[];
  className?: string;
}

export const AtmFieldValidationMessage: React.FC<AtmFieldValidationMessageProps> = React.memo(
  ({ issues, className = "" }) => {
    if (!issues || issues.length === 0) return null;

    return (
      <div className={`mt-1 space-y-0.5 ${className}`} role="alert">
        {issues.map((issue) => {
          const isError = issue.severity === "error";
          return (
            <p
              key={`${issue.field}:${issue.code}:${issue.message}`}
              className={`flex items-start gap-1 text-[12px] sm:text-[11px] leading-snug ${
                isError ? "text-red-600" : "text-amber-700"
              }`}
            >
              {isError ? (
                <AlertCircle size={12} className="mt-0.5 shrink-0 text-red-600" />
              ) : (
                <AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-600" />
              )}
              <span>{issue.message}</span>
            </p>
          );
        })}
      </div>
    );
  }
);

AtmFieldValidationMessage.displayName = "AtmFieldValidationMessage";
