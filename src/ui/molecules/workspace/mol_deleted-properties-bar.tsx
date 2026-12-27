import React from "react";
import { RotateCcw, Trash2, Loader2 } from "lucide-react";
import type { Lead } from "../../../services/leadsService";

export interface MolDeletedPropertiesBarProps {
  latestDeleted: Lead | null;
  totalCount: number;
  isLoading: boolean;
  isRestoring: boolean;
  onRestoreLatest: (lead: Lead) => void;
  onInspectLatest?: (lead: Lead) => void;
}

function formatDeletedTimestamp(lead: Lead): string {
  const raw = lead.deletedAt || lead.updatedAt || lead.createdAt;
  if (!raw) return "";
  const date =
    typeof (raw as any)?.toDate === "function"
      ? (raw as any).toDate()
      : new Date(raw as string | number | Date);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ro-RO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Compact action banner displayed at the top of `Proprietăți -> Șterse`
 * enabling 1-click restoration of the most recently deleted property back into `Disponibile`.
 */
export const MolDeletedPropertiesBar: React.FC<MolDeletedPropertiesBarProps> = React.memo(
  ({
    latestDeleted,
    totalCount,
    isLoading,
    isRestoring,
    onRestoreLatest,
    onInspectLatest,
  }) => {
    if (isLoading && !latestDeleted) {
      return (
        <div className="mx-6 mt-3 mb-1 px-4 py-3 rounded-xl border border-gray-200 bg-white flex items-center gap-2.5 text-[15px] sm:text-[13px] text-gray-500">
          <Loader2 size={15} className="animate-spin text-gray-400 shrink-0" />
          <span>Se încarcă proprietățile șterse...</span>
        </div>
      );
    }

    if (!latestDeleted) {
      return null;
    }

    const formattedTime = formatDeletedTimestamp(latestDeleted);
    const codeLabel = latestDeleted.propertyId ? `#${latestDeleted.propertyId}` : "";
    const metaParts = [codeLabel, latestDeleted.zone, formattedTime ? `ștearsă ${formattedTime}` : ""]
      .filter(Boolean)
      .join(" • ");

    return (
      <div className="mx-6 mt-3 mb-1 px-4 py-3 rounded-xl border border-amber-200/80 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <Trash2 size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[14px] sm:text-[12px] font-semibold uppercase tracking-wide text-amber-800">
                Ultima proprietate ștearsă
              </span>
              {totalCount > 1 && (
                <span className="text-[13px] sm:text-[11px] font-medium text-amber-700/80">
                  ({totalCount} în Șterse)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onInspectLatest?.(latestDeleted)}
              className="text-left text-[15px] sm:text-[13px] font-semibold text-gray-900 hover:text-brand-navy hover:underline truncate max-w-full block cursor-pointer"
              title="Deschide detaliile proprietății șterse"
            >
              {latestDeleted.title || "Proprietate fără titlu"}
            </button>
            {metaParts && (
              <p className="text-[14px] sm:text-[12px] text-gray-600 truncate">{metaParts}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={isRestoring}
          onClick={() => onRestoreLatest(latestDeleted)}
          className="h-[48px] sm:h-9 px-3.5 rounded-lg bg-brand-navy hover:bg-[#0B2D4F] disabled:opacity-60 text-white text-[15px] sm:text-[13px] font-semibold inline-flex items-center gap-2 transition-colors shrink-0 cursor-pointer"
        >
          {isRestoring ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <RotateCcw size={14} />
          )}
          <span>
            {isRestoring
              ? "Se restaurează..."
              : "Restaurează ultimul șters în Disponibile"}
          </span>
        </button>
      </div>
    );
  }
);

MolDeletedPropertiesBar.displayName = "MolDeletedPropertiesBar";
