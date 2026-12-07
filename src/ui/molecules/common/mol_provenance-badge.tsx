import React from "react";
import type { TransactionSection } from "../../../services/leadsService";

export interface MolLeadRoleBadgeProps {
  transactionSection: TransactionSection;
  leadRole: string;
}

export const MolLeadRoleBadge: React.FC<MolLeadRoleBadgeProps> = React.memo(
  ({ transactionSection, leadRole }) => {
    const colorClass =
      leadRole === "Proprietar"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : transactionSection === "Inchiriere"
          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
          : "bg-blue-50 text-blue-800 border-blue-200";

    const roleLabel =
      leadRole === "Proprietar"
        ? " · Proprietar"
        : leadRole === "Chirias"
          ? " · Chiriaș"
          : " · Cumpărător";

    return (
      <span
        className={`text-[10px] font-normal px-2 py-0.5 rounded border tracking-wide uppercase shrink-0 leading-none ${colorClass}`}
      >
        {transactionSection === "Inchiriere" ? "Închirieri" : "Vânzări"}
        {roleLabel}
      </span>
    );
  }
);

MolLeadRoleBadge.displayName = "MolLeadRoleBadge";

export interface MolProvenanceBadgeProps {
  isDetached?: boolean;
  origin?: string;
  sourceGlobalId?: string;
  sharedLeadId?: string;
}

/**
 * Displays the Copy-on-Write isolation status of an agency property copy:
 * - "Piață 1:1": Unmodified live pointer to Global Pool
 * - "Modificat în agenție": Detached private agency fork of a Global Pool listing
 * - "Privat agenție": Created or imported directly inside this agency only
 */
export const MolProvenanceBadge: React.FC<MolProvenanceBadgeProps> = React.memo(
  ({ isDetached, origin, sourceGlobalId, sharedLeadId }) => {
    const isUnmodifiedGlobalPointer =
      isDetached === false && Boolean(sourceGlobalId || sharedLeadId);
    const isModifiedGlobalFork = !isUnmodifiedGlobalPointer && origin === "global_pool_import";

    const colorClass = isUnmodifiedGlobalPointer
      ? "bg-sky-50 text-sky-700 border-sky-200"
      : isModifiedGlobalFork
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-slate-50 text-slate-600 border-slate-200";

    const title = isUnmodifiedGlobalPointer
      ? "Copie 1:1 din Piața Imobiliară (se separă automat privat pentru agenție la prima modificare)"
      : isModifiedGlobalFork
        ? "Copie separată și modificată privat în agenție — modificările nu afectează Piața Imobiliară sau alte agenții"
        : "Înregistrare privată exclusiv în baza agenției tale";

    const label = isUnmodifiedGlobalPointer
      ? "Piață 1:1"
      : isModifiedGlobalFork
        ? "Modificat în agenție"
        : "Privat agenție";

    return (
      <span
        className={`hidden sm:inline-flex text-[10px] font-medium px-2 py-0.5 rounded border tracking-wide shrink-0 leading-none ${colorClass}`}
        title={title}
      >
        {label}
      </span>
    );
  }
);

MolProvenanceBadge.displayName = "MolProvenanceBadge";
