import React, { useMemo } from "react";
import { Headphones, Loader2, UserPlus } from "lucide-react";
import type { CallCenterReportRow } from "../../../core/agency/svc_admin-workspace-call-center-reports";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { MolDetailHeaderBar } from "../../molecules/common/mol_detail-header-bar";
import { MolFilterTriggerButton } from "../../molecules/common/mol_filter-trigger-button";
import { ActiveFilterTagsBar, type BaseFilterTag } from "../../../components/ActiveFilterTagsBar";
import {
  OrgAdministrativCallCenterReportSection,
  type CallCenterDonutSpec,
} from "./org_admin-workspace-call-center-report-section";

export interface OrgAdministrativCallCenterReportDetailProps {
  row: CallCenterReportRow;
  isLoading?: boolean;
  activeFilterTags: BaseFilterTag[];
  activeFilterCount: number;
  isFilterDrawerOpen: boolean;
  onRemoveFilterTag: () => void;
  onOpenFilterDrawer: () => void;
  onBack: () => void;
}

function getOperatorInitials(row: CallCenterReportRow): string {
  const first = row.member.firstName?.trim() || "";
  const last = row.member.lastName?.trim() || "";
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  const clean = (row.member.name || row.member.email || "?").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

/**
 * Individual Call Center operator report page (`Administrativ -> Rapoarte -> Call Center -> Detalii operator`),
 * mirroring `OrgAdministrativAgentReportDetail` verbatim with two stacked sections:
 * 1. Solicitări (Platforme imobiliare, Social media, Alte surse + Evoluție)
 * 2. Lead-uri (Lead-uri după sursă, Lead-uri distribuite, Solicitări convertite în Lead-uri + Evoluție)
 */
export const OrgAdministrativCallCenterReportDetail: React.FC<OrgAdministrativCallCenterReportDetailProps> =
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

      const solicitariDonuts = useMemo<
        readonly [CallCenterDonutSpec, CallCenterDonutSpec, CallCenterDonutSpec]
      >(
        () => [
          {
            id: "solicitari-portals",
            title: "Platforme imobiliare",
            subtitle: "Platforme activate în Configurare → Publicare",
            chart: row.solicitari.portalsChart,
            mode: "total",
            centerLabel: "Total",
            showLegendWhenEmpty: true,
            emptyMessage: "Nicio platformă de publicare activată în Configurare → Publicare.",
          },
          {
            id: "solicitari-social",
            title: "Social media",
            subtitle: "Platforme activate în Configurare → Social media",
            chart: row.solicitari.socialMediaChart,
            mode: "total",
            centerLabel: "Total",
            showLegendWhenEmpty: true,
            emptyMessage: "Nicio platformă social media activată în Configurare → Social media.",
          },
          {
            id: "solicitari-other",
            title: "Alte surse",
            subtitle: "Telefon, Email, Vizită, Altele",
            chart: row.solicitari.otherSourcesChart,
            mode: "total",
            centerLabel: "Total",
            showLegendWhenEmpty: true,
          },
        ],
        [row.solicitari]
      );

      const leadsDonuts = useMemo<
        readonly [CallCenterDonutSpec, CallCenterDonutSpec, CallCenterDonutSpec]
      >(
        () => [
          {
            id: "leads-by-source",
            title: "Lead-uri după sursă",
            subtitle: "Platforme imobiliare, Social media și Alte surse",
            chart: row.leads.bySourceChart,
            mode: "total",
            centerLabel: "Total",
            showLegendWhenEmpty: true,
          },
          {
            id: "leads-distributed",
            title: "Lead-uri distribuite",
            subtitle: "Distribuite către agenți vs. nedistribuite",
            chart: row.leads.distributedChart,
            mode: "rate",
            primarySegmentStatus: "Distribuite",
            centerLabel: "Distribuite",
            showLegendWhenEmpty: true,
          },
          {
            id: "leads-converted-solicitari",
            title: "Solicitări convertite în Lead-uri",
            subtitle: "Solicitări înregistrate care au generat un Lead",
            chart: row.leads.convertedFromSolicitariChart,
            mode: "rate",
            primarySegmentStatus: "CuLeadCreat",
            centerLabel: "Conversie",
            showLegendWhenEmpty: true,
          },
        ],
        [row.leads]
      );

      return (
        <div className="flex flex-col h-full bg-gray-50 overflow-hidden">
          <MolDetailHeaderBar
            onBack={onBack}
            backTitle="Înapoi la Rapoarte Call Center"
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
                    <span className="text-[11px] sm:text-[10px] font-semibold text-brand-navy uppercase select-none">
                      {getOperatorInitials(row)}
                    </span>
                  )}
                </div>
                <h2 className="font-title text-[15px] sm:text-[14px] font-semibold text-brand-navy truncate tracking-tight leading-tight">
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
              {/* Section 1: Solicitări */}
              <OrgAdministrativCallCenterReportSection
                title="Solicitări"
                subtitle="Distribuție după sursă (platforme imobiliare, social media, alte surse) și evoluție în timp"
                icon={<Headphones size={15} />}
                donuts={solicitariDonuts}
                evolution={row.solicitari.evolution}
                evolutionSubtitle="Evoluția solicitărilor în timp (Platforme imobiliare, Social media, Alte surse)"
                canRent={canRent}
                canSale={canSale}
              />

              {/* Section 2: Lead-uri */}
              <OrgAdministrativCallCenterReportSection
                title="Lead-uri"
                subtitle="Sursă, distribuire către agenți, conversie din solicitări și evoluție în timp"
                icon={<UserPlus size={15} />}
                donuts={leadsDonuts}
                evolution={row.leads.evolution}
                evolutionSubtitle="Evoluția lead-urilor noi înregistrate în timp (Platforme imobiliare, Social media, Alte surse)"
                canRent={canRent}
                canSale={canSale}
              />
            </div>
          </div>
        </div>
      );
    }
  );

OrgAdministrativCallCenterReportDetail.displayName = "OrgAdministrativCallCenterReportDetail";
