import React from "react";
import { getRoleTagClasses } from "../../../utils/leadPresentationUtils";

export type AgencyRoleType = "Proprietar" | "Chirias" | "Cumparator" | "Agent" | "Manager";
export type AgencyTransactionSection = "Inchiriere" | "Vanzare";

export interface AtmAgencyRoleBadgeProps {
  role: AgencyRoleType | string;
  transactionSection?: AgencyTransactionSection;
  className?: string;
}

export const AtmAgencyRoleBadge: React.FC<AtmAgencyRoleBadgeProps> = ({
  role,
  transactionSection,
  className = "",
}) => {
  const normalized = String(role || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let label = role;
  let colorClass = "bg-gray-100 text-[#364153] border-gray-200 font-normal";

  if (normalized.includes("locator") || normalized.includes("landlord")) {
    label = "Locator";
    colorClass = getRoleTagClasses("Landlord", "Inchiriere");
  } else if (normalized.includes("vanzator") || normalized.includes("seller")) {
    label = "Vânzător";
    colorClass = getRoleTagClasses("Seller", "Vanzare");
  } else if (normalized.includes("proprietar") || normalized.includes("owner")) {
    const resolvedSection = transactionSection || "Inchiriere";
    label = resolvedSection === "Inchiriere" ? "Locator" : "Proprietar";
    colorClass = getRoleTagClasses("Proprietar", resolvedSection);
  } else if (normalized.includes("chiri") || normalized.includes("renter")) {
    label = "Chiriaș";
    colorClass = getRoleTagClasses("Chirias", "Inchiriere");
  } else if (normalized.includes("cump") || normalized.includes("buyer")) {
    label = "Cumpărător";
    colorClass = getRoleTagClasses("Cumparator", "Vanzare");
  } else if (normalized.includes("agent") || normalized.includes("broker")) {
    label = "Agent";
    colorClass = "bg-amber-50 text-[#364153] border-amber-200 font-normal";
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] sm:text-[10px] rounded border whitespace-nowrap shrink-0 leading-tight ${colorClass} ${className}`}
    >
      {label}
    </span>
  );
};
