import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  GitCompareArrows,
  CalendarClock,
  ArrowRight,
  Clock,
  Building2,
  User,
} from "lucide-react";
import type {
  AgentDashboardPayload,
  DashboardActivityItem,
  DashboardAttentionItem,
  DashboardMatchingItem,
} from "../../../core/news/typ_news";
import type { TransactionSection } from "../../../services/leadsService";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

export interface OrgDashboardActivityRowProps {
  attentionItems: DashboardAttentionItem[];
  matching: AgentDashboardPayload["matching"];
  upcomingActivities: DashboardActivityItem[];
  enabledVerticals: AgentDashboardPayload["enabledVerticals"];
  onOpenRecordById: (recordId: string) => void;
  onOpenCalendar: () => void;
  onOpenMatching: (tx: TransactionSection) => void;
}

const SEVERITY_BADGE: Record<
  DashboardAttentionItem["severity"],
  { label: string; badgeClass: string; dotClass: string }
> = {
  high: {
    label: "Urgent",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    dotClass: "bg-red-500",
  },
  medium: {
    label: "Prioritar",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  low: {
    label: "De verificat",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-400",
  },
};

function formatDateShort(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatActivityDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("ro-RO", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

export const OrgDashboardActivityRow: React.FC<OrgDashboardActivityRowProps> = React.memo(
  ({
    attentionItems,
    matching,
    upcomingActivities,
    enabledVerticals,
    onOpenRecordById,
    onOpenCalendar,
    onOpenMatching,
  }) => {
    const entityNav = useEntityNavigation();
    const defaultMatchingScope: "rent" | "sale" =
      enabledVerticals.rent && (matching.rent.length > 0 || !enabledVerticals.sale || matching.sale.length === 0)
        ? "rent"
        : enabledVerticals.sale
          ? "sale"
          : "rent";

    const [matchingScope, setMatchingScope] = useState<"rent" | "sale">(defaultMatchingScope);

    const activeScope: "rent" | "sale" = useMemo(() => {
      if (matchingScope === "rent" && !enabledVerticals.rent && enabledVerticals.sale) {
        return "sale";
      }
      if (matchingScope === "sale" && !enabledVerticals.sale && enabledVerticals.rent) {
        return "rent";
      }
      return matchingScope;
    }, [matchingScope, enabledVerticals.rent, enabledVerticals.sale]);

    const visibleMatches: DashboardMatchingItem[] =
      activeScope === "rent" ? matching.rent : matching.sale;

    const handleAttentionClick = (item: DashboardAttentionItem) => {
      if (item.entityType === "activity") {
        onOpenCalendar();
        return;
      }
      if (item.recordId) {
        onOpenRecordById(item.recordId);
      }
    };

    const handleActivityClick = (act: DashboardActivityItem) => {
      if (act.propertyId) {
        onOpenRecordById(act.propertyId);
        return;
      }
      onOpenCalendar();
    };

    return (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
        {/* 2.1 Atenție necesară */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden min-h-[340px]">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={16} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Atenție necesară
              </h3>
            </div>
            <span className="text-[12px] sm:text-[11px] font-semibold text-gray-500 tabular-nums shrink-0">
              {attentionItems.length}
            </span>
          </div>

          <div className="flex-1 divide-y divide-gray-100 overflow-y-auto max-h-[320px]">
            {attentionItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <CheckCircle2 size={24} className="text-emerald-500 mb-2" />
                <p className="text-[14px] sm:text-[13px] font-medium text-gray-700">
                  Nicio situație urgentă momentan
                </p>
                <p className="text-[13px] sm:text-[12px] text-gray-400 mt-1 max-w-[260px]">
                  Toate lead-urile, cererile, proprietățile și activitățile tale sunt la zi.
                </p>
              </div>
            ) : (
              attentionItems.map((item) => {
                const sev = SEVERITY_BADGE[item.severity];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAttentionClick(item)}
                    className="w-full text-left px-4 py-2.5 hover:bg-gray-50 transition-colors cursor-pointer group flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded border ${sev.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${sev.dotClass}`} />
                          {sev.label}
                        </span>
                        {item.recordCode && (
                          <span className="text-[11px] sm:text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            {item.recordCode}
                          </span>
                        )}
                        {item.transactionType && (
                          <span className="text-[11px] sm:text-[10px] text-gray-500">
                            {item.transactionType}
                          </span>
                        )}
                      </div>

                      <p className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors truncate">
                        {item.title}
                      </p>
                      <p className="text-[12px] sm:text-[11px] text-gray-500 mt-0.5 leading-snug">
                        {item.reason}
                      </p>
                      {item.subtitle && (
                        <p className="text-[12px] sm:text-[11px] text-gray-400 mt-0.5 truncate">
                          {item.subtitle}
                        </p>
                      )}
                    </div>

                    <ArrowRight
                      size={14}
                      className="shrink-0 self-center text-gray-400 group-hover:text-brand-gold transition-colors"
                    />
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* 2.2 Ultimele Matching (Strictly separated Închirieri vs Vânzări) */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden min-h-[340px]">
          <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <GitCompareArrows size={16} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Ultimele Matching
              </h3>
            </div>

            {enabledVerticals.matching && (
              <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-md border border-gray-200/80">
                {enabledVerticals.rent && (
                  <button
                    type="button"
                    onClick={() => setMatchingScope("rent")}
                    className={`px-2 py-0.5 text-[12px] sm:text-[11px] rounded font-medium transition-colors cursor-pointer ${
                      activeScope === "rent"
                        ? "bg-brand-navy text-white"
                        : "text-gray-600 hover:text-brand-navy"
                    }`}
                  >
                    Închirieri ({matching.rent.length})
                  </button>
                )}
                {enabledVerticals.sale && (
                  <button
                    type="button"
                    onClick={() => setMatchingScope("sale")}
                    className={`px-2 py-0.5 text-[12px] sm:text-[11px] rounded font-medium transition-colors cursor-pointer ${
                      activeScope === "sale"
                        ? "bg-brand-navy text-white"
                        : "text-gray-600 hover:text-brand-navy"
                    }`}
                  >
                    Vânzări ({matching.sale.length})
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 divide-y divide-gray-100 overflow-y-auto max-h-[320px]">
            {!enabledVerticals.matching ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <GitCompareArrows size={24} className="text-gray-300 mb-2" />
                <p className="text-[13px] sm:text-[12px] text-gray-500">
                  Modulul Matching nu este activ pe abonamentul curent.
                </p>
              </div>
            ) : visibleMatches.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <GitCompareArrows size={24} className="text-gray-300 mb-2" />
                <p className="text-[14px] sm:text-[13px] font-medium text-gray-700">
                  Niciun rezultat de Matching
                </p>
                <p className="text-[13px] sm:text-[12px] text-gray-400 mt-1">
                  Nu există potriviri active pentru {activeScope === "rent" ? "Închirieri" : "Vânzări"}.
                </p>
              </div>
            ) : (
              visibleMatches.map((m) => (
                <div
                  key={m.id}
                  onClick={() => onOpenRecordById(m.propertyId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenRecordById(m.propertyId);
                    }
                  }}
                  className="px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[13px] sm:text-[12px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors">
                        <Building2 size={13} className="shrink-0 text-gray-400" />
                        <span className="truncate">{m.propertyTitle || m.propertyCode}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1 text-[13px] sm:text-[12px] text-gray-600 max-w-full min-w-0">
                        <User size={12} className="shrink-0 text-gray-400" />
                        {entityNav.isAvailable && isMeaningfulPersonLabel(m.cerereClientName) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              entityNav.openContact({
                                name: m.cerereClientName,
                                recordId: m.cerereId,
                                recordCode: m.cerereCode,
                                roleHint: "cerere",
                                transactionHint: m.scope === "sale" ? "Vanzare" : "Inchiriere",
                              });
                            }}
                            className="truncate hover:text-brand-navy hover:underline text-left cursor-pointer"
                            title={`Deschide detalii contact: ${m.cerereClientName}`}
                          >
                            {m.cerereClientName}
                          </button>
                        ) : (
                          <span className="truncate">{m.cerereClientName}</span>
                        )}
                        {m.cerereCode && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenRecordById(m.cerereId);
                            }}
                            className="shrink-0 text-gray-500 hover:text-brand-navy hover:underline cursor-pointer tabular-nums"
                            title={`Deschide cererea ${m.cerereCode}`}
                          >
                            ({m.cerereCode})
                          </button>
                        )}
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-[12px] sm:text-[11px] font-bold tabular-nums px-2 py-0.5 rounded border ${
                        m.score >= 85
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : m.score >= 70
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-gray-100 text-gray-700 border-gray-200"
                      }`}
                    >
                      {Math.round(m.score)}%
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[12px] sm:text-[11px] text-gray-400 gap-2">
                    <span className="truncate">
                      {[m.propertyZone, m.propertyPrice].filter(Boolean).join(" • ")}
                    </span>
                    <span className="shrink-0">{formatDateShort(m.generatedAt)}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {enabledVerticals.matching && (
            <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/60 flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onOpenMatching(activeScope === "rent" ? "Inchiriere" : "Vanzare")
                }
                className="text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>
                  Vezi Matching – {activeScope === "rent" ? "Închirieri" : "Vânzări"}
                </span>
                <ArrowRight size={12} />
              </button>
            </div>
          )}
        </section>

        {/* 2.3 Următoarele activități */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden min-h-[340px]">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock size={16} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Următoarele activități
              </h3>
            </div>
            <span className="text-[12px] sm:text-[11px] font-semibold text-gray-500 tabular-nums">
              {upcomingActivities.length}
            </span>
          </div>

          <div className="flex-1 divide-y divide-gray-100 overflow-y-auto max-h-[320px]">
            {!enabledVerticals.calendar ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <CalendarClock size={24} className="text-gray-300 mb-2" />
                <p className="text-[13px] sm:text-[12px] text-gray-500">
                  Modulul Calendar nu este activ pe abonamentul curent.
                </p>
              </div>
            ) : upcomingActivities.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <CalendarClock size={24} className="text-gray-300 mb-2" />
                <p className="text-[14px] sm:text-[13px] font-medium text-gray-700">
                  Nu ai activități programate
                </p>
                <p className="text-[13px] sm:text-[12px] text-gray-400 mt-1">
                  Vizionările, apelurile și întâlnirile viitoare vor apărea aici în ordine cronologică.
                </p>
              </div>
            ) : (
              upcomingActivities.map((act) => (
                <div
                  key={act.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleActivityClick(act)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleActivityClick(act);
                    }
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer group flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                      <span className="text-[11px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-navy/8 text-brand-navy">
                        {act.type}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[12px] sm:text-[11px] font-medium text-gray-600 tabular-nums">
                        <Clock size={11} className="text-brand-gold" />
                        {formatActivityDate(act.date)}, {act.hour}
                      </span>
                    </div>

                    <p className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors truncate">
                      {act.title}
                    </p>
                    {(act.clientName || act.propertyTitle) && (
                      <div className="text-[12px] sm:text-[11px] text-gray-500 mt-0.5 flex items-center gap-1 min-w-0">
                        {act.clientName &&
                          (entityNav.isAvailable && (act.clientId || isMeaningfulPersonLabel(act.clientName)) ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                entityNav.openContact({
                                  id: act.clientId,
                                  name: act.clientName,
                                  recordId: act.propertyId,
                                  roleHint: "client",
                                });
                              }}
                              className="truncate hover:text-brand-navy hover:underline cursor-pointer text-left shrink-0 max-w-[60%]"
                              title={`Deschide detalii contact: ${act.clientName}`}
                            >
                              {act.clientName}
                            </button>
                          ) : (
                            <span className="truncate shrink-0 max-w-[60%]">{act.clientName}</span>
                          ))}
                        {act.clientName && act.propertyTitle && <span className="shrink-0">•</span>}
                        {act.propertyTitle && <span className="truncate">{act.propertyTitle}</span>}
                      </div>
                    )}
                  </div>
                  <ArrowRight
                    size={14}
                    className="shrink-0 self-center text-gray-400 group-hover:text-brand-gold transition-colors"
                  />
                </div>
              ))
            )}
          </div>

          {enabledVerticals.calendar && (
            <div className="px-4 py-2 border-t border-gray-100 bg-gray-50/60 flex justify-end">
              <button
                type="button"
                onClick={onOpenCalendar}
                className="text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Deschide Calendar</span>
                <ArrowRight size={12} />
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }
);

OrgDashboardActivityRow.displayName = "OrgDashboardActivityRow";
