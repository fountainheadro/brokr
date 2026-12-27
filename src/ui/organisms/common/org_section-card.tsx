import React from "react";

export interface OrgSectionCardProps {
  /** Optional header title displayed in the subtle gray top meta bar. */
  title?: React.ReactNode;
  /** Optional subtitle rendered below the header title. */
  subtitle?: React.ReactNode;
  /** Optional leading icon placed next to the header title. */
  icon?: React.ReactNode;
  /** Optional right-aligned header slot (e.g. badges, status pills, or compact actions). */
  headerRight?: React.ReactNode;
  /** Main body content rendered inside the white card area. */
  children: React.ReactNode;
  /** Optional subtle footer bar matching the LeadCard footer anatomy. */
  footer?: React.ReactNode;
  /** Override body padding (defaults to `p-4`). */
  bodyClassName?: string;
  /** Additional classes for the outer card wrapper. */
  className?: string;
  /** Optional click handler for interactive summary cards. */
  onClick?: () => void;
}

/**
 * Reusable Atomic Organism card following the standard LeadCard visual grammar:
 * subtle `bg-gray-50/70` top bar, crisp white body, optional footer strip,
 * `rounded-xl border border-gray-200 shadow-xs`.
 */
export const OrgSectionCard: React.FC<OrgSectionCardProps> = React.memo(({
  title,
  subtitle,
  icon,
  headerRight,
  children,
  footer,
  bodyClassName = "p-4",
  className = "",
  onClick,
}) => {
  const hasHeader = Boolean(title || subtitle || icon || headerRight);

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden flex flex-col ${
        onClick ? "hover:border-brand-gold/50 hover:shadow-md transition-all cursor-pointer" : ""
      } ${className}`}
    >
      {hasHeader && (
        <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {icon && <span className="shrink-0 text-brand-gold">{icon}</span>}
            <div className="min-w-0">
              {title && (
                <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-gray-900 leading-snug truncate">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-[13px] sm:text-[11px] text-gray-500 font-normal leading-snug mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {headerRight && <div className="shrink-0 flex items-center gap-2">{headerRight}</div>}
        </div>
      )}

      <div className={`flex-1 bg-white ${bodyClassName}`}>{children}</div>

      {footer && (
        <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[13px] sm:text-xs">
          {footer}
        </div>
      )}
    </div>
  );
});

OrgSectionCard.displayName = "OrgSectionCard";
