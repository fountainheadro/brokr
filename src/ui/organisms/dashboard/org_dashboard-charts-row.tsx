import React, { useState } from "react";
import { UserPlus, ClipboardList, Building2 } from "lucide-react";
import type {
  AgentDashboardPayload,
  DashboardVerticalFilter,
} from "../../../core/news/typ_news";
import { MolStatusDonutCard } from "../../molecules/dashboard/mol_status-donut-card";

export interface OrgDashboardChartsRowProps {
  charts: AgentDashboardPayload["charts"];
  enabledVerticals: AgentDashboardPayload["enabledVerticals"];
}

export const OrgDashboardChartsRow: React.FC<OrgDashboardChartsRowProps> = React.memo(
  ({ charts, enabledVerticals }) => {
    // Strictly independent per-card filters, each defaulting to "total"
    const [leadsFilter, setLeadsFilter] = useState<DashboardVerticalFilter>("total");
    const [cereriFilter, setCereriFilter] = useState<DashboardVerticalFilter>("total");
    const [propertiesFilter, setPropertiesFilter] = useState<DashboardVerticalFilter>("total");

    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MolStatusDonutCard
          title="Lead-uri"
          subtitle="Distribuție pe statusuri CRM"
          icon={<UserPlus size={15} />}
          data={charts.leads}
          filter={leadsFilter}
          onFilterChange={setLeadsFilter}
          canRent={enabledVerticals.rent}
          canSale={enabledVerticals.sale}
        />
        <MolStatusDonutCard
          title="Cereri"
          subtitle="Distribuție pe statusuri CRM"
          icon={<ClipboardList size={15} />}
          data={charts.cereri}
          filter={cereriFilter}
          onFilterChange={setCereriFilter}
          canRent={enabledVerticals.rent}
          canSale={enabledVerticals.sale}
        />
        <MolStatusDonutCard
          title="Proprietăți"
          subtitle="Distribuție pe statusuri CRM"
          icon={<Building2 size={15} />}
          data={charts.properties}
          filter={propertiesFilter}
          onFilterChange={setPropertiesFilter}
          canRent={enabledVerticals.rent}
          canSale={enabledVerticals.sale}
        />
      </div>
    );
  }
);

OrgDashboardChartsRow.displayName = "OrgDashboardChartsRow";
