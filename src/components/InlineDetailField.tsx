import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { AutoResizeTextarea } from "./AutoResizeTextarea";
import type { PortalValidationIssue } from "../core/portals/typ_portal-provider";
import { AtmFieldValidationMessage } from "../ui/atoms/common/atm_field-validation-message";

export interface InlineDetailFieldProps {
  label: string;
  value: React.ReactNode;
  editValue?: string;
  isEditing: boolean;
  onChange?: (value: string) => void;
  type?: "text" | "tel" | "email" | "date";
  min?: string;
  max?: string;
  placeholder?: string;
  emptyText?: string;
  options?: readonly string[];
  emptyOptionLabel?: string;
  datalistId?: string;
  datalistOptions?: readonly string[];
  multiline?: boolean;
  rows?: number;
  autoHeightMaxRows?: number;
  labelSuffix?: React.ReactNode;
  viewActions?: React.ReactNode;
  copyValue?: string;
  valueClassName?: string;
  className?: string;
  fieldId?: string;
  validationIssues?: PortalValidationIssue[];
}

export const InlineDetailField: React.FC<InlineDetailFieldProps> = ({
  label,
  value,
  editValue,
  isEditing,
  onChange,
  type = "text",
  min,
  max,
  placeholder,
  emptyText = "-",
  options,
  emptyOptionLabel,
  datalistId,
  datalistOptions,
  multiline = false,
  rows = 3,
  autoHeightMaxRows,
  labelSuffix,
  viewActions,
  copyValue,
  valueClassName = "text-gray-900 font-normal",
  className = "",
  fieldId,
  validationIssues,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const rawStringVal =
    editValue !== undefined
      ? editValue
      : typeof value === "string" || typeof value === "number"
        ? String(value)
        : "";

  const autoMaxHeightPx = autoHeightMaxRows ? 16 + Math.round(autoHeightMaxRows * 20) : undefined;

  // Resolve matching select option cleanly when options are provided
  let resolvedSelectValue = rawStringVal;
  if (options && options.length > 0) {
    if (rawStringVal === "" && emptyOptionLabel !== undefined) {
      resolvedSelectValue = "";
    } else {
      const exact = options.find((opt) => opt.toLowerCase() === rawStringVal.toLowerCase());
      if (exact) {
        resolvedSelectValue = exact;
      } else {
        const partial = options.find(
          (opt) =>
            rawStringVal.toLowerCase().includes(opt.toLowerCase()) ||
            opt
              .toLowerCase()
              .replace(/[ăâ]/g, "a")
              .includes(rawStringVal.toLowerCase().replace(/[ăâ]/g, "a"))
        );
        resolvedSelectValue = partial || (emptyOptionLabel !== undefined ? "" : options[0]);
      }
    }
  }

  const textToCopy =
    copyValue !== undefined
      ? copyValue
      : typeof value === "string" && value.trim() && value.trim() !== "-"
        ? value.trim()
        : "";

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!textToCopy) return;
    const copiedOk = await copyTextToClipboard(textToCopy);
    if (copiedOk) {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
      toast.success(`Copiat: ${label}`);
    } else {
      toast.error("Nu s-a putut copia.");
    }
  };

  const activeFocus = isEditing && isFocused;

  const isEmptyDisplay =
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (typeof value === "string" && value.trim() === "-");

  const hasErrorIssue = Boolean(validationIssues?.some((i) => i.severity === "error"));
  const hasWarningIssue = !hasErrorIssue && Boolean(validationIssues && validationIssues.length > 0);

  const focusBoxClasses = activeFocus
    ? hasErrorIssue
      ? "!bg-red-50/40 !border-red-500 text-brand-navy"
      : "!bg-amber-50/35 !border-brand-gold text-brand-navy"
    : hasErrorIssue
      ? "bg-red-50/30 hover:bg-red-50/50 border-red-300 text-gray-900"
      : hasWarningIssue
        ? "bg-amber-50/30 hover:bg-amber-50/50 border-amber-300 text-gray-900"
        : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900";

  return (
    <div
      id={fieldId}
      className={`group/field flex flex-col min-w-0 font-sans scroll-mt-28 rounded-lg transition-shadow ${className}`}
    >
      {/* Classic Label Above */}
      <label
        onClick={() => {
          if (!isEditing) return;
          if (multiline) textareaRef.current?.focus();
          else if (options && options.length > 0) selectRef.current?.focus();
          else inputRef.current?.focus();
        }}
        className={`flex items-center gap-2 text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none ${
          isEditing ? "cursor-pointer" : ""
        }`}
      >
        <span className="truncate">{label}</span>
        {labelSuffix}
      </label>

      {/* Reserved Information / Input Area Below (exact matching geometry -> 0px layout shift) */}
      {multiline ? (
        isEditing ? (
          <AutoResizeTextarea
            ref={textareaRef}
            sizeVariant="md"
            maxHeightPx={autoMaxHeightPx}
            value={rawStringVal}
            onChange={(e) => onChange?.(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") (e.target as HTMLElement).blur();
            }}
            placeholder={placeholder}
            className={`${autoMaxHeightPx ? "custom-scrollbar" : ""} ${focusBoxClasses} ${valueClassName}`}
          />
        ) : (
          <div
            style={autoMaxHeightPx ? { maxHeight: `${autoMaxHeightPx}px` } : undefined}
            className={`-mx-3 w-[calc(100%+1.5rem)] px-3 py-[7px] min-h-[48px] sm:min-h-9 ${
              autoMaxHeightPx ? "overflow-y-auto custom-scrollbar" : ""
            } rounded-md border border-transparent bg-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal whitespace-pre-wrap break-words select-text ${
              isEmptyDisplay ? "text-gray-400 font-normal" : valueClassName
            }`}
          >
            {isEmptyDisplay ? emptyText : value}
          </div>
        )
      ) : isEditing ? (
        options && options.length > 0 ? (
          <div className="relative w-full h-[48px] sm:h-9">
            <select
              ref={selectRef}
              value={resolvedSelectValue}
              onChange={(e) => onChange?.(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              className={`w-full !h-[48px] sm:!h-9 !pl-3 !pr-8 !py-0 rounded-md border text-[14px] sm:text-[12px] leading-5 font-sans font-normal outline-none shadow-none appearance-none cursor-pointer transition-all ${focusBoxClasses} ${valueClassName}`}
            >
              {emptyOptionLabel !== undefined && (
                <option value="" className="bg-white text-gray-500">
                  {emptyOptionLabel}
                </option>
              )}
              {options.map((opt) => (
                <option key={opt} value={opt} className="bg-white text-gray-900">
                  {opt}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className={`absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                activeFocus ? "text-brand-gold" : "text-gray-400"
              }`}
            />
          </div>
        ) : (
          <div className="relative w-full h-[48px] sm:h-9">
            <input
              ref={inputRef}
              type={type}
              min={min}
              max={max}
              list={datalistId}
              value={rawStringVal}
              onChange={(e) => onChange?.(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                  (e.target as HTMLElement).blur();
                }
              }}
              placeholder={placeholder}
              className={`w-full !h-[48px] sm:!h-9 !px-3 !py-0 rounded-md border text-[14px] sm:text-[12px] leading-5 font-sans font-normal outline-none shadow-none transition-all ${focusBoxClasses} ${valueClassName}`}
            />
            {datalistId && datalistOptions && datalistOptions.length > 0 && (
              <datalist id={datalistId}>
                {datalistOptions.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            )}
          </div>
        )
      ) : (
        <div
          className={`relative -mx-3 w-[calc(100%+1.5rem)] h-[48px] sm:h-9 px-3 rounded-md border border-transparent bg-transparent flex items-center justify-between gap-2 text-[14px] sm:text-[12px] leading-5 font-normal min-w-0 select-text ${
            isEmptyDisplay ? "text-gray-400 font-normal" : valueClassName
          }`}
        >
          <span className="truncate min-w-0 flex-1">
            {isEmptyDisplay ? emptyText : value}
          </span>

          {(viewActions || textToCopy) && (
            <div className="flex items-center gap-1 shrink-0">
              {viewActions}
              {textToCopy && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="opacity-0 group-hover/field:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-navy hover:border-gray-300 shadow-2xs transition-all cursor-pointer"
                  title={`Copiază ${label}`}
                >
                  {copied ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <AtmFieldValidationMessage issues={validationIssues} />
    </div>
  );
};
