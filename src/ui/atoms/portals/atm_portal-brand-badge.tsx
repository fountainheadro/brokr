import React from "react";
import type { PortalCatalogEntry } from "../../../core/portals/cfg_portal-catalog";

export interface AtmPortalBrandBadgeProps {
  entry: Pick<
    PortalCatalogEntry,
    "shortCode" | "accentBgClass" | "accentTextClass" | "accentBorderClass"
  >;
  size?: "sm" | "md";
}

export const AtmPortalBrandBadge: React.FC<AtmPortalBrandBadgeProps> = React.memo(
  ({ entry, size = "md" }) => {
    const sizeClasses =
      size === "sm"
        ? "h-[44px] sm:h-8 w-[44px] sm:w-8 rounded-lg text-[12px] sm:text-[10px]"
        : "h-10 w-10 rounded-xl text-[13px] sm:text-[11px]";

    return (
      <div
        className={`inline-flex shrink-0 items-center justify-center border font-bold tracking-tight ${sizeClasses} ${entry.accentBgClass} ${entry.accentTextClass} ${entry.accentBorderClass}`}
      >
        {entry.shortCode}
      </div>
    );
  }
);

AtmPortalBrandBadge.displayName = "AtmPortalBrandBadge";
