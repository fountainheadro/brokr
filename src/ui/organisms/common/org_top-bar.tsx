import React, { useRef } from "react";
import { Bell, Menu } from "lucide-react";
import { AtmButton } from "../../atoms/common/atm_button";
import { MolSearchField } from "../../molecules/common/mol_search-field";
import { useScrollDirectionHeader } from "../../../hooks/useScrollDirectionHeader";

export interface OrgTopBarProps {
  title?: string;
  breadcrumbs?: React.ReactNode;
  onMobileMenuToggle?: () => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  notificationCount?: number;
  onNotificationClick?: () => void;
  rightActions?: React.ReactNode;
  userMenu?: React.ReactNode;
  className?: string;
}

export const OrgTopBar: React.FC<OrgTopBarProps> = ({
  title,
  breadcrumbs,
  onMobileMenuToggle,
  searchValue,
  onSearchChange,
  notificationCount = 0,
  onNotificationClick,
  rightActions,
  userMenu,
  className = "",
}) => {
  const headerRef = useRef<HTMLElement | null>(null);
  const isHeaderVisible = useScrollDirectionHeader({ headerRef });

  return (
    <header
      ref={headerRef}
      className={`h-[64px] sm:h-14 shrink-0 bg-white border-b border-gray-200 ${
        onMobileMenuToggle ? "pl-0 pr-4 md:px-6" : "px-6"
      } flex items-center justify-between gap-4 relative z-20 select-none transition-[margin-top,opacity] duration-200 ease-out will-change-[margin-top] ${
        isHeaderVisible
          ? "mt-0 opacity-100"
          : "-mt-[64px] sm:-mt-14 opacity-0 pointer-events-none"
      } ${className}`}
    >
      {/* Left: Mobile menu button + Title/Breadcrumb */}
      <div className="flex items-center gap-3 h-full min-w-0 flex-1">
        {onMobileMenuToggle && (
          <button
            type="button"
            onClick={onMobileMenuToggle}
            className="flex md:hidden h-full aspect-square items-center justify-center border-r border-gray-200 bg-white text-gray-500 hover:text-brand-navy hover:bg-gray-50 cursor-pointer transition-colors shrink-0 focus:outline-none"
            aria-label="Deschide meniu"
          >
            <Menu size={18} />
          </button>
        )}

        {breadcrumbs ? (
          breadcrumbs
        ) : title ? (
          <h1 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy truncate tracking-tight">
            {title}
          </h1>
        ) : null}
      </div>

      {/* Center: Search Field (Desktop) */}
      {onSearchChange && (
        <div className="hidden lg:block w-72 max-w-xs">
          <MolSearchField
            value={searchValue || ""}
            onChange={(e) => onSearchChange(e.target.value)}
            onClear={() => onSearchChange("")}
            placeholder="Caută..."
          />
        </div>
      )}

      {/* Right: Actions, Notifications, User */}
      <div className="flex items-center h-full gap-3 shrink-0">
        {rightActions}

        {onNotificationClick && (
          <>
            <button
              type="button"
              onClick={onNotificationClick}
              aria-label="Notificări"
              className="flex md:hidden h-full aspect-square items-center justify-center border-l border-gray-200 bg-white text-gray-600 hover:text-brand-navy hover:bg-gray-50 cursor-pointer transition-colors shrink-0 focus:outline-none relative"
            >
              <span className="relative inline-flex items-center justify-center">
                <Bell size={16} className="shrink-0 block" />
                {notificationCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums">
                    {notificationCount > 9 ? "9+" : notificationCount}
                  </span>
                )}
              </span>
            </button>

            <div className="relative hidden md:block">
              <AtmButton
                variant="icon"
                size="sm"
                onClick={onNotificationClick}
                aria-label="Notificări"
              >
                <Bell size={15} />
              </AtmButton>
              {notificationCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white font-mono text-[11px] sm:text-[9px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums">
                  {notificationCount > 9 ? "9+" : notificationCount}
                </span>
              )}
            </div>
          </>
        )}

        {userMenu}
      </div>
    </header>
  );
};
