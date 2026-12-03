import React from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, ChevronRight, Building2, Sparkles, CreditCard } from "lucide-react";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { canAccessAgencyAdminPage } from "../../core/tenancy/svc_rbac";

export const PgAgencyAdminBoundary: React.FC = () => {
  const { tenant, tenantContext } = useTenantContext();
  const canViewSubscription = canAccessAgencyAdminPage(tenantContext?.role, "subscription");

  return (
    <CmpAgencyAdminLayout title="Panou Administrare Agenție">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Architectural Separation Notice (LeadCard container) */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-md bg-[#051D35] text-[#BE9662] flex items-center justify-center shrink-0">
                <ShieldCheck size={15} />
              </div>
              <div className="min-w-0">
                <h2 className="font-title text-[13px] font-semibold text-[#051D35] truncate">
                  Spațiul Arhitectural: Administrare Agenție (Agency Administration)
                </h2>
                <p className="text-[11px] text-gray-500 truncate">
                  Spațiul dedicat proprietarului sau administratorului acestei agenții imobiliare.
                </p>
              </div>
            </div>
            <span className="font-title text-[11px] font-normal px-2 py-0.5 leading-snug rounded border bg-[#BE9662]/15 text-[#051D35] border-[#BE9662]/30 shrink-0">
              Agency Admin
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md transition-all group flex flex-col overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                <span className="font-title text-[12px] font-normal text-gray-900">1. Agency CRM</span>
                <span className="font-title text-[11px] px-2 py-0.5 leading-snug rounded border bg-gray-100 text-gray-600 border-gray-200">
                  Zilnic
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-gray-600 text-[11px] leading-relaxed">
                  Folosit de brokeri și asistenți pentru prospectare, lead-uri, cereri, proprietăți, contracte și
                  extracție AI.
                </p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end">
                <Link
                  to="/"
                  className="text-[11px] font-semibold text-[#051D35] hover:text-[#BE9662] inline-flex items-center gap-1 transition-colors"
                >
                  <span>Deschide CRM</span>
                  <ChevronRight size={13} className="text-[#BE9662]" />
                </Link>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#BE9662]/50 shadow-xs hover:shadow-md transition-all group flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 bg-[#BE9662]/10 border-b border-[#BE9662]/20 flex items-center justify-between">
                <span className="font-title text-[12px] font-semibold text-[#051D35]">2. Agency Admin</span>
                <span className="font-title text-[11px] px-2 py-0.5 leading-snug rounded border bg-[#051D35] text-white border-[#051D35]">
                  Activ
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-gray-700 text-[11px] leading-relaxed">
                  Spațiul proprietarului agenției pentru gestiunea echipei proprii, personalizarea brandului și cotele
                  alocate.
                </p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 text-[11px] text-[#051D35] font-medium">
                Personalizare & Setări Agenție
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md transition-all group flex flex-col overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
                <span className="font-title text-[12px] font-normal text-gray-900">3. Platform Super Admin</span>
                <span className="font-title text-[11px] px-2 py-0.5 leading-snug rounded border bg-gray-100 text-gray-600 border-gray-200">
                  Global
                </span>
              </div>
              <div className="p-4 flex-1 bg-white">
                <p className="text-gray-600 text-[11px] leading-relaxed">
                  Spațiul global al proprietarului SaaS pentru toate agențiile, infrastructură, domenii și audit.
                </p>
              </div>
              <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end">
                <Link
                  to="/platform"
                  className="text-[11px] font-semibold text-[#051D35] hover:text-[#BE9662] inline-flex items-center gap-1 transition-colors"
                >
                  <span>Panou Super Admin</span>
                  <ChevronRight size={13} className="text-[#BE9662]" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Agency Summary Block (LeadCard container) */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden text-xs">
          <div className="px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
            <h3 className="font-title text-[13px] font-semibold text-[#051D35] flex items-center gap-2">
              <Building2 size={14} className="text-[#BE9662]" />
              <span>Informații Agenție Curentă</span>
            </h3>
            <span className="font-title text-[11px] font-normal px-2 py-0.5 leading-snug rounded border bg-emerald-50 text-emerald-700 border-emerald-200 capitalize">
              {tenant?.status || "activ"}
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-100">
              <span className="text-gray-500 font-medium block text-[11px]">Nume Agenție</span>
              <span className="font-semibold text-[#051D35] mt-1 block">{tenant?.name}</span>
            </div>
            <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-100">
              <span className="text-gray-500 font-medium block text-[11px]">Identificator Tenant</span>
              <span className="table-id-badge mt-1 inline-block">{tenant?.id}</span>
            </div>
            <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-100">
              <span className="text-gray-500 font-medium block text-[11px]">Subdomeniu Alocat</span>
              <span className="font-medium text-[#051D35] mt-1 block">{tenant?.subdomain}.brokr.ro</span>
            </div>
            <div className="p-3 rounded-lg bg-gray-50/70 border border-gray-100">
              <span className="text-gray-500 font-medium block text-[11px]">Status Abonament</span>
              <span className="font-medium text-emerald-700 capitalize mt-1 block">{tenant?.status}</span>
            </div>
          </div>

          <div className="px-5 py-3 bg-gray-50/70 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-gray-500 text-[11px]">
              Gestiune pachet comercial, cote resurse și configurare asistent AI dedicat agenției.
            </span>
            <div className="flex items-center gap-2.5">
              {canViewSubscription && (
                <Link
                  to="/agency/admin/subscription"
                  className="h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-[#051D35] border border-gray-200 rounded-md font-medium text-xs inline-flex items-center gap-1.5 transition-colors"
                >
                  <CreditCard size={13} className="text-[#BE9662]" />
                  <span>Abonament & Cote</span>
                </Link>
              )}
              <Link
                to="/agency/admin/ai-config"
                className="h-8 px-3.5 bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md font-semibold text-xs inline-flex items-center gap-2 shadow-xs transition-colors"
              >
                <Sparkles size={13} className="text-[#BE9662]" />
                <span>Asistent AI Agenție</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </CmpAgencyAdminLayout>
  );
};
