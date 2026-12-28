import React from "react";
import { Search, X } from "lucide-react";

export interface AtmInlineSearchInputProps {
  /** Current search query string */
  value: string;
  /** Change handler called with the updated string */
  onChange: (value: string) => void;
  /** Input placeholder text */
  placeholder: string;
  /** Optional wrapper width/layout classes (defaults to `w-56 sm:w-64`) */
  className?: string;
  /** When true, displays a clear (`X`) button inside the right edge when value is non-empty */
  clearable?: boolean;
  /** Accessible title for the clear button */
  clearTitle?: string;
}

/**
 * Compact 32px inline search input atom used inside CRM page header bars
 * (`ContactsView`, `StaffView`, `CalendarView`).
 */
export const AtmInlineSearchInput: React.FC<AtmInlineSearchInputProps> = React.memo(
  ({
    value,
    onChange,
    placeholder,
    className = "w-56 sm:w-64",
    clearable = false,
    clearTitle = "Șterge căutarea",
  }) => (
    <div className={`relative ${className}`}>
      <Search
        size={14}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full h-[40px] sm:h-8 pl-9 ${
          clearable ? "pr-7" : "pr-3"
        } text-[13px] sm:text-xs font-normal bg-gray-50 border border-gray-200 rounded-md placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-gray-400 transition-colors font-sans`}
      />
      {clearable && value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
          title={clearTitle}
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
);

AtmInlineSearchInput.displayName = "AtmInlineSearchInput";
