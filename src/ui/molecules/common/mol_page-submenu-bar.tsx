import React from "react";

export interface MolPageSubmenuBarProps {
  /** Left-aligned primary content (tabs, status radio group, etc.) */
  leftSlot?: React.ReactNode;
  /** Right-aligned secondary actions (filters, sort, export, quick buttons) */
  rightSlot?: React.ReactNode;
  /** Surface background variant matching list, detail, and admin pages */
  surface?: "transparent" | "muted" | "white";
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
  className = "",
  children,
}) => {
  const bgClass =
    surface === "white"
      ? "bg-white"
      : surface === "muted"
        ? "bg-gray-50"
        : "bg-transparent";

  return (
    <div
      className={`${bgClass} border-b border-gray-200 shrink-0 px-4 sm:px-6 h-[56px] min-h-[56px] max-h-[56px] sm:h-[42px] sm:min-h-[42px] sm:max-h-[42px] box-border flex items-center justify-between gap-3 overflow-hidden ${className}`.trim()}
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
