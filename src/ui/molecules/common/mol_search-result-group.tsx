import React from "react";

export interface MolSearchResultSectionProps {
  headerClassName: string;
  icon: React.ReactNode;
  title: string;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
}

export const MolSearchResultSection: React.FC<MolSearchResultSectionProps> = React.memo(
  ({ headerClassName, icon, title, rightAction, children }) => (
    <div>
      <div
        className={`px-4 py-2 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider border-b flex items-center justify-between ${headerClassName}`}
      >
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        {rightAction}
      </div>
      <div className="divide-y divide-gray-50">{children}</div>
    </div>
  )
);

MolSearchResultSection.displayName = "MolSearchResultSection";

export interface MolSearchResultRowProps {
  onClick: () => void;
  rowHoverClassName: string;
  iconBoxClassName: string;
  icon: React.ReactNode;
  title: string;
  codeBadge?: string;
  codeBadgeIcon?: React.ReactNode;
  codeBadgeClassName?: string;
  subtitle?: React.ReactNode;
  trailing: React.ReactNode;
}

export const MolSearchResultRow: React.FC<MolSearchResultRowProps> = React.memo(
  ({
    onClick,
    rowHoverClassName,
    iconBoxClassName,
    icon,
    title,
    codeBadge,
    codeBadgeIcon,
    codeBadgeClassName = "bg-gray-100 text-gray-700 border-gray-200",
    subtitle,
    trailing,
  }) => (
    <div
      onClick={onClick}
      className={`w-full px-4 py-2 flex items-center justify-between transition-colors cursor-pointer text-left select-none ${rowHoverClassName}`}
    >
      <div className="flex-1 flex items-center gap-3 min-w-0 pr-3">
        <div
          className={`w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border flex items-center justify-center shrink-0 ${iconBoxClassName}`}
        >
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] sm:text-xs font-semibold text-gray-900 truncate flex items-center gap-2">
            <span className="truncate">{title}</span>
            {codeBadge && (
              <span
                className={`inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-sans font-normal tabular-nums px-1.5 py-0 rounded border shrink-0 ${codeBadgeClassName}`}
              >
                {codeBadgeIcon}
                <span>{codeBadge.replace(/^#+/, "")}</span>
              </span>
            )}
          </div>
          {subtitle && (
            <div className="text-[13px] sm:text-[11px] text-gray-500 font-normal truncate flex items-center gap-2 mt-1">
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {trailing}
    </div>
  )
);

MolSearchResultRow.displayName = "MolSearchResultRow";
