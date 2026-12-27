import React, { useState } from "react";
import type {
  DashboardEntityChartData,
  DashboardVerticalFilter,
} from "../../../core/news/typ_news";
import type { CallCenterEvolutionByTransaction } from "../../../core/agency/utl_report-time-buckets";
import { MolReportDonutPanel } from "../../molecules/dashboard/mol_report-donut-panel";
import { MolReportVerticalTabs } from "../../molecules/dashboard/mol_report-vertical-tabs";
import { MolReportCategoryEvolutionChart } from "../../molecules/dashboard/mol_report-category-evolution-chart";

export interface CallCenterDonutSpec {
  id: string;
  title: string;
  subtitle: string;
  chart: DashboardEntityChartData;
  mode?: "total" | "rate";
  primarySegmentStatus?: string;
  centerLabel?: string;
  emptyMessage?: string;
  showLegendWhenEmpty?: boolean;
}

export interface OrgAdministrativCallCenterReportSectionProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  donuts: readonly [CallCenterDonutSpec, CallCenterDonutSpec, CallCenterDonutSpec];
  evolution: CallCenterEvolutionByTransaction;
  evolutionSubtitle: string;
  canRent?: boolean;
  canSale?: boolean;
}

interface CallCenterDonutColumnProps {
  spec: CallCenterDonutSpec;
  canRent: boolean;
  canSale: boolean;
}

const CallCenterDonutColumn: React.FC<CallCenterDonutColumnProps> = React.memo(
  ({ spec, canRent, canSale }) => {
    const [filter, setFilter] = useState<DashboardVerticalFilter>("total");
    const activeDistribution = spec.chart[filter] || spec.chart.total;

    return (
      <MolReportDonutPanel
        title={spec.title}
        subtitle={spec.subtitle}
        distribution={activeDistribution}
        mode={spec.mode || "total"}
        primarySegmentStatus={spec.primarySegmentStatus}
        centerLabel={spec.centerLabel}
        emptyMessage={spec.emptyMessage}
        showLegendWhenEmpty={spec.showLegendWhenEmpty ?? true}
        headerRight={
          <MolReportVerticalTabs
            value={filter}
            onChange={setFilter}
            ariaLabel={`Filtru ${spec.title}`}
            canRent={canRent}
            canSale={canSale}
            compact
          />
        }
      />
    );
  }
);

CallCenterDonutColumn.displayName = "CallCenterDonutColumn";

/**
 * Full-width Call Center report section (`Solicitări` or `Lead-uri`) for
 * `Administrativ -> Rapoarte -> Call Center -> Detalii operator`:
 * - Exact visual parity with `OrgAdministrativAgentReportSection`
 * - Row 1: 3 gray-divided donut panels, each with its own `Total | Închirieri | Vânzări` tabs
 * - Row 2: Gray-bordered `Evoluție` line chart with its own `Total | Închirieri | Vânzări` tabs
 *   and previous-period comparison toggle.
 */
export const OrgAdministrativCallCenterReportSection: React.FC<OrgAdministrativCallCenterReportSectionProps> =
  React.memo(
    ({
      title,
      subtitle,
      icon,
      donuts,
      evolution,
      evolutionSubtitle,
      canRent = true,
      canSale = true,
    }) => {
      return (
        <section className="bg-white border border-gray-200 rounded-lg shadow-2xs overflow-hidden">
          {/* Main section header matching Agent Reports & Dashboard cards */}
          <div className="px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 bg-white">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
                {icon}
              </span>
              <div className="min-w-0">
                <h3 className="font-title text-[16px] sm:text-[14px] font-bold text-brand-navy leading-tight truncate">
                  {title}
                </h3>
                <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">{subtitle}</p>
              </div>
            </div>
          </div>

          {/* Row 1: 3 donut panels separated by classic gray borders */}
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-gray-200">
            {donuts.map((spec) => (
              <CallCenterDonutColumn
                key={spec.id}
                spec={spec}
                canRent={canRent}
                canSale={canSale}
              />
            ))}
          </div>

          {/* Row 2: Evoluție line chart separated by classic gray border */}
          <div className="border-t border-gray-200">
            <MolReportCategoryEvolutionChart
              title="Evoluție"
              subtitle={evolutionSubtitle}
              evolution={evolution}
              canRent={canRent}
              canSale={canSale}
            />
          </div>
        </section>
      );
    }
  );

OrgAdministrativCallCenterReportSection.displayName = "OrgAdministrativCallCenterReportSection";
