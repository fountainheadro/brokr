import React from "react";

export interface MolPageHeaderBarProps {
  /** Leading icon element (16px lucide icon or wrapped node) */
  icon: React.ReactNode;
  /** Page section title */
  title: string;
  /** Optional title color class (defaults to `text-brand-navy`) */
  titleClassName?: string;
  /** Total item count displayed in the pill badge next to the title */
  totalCount: number;
  /** Optional suffix after count (defaults to `"total"`) */
  countSuffix?: string;
  /** Right-aligned controls (search input, CTA button, etc.) */
  rightSlot?: React.ReactNode;
}

/**
 * Standardized 42px white CRM page header bar molecule shared across
 * Leads, Properties, Contacts, Staff, and Calendar views.
 */
export const MolPageHeaderBar: React.FC<MolPageHeaderBarProps> = React.memo(
  ({
    icon,
    title,
    titleClassName = "text-brand-navy",
    totalCount,
    countSuffix = "total",
    rightSlot,
  }) => (
    <div className="bg-white border-b border-gray-200 shrink-0 h-[42px] min-h-[42px] max-h-[42px] box-border px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        {icon}
        <div className="flex items-center gap-2 min-w-0">
          <h2
            className={`font-title text-[16px] sm:text-[15px] font-semibold tracking-tight ${titleClassName} truncate leading-tight`}
          >
            {title}
          </h2>
          <span className="text-[12px] sm:text-[11px] font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded tabular-nums leading-none shrink-0">
            {totalCount} {countSuffix}
          </span>
        </div>
      </div>

      {rightSlot}
    </div>
  )
);

MolPageHeaderBar.displayName = "MolPageHeaderBar";
