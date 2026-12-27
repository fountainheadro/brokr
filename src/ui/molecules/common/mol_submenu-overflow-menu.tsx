import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";

export interface SubmenuOverflowMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  title?: string;
  onClick?: () => void;
  href?: string;
  target?: string;
  rel?: string;
  disabled?: boolean;
  variant?: "default" | "danger";
  /** When set, clicking the item expands an inline confirmation row instead of firing immediately */
  confirmLabel?: string;
}

export interface MolSubmenuOverflowMenuProps {
  items: ReadonlyArray<SubmenuOverflowMenuItem>;
  title?: string;
}

/**
 * Compact 3-dots overflow action menu used inside CRM detail submenu bars
 * to house all secondary actions beside the primary action button (`+ Activitate`, etc.).
 * Renders its dropdown in a fixed portal so it is never clipped by `overflow-hidden` bars.
 */
export const MolSubmenuOverflowMenu: React.FC<MolSubmenuOverflowMenuProps> = React.memo(
  ({ items, title = "Mai multe acțiuni" }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [pendingConfirmId, setPendingConfirmId] = useState<string | null>(null);
    const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const updatePosition = useCallback(() => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }, []);

    const closeMenu = useCallback(() => {
      setIsOpen(false);
      setPendingConfirmId(null);
    }, []);

    useEffect(() => {
      if (!isOpen) return;
      updatePosition();

      const handlePointerDown = (e: MouseEvent | TouchEvent) => {
        const target = e.target as Node | null;
        if (
          target &&
          (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
        ) {
          return;
        }
        closeMenu();
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          closeMenu();
        }
      };

      const handleReposition = () => updatePosition();

      document.addEventListener("mousedown", handlePointerDown);
      document.addEventListener("touchstart", handlePointerDown);
      document.addEventListener("keydown", handleKeyDown);
      window.addEventListener("resize", handleReposition);
      window.addEventListener("scroll", handleReposition, true);

      return () => {
        document.removeEventListener("mousedown", handlePointerDown);
        document.removeEventListener("touchstart", handlePointerDown);
        document.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("resize", handleReposition);
        window.removeEventListener("scroll", handleReposition, true);
      };
    }, [isOpen, updatePosition, closeMenu]);

    if (items.length === 0) {
      return null;
    }

    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            if (isOpen) {
              closeMenu();
            } else {
              updatePosition();
              setPendingConfirmId(null);
              setIsOpen(true);
            }
          }}
          className={`h-[40px] sm:h-7 w-[40px] sm:w-7 flex items-center justify-center rounded-md border transition-colors shrink-0 cursor-pointer shadow-2xs ${
            isOpen
              ? "border-brand-navy bg-brand-navy/5 text-brand-navy"
              : "border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy"
          }`}
          title={title}
          aria-label={title}
          aria-haspopup="menu"
          aria-expanded={isOpen}
        >
          <MoreVertical size={14} />
        </button>

        {isOpen &&
          menuPos &&
          createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ top: menuPos.top, right: menuPos.right }}
              className="fixed z-[9999] min-w-[210px] max-w-[270px] rounded-lg border border-gray-200 bg-white py-1 shadow-lg select-none font-sans"
            >
              {items.map((item) => {
                const isDanger = item.variant === "danger";
                const isConfirming = pendingConfirmId === item.id;

                if (isConfirming && item.confirmLabel) {
                  return (
                    <div
                      key={item.id}
                      className="px-2.5 py-2 mx-1 my-0.5 rounded-md bg-red-50/70 border border-red-200/80 space-y-1.5"
                    >
                      <p className="text-[13px] sm:text-[11px] font-medium text-red-700 leading-snug">
                        {item.confirmLabel}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            closeMenu();
                            item.onClick?.();
                          }}
                          className="flex-1 h-[40px] sm:h-7 px-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-[13px] sm:text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          Confirmă
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingConfirmId(null)}
                          className="h-[40px] sm:h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium transition-colors cursor-pointer"
                        >
                          Anulează
                        </button>
                      </div>
                    </div>
                  );
                }

                const baseItemClasses = item.disabled
                  ? "w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13px] sm:text-xs text-gray-300 cursor-not-allowed"
                  : isDanger
                    ? "w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13px] sm:text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    : "w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13px] sm:text-xs font-medium text-gray-700 hover:bg-gray-50 hover:text-brand-navy transition-colors cursor-pointer";

                if (item.href && !item.disabled) {
                  return (
                    <a
                      key={item.id}
                      role="menuitem"
                      href={item.href}
                      target={item.target || "_blank"}
                      rel={item.rel || "noopener noreferrer"}
                      title={item.title || item.label}
                      onClick={closeMenu}
                      className={baseItemClasses}
                    >
                      <span className="shrink-0 text-gray-500">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </a>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    title={item.title || item.label}
                    onClick={() => {
                      if (item.disabled) return;
                      if (item.confirmLabel) {
                        setPendingConfirmId(item.id);
                        return;
                      }
                      closeMenu();
                      item.onClick?.();
                    }}
                    className={baseItemClasses}
                  >
                    <span
                      className={`shrink-0 ${
                        item.disabled
                          ? "text-gray-300"
                          : isDanger
                            ? "text-red-500"
                            : "text-gray-500"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>,
            document.body
          )}
      </>
    );
  }
);

MolSubmenuOverflowMenu.displayName = "MolSubmenuOverflowMenu";
