import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Copy, MapPin } from "lucide-react";
import {
  isBucharestCity,
  type H3TestPinAreaSummary,
} from "../../../../core/geo/typ_h3-grid";
import { AtmButton } from "../../../atoms/common";

export interface OrgGeoTestPinPanelProps {
  cityName: string;
  testPin: { lat: number; lng: number } | null;
  summary: H3TestPinAreaSummary | null;
  onExitTestPin: () => void;
}

export const OrgGeoTestPinPanel: React.FC<OrgGeoTestPinPanelProps> = React.memo(
  ({ cityName, testPin, summary, onExitTestPin }) => {
    const [copied, setCopied] = useState(false);
    const copiedTimerRef = useRef<number | null>(null);
    const showSectorRow = isBucharestCity(cityName) || Boolean(summary?.sectorName);

    useEffect(() => {
      return () => {
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
          copiedTimerRef.current = null;
        }
      };
    }, []);

    const handleCopyPlainText = useCallback(() => {
      if (!summary) return;
      const lines: string[] = [
        `Oraș: ${summary.cityName}`,
        ...(showSectorRow ? [`Sector: ${summary.sectorName || "—"}`] : []),
        `Cartier: ${summary.cartierName || "—"}`,
        `Zonă: ${summary.zonaName || "—"}`,
        "",
        "TRANSPORT",
        ...summary.transportRows.map(
          (row) => `${row.label}: ${row.formattedText || "—"}`
        ),
        "",
        "PUNCTE DE INTERES",
        ...summary.poiRows.map(
          (row) => `${row.label}: ${row.formattedText || "—"}`
        ),
      ];
      navigator.clipboard
        ?.writeText(lines.join("\n"))
        .then(() => {
          setCopied(true);
          if (copiedTimerRef.current !== null) {
            window.clearTimeout(copiedTimerRef.current);
          }
          copiedTimerRef.current = window.setTimeout(() => {
            setCopied(false);
            copiedTimerRef.current = null;
          }, 1800);
        })
        .catch(() => {
          // Clipboard API may be unavailable in restricted iframe contexts
        });
    }, [summary, showSectorRow]);

    return (
      <div className="flex flex-col h-full min-h-0">
        {/* Panel Header */}
        <div className="px-3 py-2.5 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin size={14} className="text-brand-navy shrink-0" />
            <span className="text-[13px] sm:text-xs font-semibold text-brand-navy truncate">
              Test Pin · Date zonă evidențiată
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {summary && (
              <AtmButton
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={copied ? <Check size={11} /> : <Copy size={11} />}
                onClick={handleCopyPlainText}
                className="!h-6 !px-2 !text-[12px] sm:text-[10px]"
              >
                {copied ? "Copiat" : "Copiază"}
              </AtmButton>
            )}
            <AtmButton
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={11} />}
              onClick={onExitTestPin}
              className="!h-6 !px-2 !text-[12px] sm:text-[10px]"
            >
              Înapoi
            </AtmButton>
          </div>
        </div>

        {/* Scrollable Readout Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[13px] sm:text-xs">
          {!testPin || !summary ? (
            <div className="p-5 rounded-xl border border-dashed border-gray-300 bg-gray-50/40 text-center text-gray-500 space-y-2">
              <MapPin size={20} className="mx-auto text-brand-navy" />
              <div className="font-semibold text-brand-navy">
                Selectează un punct pe hartă
              </div>
              <p className="text-[13px] sm:text-[11px] leading-relaxed">
                Fă click oriunde pe hartă pentru a evidenția zona H3 și a afișa aici toate
                datele administrative, liniile de transport și punctele de interes din perimetrul
                selectat.
              </p>
            </div>
          ) : (
            <>
              {summary.pinWarning && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 text-[13px] sm:text-[11px]">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" />
                  <span>{summary.pinWarning}</span>
                </div>
              )}

              {/* Administrative Summary */}
              <div className="p-3 rounded-xl bg-gray-50/80 border border-gray-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-gray-200/80">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    Administrativ
                  </span>
                  <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums">
                    {summary.highlightedCellsCount} celule (~{summary.approxRadiusMeters}m)
                  </span>
                </div>

                <div className="space-y-1 text-[13px] sm:text-[11px] leading-snug text-gray-800">
                  <div>
                    <span className="font-semibold text-brand-navy">Oraș:</span>{" "}
                    <span>{summary.cityName}</span>
                    {summary.hasCityBoundaryLayer && !summary.cityBoundaryMatched && (
                      <span className="text-[12px] sm:text-[10px] text-amber-700 ml-1">
                        (în afara limitei desenate)
                      </span>
                    )}
                  </div>

                  {showSectorRow && (
                    <div>
                      <span className="font-semibold text-brand-navy">Sector:</span>{" "}
                      <span>
                        {summary.sectorName || <span className="text-gray-400">—</span>}
                      </span>
                    </div>
                  )}

                  <div>
                    <span className="font-semibold text-brand-navy">Cartier:</span>{" "}
                    <span>
                      {summary.cartierName || <span className="text-gray-400">—</span>}
                    </span>
                  </div>

                  <div>
                    <span className="font-semibold text-brand-navy">Zonă:</span>{" "}
                    <span>
                      {summary.zonaName || <span className="text-gray-400">—</span>}
                    </span>
                  </div>
                </div>

                <div className="pt-1 border-t border-gray-200/70 flex items-center justify-between gap-2 text-[12px] sm:text-[10px] text-gray-400 font-mono">
                  <span className="truncate">{summary.h3Index}</span>
                  <span className="shrink-0">
                    {summary.lat.toFixed(5)}, {summary.lng.toFixed(5)}
                  </span>
                </div>
              </div>

              {/* Transport (one plain-text comma-separated row per category) */}
              <div className="p-3 rounded-xl bg-white border border-gray-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-gray-100">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    Transport în zonă
                  </span>
                  <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums">
                    {summary.totalTransportEntries} detectate
                  </span>
                </div>

                <div className="divide-y divide-gray-100">
                  {summary.transportRows.map((row) => (
                    <div
                      key={row.id}
                      className="py-1.5 first:pt-0.5 last:pb-0 text-[13px] sm:text-[11px] leading-relaxed text-gray-800 break-words"
                    >
                      <span className="font-semibold text-brand-navy">{row.label}:</span>{" "}
                      {row.formattedText ? (
                        <span>{row.formattedText}</span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Puncte de interes (one plain-text comma-separated row per category) */}
              <div className="p-3 rounded-xl bg-white border border-gray-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-gray-100">
                  <span className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    Puncte de interes în zonă
                  </span>
                  <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums">
                    {summary.totalPoiEntries} detectate
                  </span>
                </div>

                <div className="divide-y divide-gray-100">
                  {summary.poiRows.map((row) => (
                    <div
                      key={row.id}
                      className="py-1.5 first:pt-0.5 last:pb-0 text-[13px] sm:text-[11px] leading-relaxed text-gray-800 break-words"
                    >
                      <span className="font-semibold text-brand-navy">{row.label}:</span>{" "}
                      {row.formattedText ? (
                        <span>{row.formattedText}</span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
);

OrgGeoTestPinPanel.displayName = "OrgGeoTestPinPanel";
