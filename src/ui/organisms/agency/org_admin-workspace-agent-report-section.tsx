import React, { useMemo, useState } from "react";
import type {
  DashboardEntityChartData,
  DashboardVerticalFilter,
} from "../../../core/news/typ_news";
import type { AgentReportEvolutionPoint } from "../../../core/agency/svc_admin-workspace-reports";
import { MolReportDonutPanel } from "../../molecules/dashboard/mol_report-donut-panel";
import { MolReportEvolutionAreaChart } from "../../molecules/dashboard/mol_report-evolution-area-chart";

export interface OrgAdministrativAgentReportSectionProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  statusChart: DashboardEntityChartData;
  closureChart: DashboardEntityChartData;
  conversionChart: DashboardEntityChartData;
  evolutionPoints: AgentReportEvolutionPoint[];
  closureSubtitle: string;
  conversionSubtitle: string;
  canRent?: boolean;
  canSale?: boolean;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: DashboardVerticalFilter; label: string }> = [
  { key: "total", label: "Total" },
  { key: "rent", label: "Închirieri" },
  { key: "sale", label: "Vânzări" },
];

/**
 * Full-width entity report section (`Lead-uri`, `Cereri`, or `Proprietăți`) for
 * `Administrativ -> Rapoarte -> Agenți -> Detalii`:
 * - Classic Dashboard-style header with a single `Total | Închirieri | Vânzări` toggle
 *   controlling `Statusuri`, `Închidere`, and `Conversie`.
 * - Top sub-row: 3 gray-bordered columns (`Statusuri` | `Închidere` | `Conversie`).
 * - Bottom sub-row separated by a classic gray border: `Evoluție` area chart (`Total`, `Închirieri`, `Vânzări`).
 */
export const OrgAdministrativAgentReportSection: React.FC<OrgAdministrativAgentReportSectionProps> =
  React.memo(
    ({
      title,
      subtitle,
      icon,
      statusChart,
      closureChart,
      conversionChart,
      evolutionPoints,
      closureSubtitle,
      conversionSubtitle,
      canRent = true,
      canSale = true,
    }) => {
      const [filter, setFilter] = useState<DashboardVerticalFilter>("total");

      const visibleFilters = useMemo(
        () =>
          FILTER_OPTIONS.filter((opt) =>
            opt.key === "rent" ? canRent : opt.key === "sale" ? canSale : true
          ),
        [canRent, canSale]
      );

      const activeStatusDist = statusChart[filter] || statusChart.total;
      const activeClosureDist = closureChart[filter] || closureChart.total;
      const activeConversionDist = conversionChart[filter] || conversionChart.total;

      return (
        <section className="bg-white border border-gray-200 rounded-lg shadow-2xs overflow-hidden">
          {/* Main section header matching Dashboard cards */}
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

            <div
              className="inline-flex items-center bg-gray-100 p-0.5 rounded-md border border-gray-200/80 shrink-0"
              role="group"
              aria-label={`Filtru ${title}`}
            >
              {visibleFilters.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`px-2 py-1 text-[13px] sm:text-[11px] rounded font-medium transition-colors cursor-pointer select-none ${
                    filter === opt.key
                      ? "bg-brand-navy text-white shadow-2xs"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 1 inside section: Statusuri | Închidere | Conversie separated by classic gray borders */}
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-gray-200">
            <MolReportDonutPanel
              title="Statusuri"
              subtitle="Distribuție pe statusuri CRM"
              distribution={activeStatusDist}
              mode="total"
              centerLabel="Total"
            />
            <MolReportDonutPanel
              title="Închidere"
              subtitle={closureSubtitle}
              distribution={activeClosureDist}
              mode="rate"
              primarySegmentStatus="Inchise"
              centerLabel="Închidere"
            />
            <MolReportDonutPanel
              title="Conversie"
              subtitle={conversionSubtitle}
              distribution={activeConversionDist}
              mode="rate"
              primarySegmentStatus="Convertit"
              centerLabel="Conversie"
            />
          </div>

          {/* Row 2 inside section: Evoluție area chart separated by classic gray border */}
          <div className="border-t border-gray-200">
            <MolReportEvolutionAreaChart
              title="Evoluție"
              subtitle={`Evoluție ${title.toLowerCase()} în timp (Total, Închirieri, Vânzări)`}
              points={evolutionPoints}
              canRent={canRent}
              canSale={canSale}
            />
          </div>
        </section>
      );
    }
  );

OrgAdministrativAgentReportSection.displayName = "OrgAdministrativAgentReportSection";
