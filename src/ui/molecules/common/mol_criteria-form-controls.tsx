import React, { useEffect, useRef } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface MultiSelectDropdownProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  disabled?: boolean;
  placeholder?: string;
  size?: "sm" | "md";
  labelClassName?: string;
}

export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = React.memo(
  ({
    label,
    options,
    selected,
    onChange,
    isOpen,
    onToggleOpen,
    onClose,
    disabled = false,
    placeholder = "Selectează...",
    size = "md",
    labelClassName = "block text-[13px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none",
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!isOpen) return;
      const handleOutsideClick = (e: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          onClose();
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") onClose();
      };
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleOutsideClick);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isOpen, onClose]);

    const toggleOption = (option: string) => {
      if (selected.includes(option)) {
        onChange(selected.filter((item) => item !== option));
      } else {
        onChange([...selected, option]);
      }
    };

    const displayText =
      selected.length === 0
        ? placeholder
        : selected.length === 1
          ? selected[0]
          : `${selected.length} selectate`;

    const isSm = size === "sm";

    return (
      <div ref={containerRef} className="relative">
        <label className={labelClassName}>{label}</label>
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleOpen}
          title={selected.length > 0 ? selected.join(", ") : placeholder}
          className={`w-full ${isSm ? "h-8 px-2.5 text-[12px] sm:text-xs" : "h-[48px] sm:h-9 px-3 text-[13px] sm:text-[12px]"} font-normal border rounded-md flex items-center justify-between gap-1.5 transition-colors outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
            isOpen
              ? isSm
                ? "border-brand-gold bg-white"
                : "border-brand-gold bg-amber-50/35"
              : isSm
                ? "border-gray-200 bg-white hover:border-gray-300"
                : "border-gray-200 bg-gray-50/90 hover:bg-gray-100/70"
          }`}
        >
          <span
            className={`truncate ${selected.length === 0 ? "text-gray-400" : "text-gray-800"}`}
          >
            {displayText}
          </span>
          <ChevronDown
            size={13}
            className={`text-gray-400 shrink-0 transition-transform ${
              isOpen ? "rotate-180 text-brand-gold" : ""
            }`}
          />
        </button>

        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-50 overflow-hidden">
            <div className="max-h-44 overflow-y-auto py-1 custom-scrollbar">
              {options.map((option) => {
                const isChecked = selected.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleOption(option)}
                    className={`w-full px-2.5 py-1.5 text-left text-[12px] sm:text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                      isChecked
                        ? "bg-brand-navy/5 text-brand-navy font-medium"
                        : "text-gray-700 hover:bg-gray-50 font-normal"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isChecked
                          ? "bg-brand-navy border-brand-navy text-white"
                          : "border-gray-300 bg-white"
                      }`}
                    >
                      {isChecked && <Check size={10} strokeWidth={3} />}
                    </span>
                    <span className="truncate">{option}</span>
                  </button>
                );
              })}
            </div>
            {selected.length > 0 && (
              <div className="border-t border-gray-100 px-2.5 py-1.5 bg-gray-50/80 flex items-center justify-between">
                <span className="text-[11px] sm:text-[10px] text-gray-500 truncate">
                  {selected.join(", ")}
                </span>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-[11px] sm:text-[10px] font-semibold text-brand-navy hover:text-brand-gold ml-2 shrink-0 cursor-pointer"
                >
                  Resetează
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

MultiSelectDropdown.displayName = "MultiSelectDropdown";

export interface AccordionSectionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export const AccordionSection: React.FC<AccordionSectionProps> = React.memo(
  ({ title, isOpen, onToggle, children }) => (
    <div className="border border-gray-200 rounded-lg bg-white">
      <button
        type="button"
        onClick={onToggle}
        className={`w-full h-[48px] sm:h-9 px-3.5 flex items-center justify-between text-left bg-gray-50/80 hover:bg-gray-100/80 transition-[background-color] cursor-pointer outline-none focus:outline-none focus-visible:outline-none border-b ${
          isOpen ? "rounded-t-lg border-gray-200" : "rounded-lg border-transparent"
        }`}
      >
        <span className="text-[13px] sm:text-[12px] font-semibold text-brand-navy">{title}</span>
        <ChevronDown
          size={14}
          className={`text-gray-500 transition-transform duration-150 ${
            isOpen ? "rotate-180 text-brand-gold" : ""
          }`}
        />
      </button>
      {isOpen && <div className="p-3.5 space-y-3">{children}</div>}
    </div>
  )
);

AccordionSection.displayName = "AccordionSection";
