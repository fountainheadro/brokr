import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, UserCheck, Users } from "lucide-react";

export interface CalendarAgentOption {
  key: string;
  name: string;
  staffId?: string;
  userId?: string;
}

interface CalendarAgentDropdownProps {
  agents: CalendarAgentOption[];
  value: string;
  onChange: (nextKey: string) => void;
  isLoading?: boolean;
  size?: "sm" | "md";
  fullWidth?: boolean;
}

/**
 * Custom agent selector matching the CRM filter controls, avoiding the
 * global `select { height: 36px }` rule overflow.
 */
export const CalendarAgentDropdown: React.FC<CalendarAgentDropdownProps> = ({
  agents,
  value,
  onChange,
  isLoading = false,
  size = "sm",
  fullWidth = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const activeLabel =
    value === "all"
      ? "Toți agenții"
      : agents.find((a) => a.key === value)?.name || value || "Toți agenții";

  const heightClass = size === "md" ? "h-[44px] sm:h-8" : "h-[40px] sm:h-7";

  return (
    <div ref={containerRef} className={`relative ${fullWidth ? "block w-full" : "inline-block shrink-0"}`}>
      <button
        type="button"
        aria-label="Selectează agent pentru calendar"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`${fullWidth ? "w-full" : "shrink-0"} ${heightClass} px-2.5 flex items-center justify-between gap-1.5 rounded-md border text-[13px] sm:text-xs transition-colors cursor-pointer focus:outline-none ${
          isOpen
            ? "bg-white text-brand-navy border-brand-navy shadow-2xs"
            : "bg-gray-50 text-gray-600 border-gray-200 hover:text-brand-navy hover:bg-gray-100"
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {value === "all" ? (
            <Users size={13} className="text-brand-gold shrink-0" />
          ) : (
            <UserCheck size={13} className="text-brand-gold shrink-0" />
          )}
          <span className={`font-medium truncate ${fullWidth ? "" : "max-w-[150px]"} text-brand-navy`}>
            {activeLabel}
          </span>
          {isLoading && (
            <span className="w-1.5 h-1.5 rounded-full bg-brand-gold animate-pulse shrink-0" />
          )}
        </span>
        <ChevronDown
          size={13}
          className={`text-gray-400 shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-180 text-brand-navy" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Listă agenți calendar"
          className={`absolute ${
            fullWidth ? "left-0 right-0 w-full" : "right-0 min-w-[200px] max-w-[260px]"
          } mt-1.5 max-h-64 overflow-y-auto custom-scrollbar bg-white border border-gray-200 rounded-md py-1 shadow-lg z-[1000] focus:outline-none`}
        >
          {agents.map((agent) => {
            const isSelected = value === agent.key;
            return (
              <button
                key={agent.key}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(agent.key);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-1.5 text-[13px] sm:text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-gray-100/80 text-brand-navy font-semibold"
                    : "text-gray-700 hover:bg-gray-100/70 hover:text-brand-navy font-normal"
                }`}
              >
                <span className="truncate">{agent.name}</span>
                {isSelected && <Check size={13} className="text-brand-gold shrink-0" />}
              </button>
            );
          })}

          {agents.length > 0 && <div className="my-1 border-t border-gray-100" />}

          <button
            type="button"
            role="option"
            aria-selected={value === "all"}
            onClick={() => {
              onChange("all");
              setIsOpen(false);
            }}
            className={`w-full text-left px-3 py-1.5 text-[13px] sm:text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              value === "all"
                ? "bg-gray-100/80 text-brand-navy font-semibold"
                : "text-gray-700 hover:bg-gray-100/70 hover:text-brand-navy font-normal"
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Users size={12} className="text-gray-400 shrink-0" />
              <span>Toți agenții</span>
            </span>
            {value === "all" && <Check size={13} className="text-brand-gold shrink-0" />}
          </button>
        </div>
      )}
    </div>
  );
};
