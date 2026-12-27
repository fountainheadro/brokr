import React from "react";
import { Building2, Users, HardDrive, Cpu, ChevronRight } from "lucide-react";
import { AtmPlatformBadge, PlatformTenantStatus } from "../../atoms/platform/atm_platform-badge";
import { AtmProgressBar } from "../../atoms/common/atm_progress-bar";

export interface OrgTenantStatusCardProps {
  agencyName: string;
  subdomain: string;
  status: PlatformTenantStatus;
  planName: string;
  agentsCount: number;
  maxAgents: number;
  aiTokensUsed: number;
  aiTokensLimit: number;
  storageMbUsed: number;
  storageMbLimit: number;
  onManageClick?: () => void;
  className?: string;
}

/**
 * Platform-level tenant status card summarizing active agents, AI tokens,
 * and document storage quotas in the LeadCard structural aesthetic.
 */
export const OrgTenantStatusCard: React.FC<OrgTenantStatusCardProps> = React.memo(({
  agencyName,
  subdomain,
  status,
  planName,
  agentsCount,
  maxAgents,
  aiTokensUsed,
  aiTokensLimit,
  storageMbUsed,
  storageMbLimit,
  onManageClick,
  className = "",
}) => {
  return (
    <div
      className={`bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md transition-all group flex flex-col overflow-hidden shadow-xs ${className}`}
    >
      {/* Top Meta Header Bar (LeadCard pattern) */}
      <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
            <Building2 size={14} />
          </div>
          <div className="min-w-0">
            <h4 className="font-title text-[15px] sm:text-[13px] font-semibold text-gray-900 group-hover:text-brand-navy truncate tracking-tight">
              {agencyName}
            </h4>
            <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">{subdomain}.ourcrm.com</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-title text-[13px] sm:text-[11px] font-normal text-brand-navy bg-brand-gold/15 border border-brand-gold/30 px-2 py-0.5 leading-snug rounded">
            {planName}
          </span>
          <AtmPlatformBadge status={status} />
        </div>
      </div>

      {/* Quotas & Usage Metrics Body */}
      <div className="p-4 flex-1 flex flex-col gap-3 bg-white text-[13px] sm:text-xs">
        {/* Agents */}
        <div>
          <div className="flex items-center justify-between text-[13px] sm:text-[11px] mb-1 text-gray-600">
            <span className="flex items-center gap-1.5 font-medium">
              <Users size={12} className="text-brand-gold" />
              <span>Agenți activi</span>
            </span>
            <span className="tabular-nums font-medium text-brand-navy">
              {agentsCount} / {maxAgents}
            </span>
          </div>
          <AtmProgressBar value={agentsCount} max={maxAgents} size="sm" variant="brand" />
        </div>

        {/* AI Tokens */}
        <div>
          <div className="flex items-center justify-between text-[13px] sm:text-[11px] mb-1 text-gray-600">
            <span className="flex items-center gap-1.5 font-medium">
              <Cpu size={12} className="text-brand-gold" />
              <span>Tokeni AI lunari</span>
            </span>
            <span className="tabular-nums font-medium text-brand-navy">
              {Math.round(aiTokensUsed / 1000)}k / {Math.round(aiTokensLimit / 1000)}k
            </span>
          </div>
          <AtmProgressBar
            value={aiTokensUsed}
            max={aiTokensLimit}
            size="sm"
            variant={aiTokensLimit > 0 && aiTokensUsed / aiTokensLimit > 0.85 ? "danger" : "accent"}
          />
        </div>

        {/* Storage */}
        <div>
          <div className="flex items-center justify-between text-[13px] sm:text-[11px] mb-1 text-gray-600">
            <span className="flex items-center gap-1.5 font-medium">
              <HardDrive size={12} className="text-brand-gold" />
              <span>Stocare documente</span>
            </span>
            <span className="tabular-nums font-medium text-brand-navy">
              {storageMbUsed} MB / {storageMbLimit} MB
            </span>
          </div>
          <AtmProgressBar value={storageMbUsed} max={storageMbLimit} size="sm" variant="success" />
        </div>
      </div>

      {/* Footer Action Bar (LeadCard pattern) */}
      {onManageClick && (
        <div className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-[11px]">
          <span className="text-gray-400">Tenant activ</span>
          <button
            type="button"
            onClick={onManageClick}
            className="text-[13px] sm:text-[11px] font-semibold text-brand-navy hover:text-brand-gold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Gestionează agenția</span>
            <ChevronRight size={13} className="text-brand-gold" />
          </button>
        </div>
      )}
    </div>
  );
});

OrgTenantStatusCard.displayName = "OrgTenantStatusCard";
