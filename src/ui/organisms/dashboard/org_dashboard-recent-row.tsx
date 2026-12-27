import React from "react";
import { UserPlus, ClipboardList, Building2, ArrowRight } from "lucide-react";
import type {
  DashboardRecentCerereItem,
  DashboardRecentLeadItem,
  DashboardRecentPropertyItem,
} from "../../../core/news/typ_news";
import type { CrmEntityNavItem } from "../../../components/Sidebar";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

export interface OrgDashboardRecentRowProps {
  recentLeads: DashboardRecentLeadItem[];
  recentCereri: DashboardRecentCerereItem[];
  recentProperties: DashboardRecentPropertyItem[];
  onOpenRecordById: (recordId: string) => void;
  onViewAllEntity: (entity: CrmEntityNavItem) => void;
}

const STATUS_LABELS: Record<string, string> = {
  Nou: "Nou",
  InLucru: "În lucru",
  Calificat: "Calificat",
  Vizionare: "Vizionare",
  Convertit: "Convertit",
  Pierdut: "Pierdut",
  Inactiv: "Inactiv",
  Disponibile: "Disponibile",
  Prospectare: "Prospectare",
  Portofoliu: "Portofoliu",
  Antecontract: "Antecontract",
  Convertite: "Convertite",
  Pierdute: "Pierdute",
  Arhivate: "Șterse",
  Sterse: "Șterse",
};

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "Nou":
    case "Prospectare":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "InLucru":
    case "Portofoliu":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Calificat":
    case "Convertit":
    case "Convertite":
    case "Disponibile":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Vizionare":
    case "Antecontract":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "Pierdut":
    case "Pierdute":
      return "bg-red-50 text-red-700 border-red-200";
    default:
      return "bg-gray-100 text-gray-600 border-gray-200";
  }
}

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
  });
}

export const OrgDashboardRecentRow: React.FC<OrgDashboardRecentRowProps> = React.memo(
  ({
    recentLeads,
    recentCereri,
    recentProperties,
    onOpenRecordById,
    onViewAllEntity,
  }) => {
    const entityNav = useEntityNavigation();
    return (
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
        {/* 3.1 Ultimele Lead-uri */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus size={15} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Ultimele Lead-uri
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onViewAllEntity("Lead-uri")}
              className="text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <span>Vezi toate</span>
              <ArrowRight size={12} />
            </button>
          </div>

          <div className="flex-1 divide-y divide-gray-100">
            {recentLeads.length === 0 ? (
              <div className="p-6 text-center text-[13px] sm:text-[12px] text-gray-400">
                Nu există lead-uri asociate contului tău.
              </div>
            ) : (
              recentLeads.slice(0, 5).map((lead) => (
                <div
                  key={lead.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenRecordById(lead.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenRecordById(lead.id);
                    }
                  }}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-50 transition-colors cursor-pointer group flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    {entityNav.isAvailable && isMeaningfulPersonLabel(lead.name) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          entityNav.openContact({
                            name: lead.name,
                            recordId: lead.id,
                            recordCode: lead.code,
                            roleHint: "client",
                            transactionHint:
                              lead.transactionType === "Vânzare" ? "Vanzare" : "Inchiriere",
                          });
                        }}
                        className="text-[14px] sm:text-[13px] font-semibold text-brand-navy hover:text-brand-gold hover:underline transition-colors truncate max-w-full text-left cursor-pointer block"
                        title={`Deschide detalii contact: ${lead.name}`}
                      >
                        {lead.name}
                      </button>
                    ) : (
                      <p className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors truncate">
                        {lead.name}
                      </p>
                    )}
                    <p className="text-[12px] sm:text-[11px] text-gray-500 truncate mt-0.5">
                      {lead.transactionType}
                      {lead.type && lead.type !== lead.transactionType ? ` • ${lead.type}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-[11px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getStatusBadgeClass(lead.status)}`}
                    >
                      {STATUS_LABELS[lead.status] || lead.status}
                    </span>
                    <span className="text-[11px] sm:text-[10px] text-gray-400 tabular-nums">
                      {formatDate(lead.createdAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 3.2 Ultimele Cereri */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardList size={15} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Ultimele Cereri
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onViewAllEntity("Cereri")}
              className="text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <span>Vezi toate</span>
              <ArrowRight size={12} />
            </button>
          </div>

          <div className="flex-1 divide-y divide-gray-100">
            {recentCereri.length === 0 ? (
              <div className="p-6 text-center text-[13px] sm:text-[12px] text-gray-400">
                Nu există cereri asociate contului tău.
              </div>
            ) : (
              recentCereri.slice(0, 5).map((cerere) => (
                <div
                  key={cerere.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenRecordById(cerere.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenRecordById(cerere.id);
                    }
                  }}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-50 transition-colors cursor-pointer group flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    {entityNav.isAvailable && isMeaningfulPersonLabel(cerere.clientName) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          entityNav.openContact({
                            name: cerere.clientName,
                            recordId: cerere.id,
                            recordCode: cerere.code,
                            roleHint: "cerere",
                            transactionHint:
                              cerere.transactionType === "Vânzare" ? "Vanzare" : "Inchiriere",
                          });
                        }}
                        className="text-[14px] sm:text-[13px] font-semibold text-brand-navy hover:text-brand-gold hover:underline transition-colors truncate max-w-full text-left cursor-pointer block"
                        title={`Deschide detalii contact: ${cerere.clientName}`}
                      >
                        {cerere.clientName}
                      </button>
                    ) : (
                      <p className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors truncate">
                        {cerere.clientName}
                      </p>
                    )}
                    <p className="text-[12px] sm:text-[11px] text-gray-500 truncate mt-0.5">
                      {cerere.transactionType}
                      {cerere.requestType && cerere.requestType !== cerere.transactionType
                        ? ` • ${cerere.requestType}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-[11px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getStatusBadgeClass(cerere.status)}`}
                    >
                      {STATUS_LABELS[cerere.status] || cerere.status}
                    </span>
                    <span className="text-[11px] sm:text-[10px] text-gray-400 tabular-nums">
                      {formatDate(cerere.createdAt)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 3.3 Ultimele Proprietăți */}
        <section className="bg-white border border-gray-200 rounded-lg flex flex-col shadow-2xs overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={15} className="text-brand-gold shrink-0" />
              <h3 className="font-title text-[15px] sm:text-[14px] font-bold text-brand-navy truncate">
                Ultimele Proprietăți
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onViewAllEntity("Proprietati")}
              className="text-[12px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <span>Vezi toate</span>
              <ArrowRight size={12} />
            </button>
          </div>

          <div className="flex-1 divide-y divide-gray-100">
            {recentProperties.length === 0 ? (
              <div className="p-6 text-center text-[13px] sm:text-[12px] text-gray-400">
                Nu există proprietăți asociate contului tău.
              </div>
            ) : (
              recentProperties.slice(0, 5).map((prop) => (
                <button
                  key={prop.id}
                  type="button"
                  onClick={() => onOpenRecordById(prop.id)}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-50 transition-colors cursor-pointer group flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors truncate">
                      {prop.title}
                    </p>
                    <p className="text-[12px] sm:text-[11px] text-gray-500 truncate mt-0.5">
                      {[prop.address, prop.propertyType, prop.transactionType]
                        .filter(Boolean)
                        .join(" • ")}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[13px] sm:text-[12px] font-bold text-brand-navy tabular-nums">
                      {prop.price}
                    </span>
                    <span
                      className={`text-[11px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getStatusBadgeClass(prop.status)}`}
                    >
                      {STATUS_LABELS[prop.status] || prop.status}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    );
  }
);

OrgDashboardRecentRow.displayName = "OrgDashboardRecentRow";
