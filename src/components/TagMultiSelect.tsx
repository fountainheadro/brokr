import React, { useState, useEffect, useRef, useMemo } from "react";
import { Check, Plus, X } from "lucide-react";

export interface TagMultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  requireQueryToOpen?: boolean;
  maxVisibleOptions?: number;
  /** "md" matches 36px detail fields (h-9); "sm" matches 32px form fields (h-8). */
  size?: "sm" | "md";
  labelClassName?: string;
}

const normalizeSearchText = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const buildTagSearchPlaceholder = (label: string): string => {
  const cleaned = (label || "").replace(/\*/g, "").trim();
  if (!cleaned) return "Caută...";
  return `Caută ${cleaned.toLowerCase()}...`;
};

export const TagMultiSelect: React.FC<TagMultiSelectProps> = ({
  label,
  options,
  selected,
  onChange,
  placeholder,
  disabled = false,
  allowCustom = false,
  requireQueryToOpen = false,
  maxVisibleOptions,
  size = "md",
  labelClassName = "block text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none",
}) => {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedSet = useMemo(
    () => new Set(selected.map((item) => normalizeSearchText(item))),
    [selected]
  );

  const normalizedQuery = normalizeSearchText(query);

  const filteredOptions = useMemo(() => {
    const base = normalizedQuery
      ? options.filter((opt) => normalizeSearchText(opt).includes(normalizedQuery))
      : options;
    if (typeof maxVisibleOptions === "number" && maxVisibleOptions > 0) {
      return base.slice(0, maxVisibleOptions);
    }
    return base;
  }, [options, normalizedQuery, maxVisibleOptions]);

  const trimmedQuery = query.trim();
  const canAddCustom =
    allowCustom &&
    trimmedQuery.length > 0 &&
    !selectedSet.has(normalizedQuery) &&
    !options.some((opt) => normalizeSearchText(opt) === normalizedQuery);

  const shouldShowDropdown =
    !disabled &&
    isOpen &&
    (!requireQueryToOpen || normalizedQuery.length > 0) &&
    (filteredOptions.length > 0 || canAddCustom || normalizedQuery.length > 0);

  const toggleOption = (option: string) => {
    if (disabled) return;
    const norm = normalizeSearchText(option);
    if (selectedSet.has(norm)) {
      onChange(selected.filter((item) => normalizeSearchText(item) !== norm));
    } else {
      onChange([...selected, option]);
    }
    setQuery("");
    inputRef.current?.focus();
  };

  const removeTag = (option: string) => {
    if (disabled) return;
    const norm = normalizeSearchText(option);
    onChange(selected.filter((item) => normalizeSearchText(item) !== norm));
  };

  const addCustomTag = () => {
    if (!canAddCustom || disabled) return;
    onChange([...selected, trimmedQuery]);
    setQuery("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === "Backspace" && !query && selected.length > 0) {
      e.preventDefault();
      onChange(selected.slice(0, -1));
      return;
    }
    if (e.key === "Escape") {
      setIsOpen(false);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (canAddCustom) {
        addCustomTag();
        return;
      }
      const firstUnselected = filteredOptions.find(
        (opt) => !selectedSet.has(normalizeSearchText(opt))
      );
      if (firstUnselected) {
        toggleOption(firstUnselected);
      } else if (filteredOptions.length === 1) {
        toggleOption(filteredOptions[0]);
      }
    }
  };

  const isSm = size === "sm";
  const activeBorder = isOpen || isFocused;
  // Exact symmetry:
  // md: 1px border + 4px pad + 26px tag + 4px pad + 1px border = 36px (h-9)
  // sm: 1px border + 3px pad + 24px tag + 3px pad + 1px border = 32px (h-8)
  const containerGeometry = isSm ? "min-h-[44px] sm:min-h-8 p-[3px] gap-1" : "min-h-[48px] sm:min-h-9 p-[4px] gap-1";
  const tagGeometry = isSm ? "h-[24px] px-2 text-[13px] sm:text-[11px]" : "h-[26px] px-2 text-[13px] sm:text-[11px]";
  const inputGeometry = isSm
    ? "h-[24px] leading-[24px] text-[13px] sm:text-xs px-1.5"
    : "h-[26px] leading-[26px] text-[14px] sm:text-[12px] px-1.5";
  const surfaceClasses = disabled
    ? "border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed"
    : activeBorder
      ? isSm
        ? "border-brand-gold bg-white cursor-text"
        : "border-brand-gold bg-amber-50/35 cursor-text"
      : isSm
        ? "border-gray-200 bg-white hover:border-gray-300 cursor-text"
        : "border-gray-200 bg-gray-50/90 hover:bg-gray-100/70 cursor-text";

  return (
    <div ref={containerRef} className="relative min-w-0 font-sans">
      <label
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`${labelClassName} ${disabled ? "" : "cursor-pointer"}`}
      >
        {label}
      </label>
      <div
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`w-full rounded-md border flex flex-wrap items-center transition-colors ${containerGeometry} ${surfaceClasses}`}
      >
        {selected.map((tag) => (
          <span
            key={tag}
            className={`inline-flex items-center gap-1 rounded border border-gray-200 bg-gray-100 text-gray-800 font-normal leading-none max-w-full ${tagGeometry}`}
          >
            <span className="truncate">{tag}</span>
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeTag(tag);
                }}
                className="text-gray-400 hover:text-gray-700 transition-colors cursor-pointer shrink-0 inline-flex items-center"
                aria-label={`Elimină ${tag}`}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          data-tag-inline="true"
          value={query}
          disabled={disabled}
          onFocus={() => {
            if (!disabled) {
              setIsFocused(true);
              setIsOpen(true);
            }
          }}
          onBlur={() => setIsFocused(false)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            selected.length === 0
              ? placeholder ?? buildTagSearchPlaceholder(label)
              : disabled
                ? ""
                : "Adaugă..."
          }
          className={`flex-1 min-w-[88px] py-0 bg-transparent border-0 outline-none shadow-none ring-0 text-gray-900 placeholder:text-gray-400 font-normal disabled:cursor-not-allowed ${inputGeometry}`}
        />
      </div>

      {shouldShowDropdown && (
        <div className="absolute z-40 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg max-h-52 overflow-y-auto py-1">
          {filteredOptions.map((option) => {
            const isSelected = selectedSet.has(normalizeSearchText(option));
            return (
              <button
                key={option}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleOption(option)}
                className={`w-full px-2.5 py-1.5 text-left text-[13px] sm:text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-gray-100 text-brand-navy font-medium"
                    : "text-gray-700 hover:bg-gray-50"
                }`}
              >
                <span className="truncate">{option}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-brand-navy shrink-0" />}
              </button>
            );
          })}

          {canAddCustom && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={addCustomTag}
              className="w-full px-2.5 py-1.5 text-left text-[13px] sm:text-xs text-brand-navy hover:bg-gray-50 flex items-center gap-1.5 border-t border-gray-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Adaugă „{trimmedQuery}”</span>
            </button>
          )}

          {filteredOptions.length === 0 && !canAddCustom && (
            <div className="px-2.5 py-2 text-[13px] sm:text-[11px] text-gray-400">
              Nu există opțiuni disponibile
            </div>
          )}
        </div>
      )}
    </div>
  );
};
