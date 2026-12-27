import React, { useEffect, useRef, useState } from "react";
import { History, X } from "lucide-react";
import {
  formatVersionTimestamp,
  getCurrentVersion,
  type VersionUpdateType,
} from "../utils/versionService";

interface VersionFooterBadgeProps {
  isCollapsed: boolean;
}

const UPDATE_TYPE_BADGES: Record<VersionUpdateType, { label: string; className: string }> = {
  query: {
    label: "query",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  bug: {
    label: "bug",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  upgrade: {
    label: "upgrade",
    className: "bg-brand-navy text-white border-brand-navy",
  },
  modification: {
    label: "modification",
    className: "bg-gray-100 text-gray-700 border-gray-200",
  },
  addition: {
    label: "addition",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  removal: {
    label: "removal",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  documentation: {
    label: "documentation",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  mixed: {
    label: "mixed",
    className: "bg-brand-gold/15 text-brand-navy border-brand-gold/40",
  },
};

export const VersionFooterBadge: React.FC<VersionFooterBadgeProps> = ({ isCollapsed }) => {
  const versionInfo = getCurrentVersion();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative h-full select-none">
      {!isCollapsed ? (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          title={`Versiune ${versionInfo.versionCode} (${versionInfo.aiInputsCount} input-uri) — ${versionInfo.dateFormatted}. Click pentru istoric.`}
          className="w-full h-full px-5 flex items-center justify-between gap-2 font-sans hover:bg-gray-100/80 transition-colors cursor-pointer text-left focus:outline-none"
        >
          <span className="text-[14px] sm:text-[12px] font-sans font-semibold text-gray-800 tracking-tight shrink-0 tabular-nums">
            {versionInfo.versionCode} / {versionInfo.aiInputsCount}
          </span>
          <span className="text-[13px] sm:text-[11px] text-gray-500 font-sans truncate tabular-nums">
            {versionInfo.dateFormatted}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="w-full h-full px-0.5 flex flex-col items-center justify-center hover:bg-gray-100/80 transition-colors cursor-pointer font-sans text-center focus:outline-none"
          title={`${versionInfo.versionCode} / ${versionInfo.aiInputsCount} • ${versionInfo.dateFormatted} (Click pentru istoric)`}
        >
          <span className="text-[12px] sm:text-[10px] font-sans font-semibold text-gray-700 leading-none tabular-nums">
            v{versionInfo.major}.{versionInfo.minor}
          </span>
          <span className="text-[11px] sm:text-[9px] font-sans text-gray-400 leading-none mt-1 tabular-nums">
            /{versionInfo.aiInputsCount}
          </span>
        </button>
      )}

      {isOpen && (
        <div
          className={`fixed bottom-12 z-[140] w-[230px] max-w-[calc(100vw-16px)] h-[50vh] flex flex-col bg-white border border-gray-200 shadow-xl overflow-hidden font-sans ${
            isCollapsed ? "left-12 rounded-tr-lg rounded-br-lg" : "left-0 rounded-t-lg"
          }`}
        >
          {/* Header */}
          <div className="shrink-0 px-3 py-2.5 bg-gray-50/90 border-b border-gray-200 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-md bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
                <History size={13} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] sm:text-[11px] font-semibold text-brand-navy tabular-nums truncate">
                  v{versionInfo.versionCode} / {versionInfo.aiInputsCount}
                </div>
                <div className="text-[12px] sm:text-[9.5px] text-gray-500 tabular-nums truncate">
                  {versionInfo.dateFormatted}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 rounded transition-colors cursor-pointer shrink-0"
              aria-label="Închide istoricul versiunilor"
            >
              <X size={13} />
            </button>
          </div>

          {/* 3-level breakdown */}
          <div className="shrink-0 px-3 py-2 bg-white border-b border-gray-100 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-md bg-gray-50 border border-gray-100 py-1 px-1">
              <div className="text-[11px] sm:text-[8.5px] uppercase tracking-wider text-gray-400 font-semibold">
                Major
              </div>
              <div className="text-[13px] sm:text-[11px] font-semibold text-brand-navy tabular-nums">
                {versionInfo.major}
              </div>
            </div>
            <div className="rounded-md bg-gray-50 border border-gray-100 py-1 px-1">
              <div className="text-[11px] sm:text-[8.5px] uppercase tracking-wider text-gray-400 font-semibold">
                Feature
              </div>
              <div className="text-[13px] sm:text-[11px] font-semibold text-brand-navy tabular-nums">
                {versionInfo.minor}
              </div>
            </div>
            <div className="rounded-md bg-gray-50 border border-gray-100 py-1 px-1">
              <div className="text-[11px] sm:text-[8.5px] uppercase tracking-wider text-gray-400 font-semibold">
                Puncte
              </div>
              <div className="text-[13px] sm:text-[11px] font-semibold text-brand-gold tabular-nums">
                {String(versionInfo.patch).padStart(3, "0")}
              </div>
            </div>
          </div>

          {/* History list */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100 custom-scrollbar">
            {versionInfo.history.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] sm:text-[11px] text-gray-400">
                Nicio înregistrare în istoric.
              </div>
            ) : (
              versionInfo.history.map((entry, idx) => {
                const badge =
                  UPDATE_TYPE_BADGES[entry.updateType] || UPDATE_TYPE_BADGES.modification;
                const diffParts: string[] = [];
                if (entry.filesAdded > 0) diffParts.push(`+${entry.filesAdded} noi`);
                if (entry.filesModified > 0) diffParts.push(`${entry.filesModified} mod.`);
                if (entry.filesDeleted > 0) diffParts.push(`-${entry.filesDeleted} șterse`);
                if (entry.linesChanged > 0) diffParts.push(`~${entry.linesChanged} linii`);

                return (
                  <div
                    key={`${entry.version}_${entry.aiInputsCount}_${idx}`}
                    className="px-3 py-2.5 space-y-1 hover:bg-gray-50/70 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy tabular-nums shrink-0">
                          {entry.version}
                        </span>
                        <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums shrink-0">
                          /{entry.aiInputsCount}
                        </span>
                      </div>
                      <span className="text-[12px] sm:text-[9.5px] text-gray-400 tabular-nums shrink-0">
                        {formatVersionTimestamp(entry.builtAt)}
                      </span>
                    </div>
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span
                        className={`text-[11px] sm:text-[9px] font-semibold px-1.5 py-0.5 rounded border leading-none ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {entry.pointsAdded > 0 && (
                        <span className="text-[12px] sm:text-[9.5px] font-semibold text-brand-gold tabular-nums">
                          +{entry.pointsAdded} pct
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] sm:text-[11px] text-gray-700 leading-snug break-words">
                      {entry.summary}
                    </p>
                    {diffParts.length > 0 && (
                      <p className="text-[12px] sm:text-[9.5px] text-gray-400 tabular-nums leading-tight">
                        {diffParts.join(" · ")}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
