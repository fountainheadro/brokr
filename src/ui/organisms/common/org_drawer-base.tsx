import React, { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

export interface OrgDrawerBaseProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  width?: "sm" | "md" | "lg";
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export const OrgDrawerBase: React.FC<OrgDrawerBaseProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  width = "md",
  children,
  footer,
  className = "",
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  void width;

  return (
    <AnimatePresence>
      {isOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1400]">
          {/* Backdrop (matches ProfileDrawer) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          {/* Right Drawer (matches ProfileDrawer mobile width & look) */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            onClick={(e) => e.stopPropagation()}
            className={`fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[30%] md:min-w-[320px] md:max-w-[30%] bg-white shadow-2xl border-l border-gray-200 z-[1401] flex flex-col font-sans ${className}`}
          >
            {/* Drawer Header */}
            {(title || subtitle) && (
              <div className="h-[64px] sm:h-14 px-4 sm:px-5 border-b border-gray-200 flex items-center justify-between gap-2 bg-white shrink-0 select-none">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {icon && (
                    <span className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                      {icon}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    {title && (
                      <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                        {title}
                      </h3>
                    )}
                    {subtitle && (
                      <p className="text-[13px] sm:text-[11px] text-gray-500 font-normal truncate">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                  title="Închide meniul"
                  aria-label="Închide meniul"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {/* Drawer Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar text-[13px] sm:text-xs text-gray-700">
              {children}
            </div>

            {/* Drawer Footer */}
            {footer && (
              <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
