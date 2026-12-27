import React from "react";
import { Building2, ClipboardList, Loader2, UserPlus } from "lucide-react";
import type { AgentReportRow } from "../../../core/agency/svc_admin-workspace-reports";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import { ActiveFilterTagsBar, type BaseFilterTag } from "../../../components/ActiveFilterTagsBar";
import { OrgAdministrativAgentReportSection } from "./org_admin-workspace-agent-report-section";

export interface OrgAdministrativAgentReportDetailProps {
  row: AgentReportRow;
  isLoading?: boolean;
  activeFilterTags: BaseFilterTag[];
  activeFilterCount: number;
  isFilterDrawerOpen: boolean;
  onRemoveFilterTag: () => void;
  onOpenFilterDrawer: () => void;
  onBack: () => void;
}

function getMemberInitials(row: AgentReportRow): string {
  const first = row.member.firstName?.trim() || "";
  const last = row.member.lastName?.trim() || "";
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  const clean = (row.member.name || row.member.email || "?").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export const OrgAdministrativAgentReportDetail: React.FC<OrgAdministrativAgentReportDetailProps> =
  React.memo(
    ({
      row,
      isLoading = false,
      activeFilterTags,
      activeFilterCount,
      isFilterDrawerOpen,
      onRemoveFilterTag,
      onOpenFilterDrawer,
      onBack,
    }) => {
      const { hasModule } = useTenantContext();
      const canRent = hasModule("mod_rentals");
      const canSale = hasModule("mod_sales");

      return (
        <div className="flex flex-col h-full bg-gray-50 overflow-hidden">
          <MolDetailHeaderBar
            onBack={onBack}
            backTitle="Înapoi la Rapoarte Agenți"
            entityId={row.displayId}
            centerSlot={
              <div className="flex-1 min-w-0 px-3 sm:px-4 flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-full overflow-hidden border border-gray-200 bg-brand-navy/5 flex items-center justify-center shrink-0">
                  {row.member.photoURL ? (
                    <img
                      src={row.member.photoURL}
                      alt={row.member.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-[12px] sm:text-[10px] font-semibold text-brand-navy uppercase select-none">
                      {getMemberInitials(row)}
                    </span>
                  )}
                </div>
                <h2 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy truncate tracking-tight leading-tight">
                  {row.member.name}
                </h2>
                {isLoading && (
                  <Loader2 size={13} className="animate-spin text-brand-gold shrink-0" />
                )}
              </div>
            }
            rightSlot={
              <div className="flex items-center gap-2 pr-3 max-w-[320px]">
                <ActiveFilterTagsBar
                  tags={activeFilterTags}
                  onRemoveTag={onRemoveFilterTag}
                  onOpenDrawer={onOpenFilterDrawer}
                />
                <MolFilterTriggerButton
                  isOpen={isFilterDrawerOpen}
                  activeCount={activeFilterCount}
                  title="Filtrare perioadă"
                  onClick={onOpenFilterDrawer}
                />
              </div>
            }
          />

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
            <div className="max-w-7xl mx-auto space-y-5">
              {/* Row 1: Lead-uri */}
              <OrgAdministrativAgentReportSection
                title="Lead-uri"
                subtitle="Statusuri, rată de închidere, conversie și evoluție"
                icon={<UserPlus size={15} />}
                statusChart={row.charts.leads}
                closureChart={row.closureCharts.leads}
                conversionChart={row.conversionCharts.leads}
                evolutionPoints={row.evolution.leads}
                closureSubtitle="Rată de finalizare (lead-uri închise / total)"
                conversionSubtitle="Rată de conversie (convertite / total)"
                canRent={canRent}
                canSale={canSale}
              />

              {/* Row 2: Cereri */}
              <OrgAdministrativAgentReportSection
                title="Cereri"
                subtitle="Statusuri, rată de închidere, conversie și evoluție"
                icon={<ClipboardList size={15} />}
                statusChart={row.charts.cereri}
                closureChart={row.closureCharts.cereri}
                conversionChart={row.conversionCharts.cereri}
                evolutionPoints={row.evolution.cereri}
                closureSubtitle="Rată de finalizare (cereri închise / total)"
                conversionSubtitle="Rată de conversie (convertite / total)"
                canRent={canRent}
                canSale={canSale}
              />

              {/* Row 3: Proprietăți */}
              <OrgAdministrativAgentReportSection
                title="Proprietăți"
                subtitle="Statusuri, rată de închidere, conversie și evoluție"
                icon={<Building2 size={15} />}
                statusChart={row.charts.properties}
                closureChart={row.closureCharts.properties}
                conversionChart={row.conversionCharts.properties}
                evolutionPoints={row.evolution.properties}
                closureSubtitle="Rată de finalizare (proprietăți închise / total)"
                conversionSubtitle="Rată de conversie (convertite / total)"
                canRent={canRent}
                canSale={canSale}
              />
            </div>
          </div>
        </div>
      );
    }
  );

OrgAdministrativAgentReportDetail.displayName = "OrgAdministrativAgentReportDetail";
