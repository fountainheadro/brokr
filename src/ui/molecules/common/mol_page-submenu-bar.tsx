import React from "react";

export interface MolPageSubmenuBarProps {
  /** Left-aligned primary content (tabs, status radio group, etc.) */
  leftSlot?: React.ReactNode;
  /** Right-aligned secondary actions (filters, sort, export, quick buttons) */
  rightSlot?: React.ReactNode;
  /** Surface background variant matching list, detail, and admin pages */
  surface?: "transparent" | "muted" | "white";
  /** Height variant: "detail" uses 48px on mobile matching main menu sub-item height */
  variant?: "default" | "detail";
  /** Optional extra utility classes (e.g., `select-none`, `z-20`) */
  className?: string;
  /** Optional direct children when custom flex layout is needed */
  children?: React.ReactNode;
}

/**
 * Standardized 42px horizontal submenu bar molecule shared across CRM list views,
 * detail views, and admin tabs, guaranteeing uniform height, bottom border, and padding.
 */
export const MolPageSubmenuBar: React.FC<MolPageSubmenuBarProps> = ({
  leftSlot,
  rightSlot,
  surface = "transparent",
  variant = "default",
  className = "",
  children,
}) => {
  const bgClass =
    surface === "white"
      ? "bg-white"
      : surface === "muted"
        ? "bg-gray-50"
        : "bg-transparent";

  const heightClass = "h-[48px] min-h-[48px] max-h-[48px] sm:h-12 sm:min-h-12 sm:max-h-12";
  const paddingClass = variant === "detail" ? "py-2 px-2" : "px-4 sm:px-6";

  return (
    <div
      className={`${bgClass} border-b border-gray-200 shrink-0 ${paddingClass} ${heightClass} box-border flex items-center justify-between gap-2 overflow-hidden ${className}`.trim()}
    >
      {children ?? (
        <>
          {leftSlot}
          {rightSlot}
        </>
      )}
    </div>
  );
};

MolPageSubmenuBar.displayName = "MolPageSubmenuBar";
