import React from "react";

export interface AtmEntityIdBadgeProps {
  /** Permanent sequential entity identifier (e.g., LR12, PR45, C8, S3) */
  id: string;
  /** Optional prefix character shown before the identifier */
  prefix?: string;
  /** Optional additional utility classes */
  className?: string;
}

/**
 * Full-height header cell atom displaying a selectable tabular-nums CRM entity ID.
 * Composed into `MolDetailHeaderBar` on the right edge of detail headers.
 */
export const AtmEntityIdBadge: React.FC<AtmEntityIdBadgeProps> = React.memo(
  ({ id, prefix = "#", className = "" }) => (
    <div
      className={`h-full px-4 flex items-center justify-center border-l border-gray-200 shrink-0 select-text ${className}`.trim()}
    >
      <span className="text-[11px] sm:text-[10px] font-normal text-brand-navy tabular-nums leading-none">
        {prefix}
        {id}
      </span>
    </div>
  )
);

AtmEntityIdBadge.displayName = "AtmEntityIdBadge";
