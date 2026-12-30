import React, { useState, useEffect, useRef } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import toast from "react-hot-toast";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";

export interface AttributeRowProps {
  label: string;
  value: React.ReactNode;
  copyValue?: string;
  isLast?: boolean;
  isEditing?: boolean;
  editValue?: string;
  onEditChange?: (val: string) => void;
  multiline?: boolean;
  options?: string[];
  emptyOptionLabel?: string;
  isPublicShared?: boolean;
  fieldId?: string;
  validationIssues?: PortalValidationIssue[];
  numericOnly?: boolean;
  inputType?: "text" | "date";
  min?: string;
  max?: string;
}

export const AttributeRow: React.FC<AttributeRowProps> = React.memo(
  ({
    label,
    value,
    copyValue,
    isEditing = false,
    editValue,
    onEditChange,
    multiline = false,
    options,
    emptyOptionLabel,
    isPublicShared = false,
    fieldId,
    validationIssues,
    numericOnly = false,
    inputType = "text",
    min,
    max,
  }) => {
    const [copied, setCopied] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const selectRef = useRef<HTMLSelectElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const copyTimerRef = useRef<number | null>(null);
    const textToCopy = copyValue || (typeof value === "string" ? value : "");

    useEffect(() => {
      return () => {
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
      };
    }, []);

    const rawEdit = editValue ?? (typeof value === "string" ? value : "");
    const displayStr = typeof value === "string" ? value : "";
    const useMultiline =
      !numericOnly &&
      inputType !== "date" &&
      (multiline || rawEdit.length > 52 || displayStr.length > 52);

    let matchedValue = rawEdit;
    if (options && options.length > 0) {
      if (emptyOptionLabel !== undefined && !rawEdit.trim()) {
        matchedValue = "";
      } else {
        const found = options.find((opt) => opt.toLowerCase() === rawEdit.toLowerCase());
        if (found) {
          matchedValue = found;
        } else if (emptyOptionLabel !== undefined) {
          matchedValue = "";
        } else {
          const partial = options.find(
            (opt) =>
              rawEdit.toLowerCase().includes(opt.toLowerCase()) ||
              opt
                .toLowerCase()
                .replace(/[ăâ]/g, "a")
                .includes(rawEdit.toLowerCase().replace(/[ăâ]/g, "a"))
          );
          matchedValue = partial || options[0];
        }
      }
    }

    const handleCopy = async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!textToCopy) return;
      const copiedOk = await copyTextToClipboard(textToCopy);
      if (!copiedOk) {
        toast.error(`Nu s-a putut copia: ${label}`);
        return;
      }
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
      toast.success(`Copiat: ${label}`);
    };

    const activeFocus = isEditing && isFocused;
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
        className="group/row relative flex flex-col min-w-0 font-sans scroll-mt-28 rounded-lg transition-shadow"
      >
        <label
          onClick={() => {
            if (!isEditing) return;
            if (options && options.length > 0) selectRef.current?.focus();
            else if (useMultiline) textareaRef.current?.focus();
            else inputRef.current?.focus();
          }}
          className={`flex items-center gap-2 px-2 text-[14px] sm:text-[12px] leading-4 ${
            isPublicShared && !isEditing ? "mb-[8px]" : "mb-1"
          } font-semibold text-brand-navy select-none ${isEditing ? "cursor-pointer" : ""}`}
        >
          <span className="truncate">{label}</span>
        </label>

        {isEditing ? (
          options && options.length > 0 ? (
            <div className="relative w-full h-[48px] sm:h-9">
              <select
                ref={selectRef}
                value={matchedValue}
                onChange={(e) => onEditChange?.(e.target.value)}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                className={`w-full !h-[48px] sm:!h-9 !pl-2 !pr-7 !py-0 rounded-md border text-[14px] sm:text-[12px] leading-5 font-sans font-normal outline-none shadow-none cursor-pointer appearance-none transition-colors ${focusBoxClasses}`}
              >
                {emptyOptionLabel !== undefined && (
                  <option value="" className="bg-white text-gray-500 font-sans font-normal">
                    {emptyOptionLabel}
                  </option>
                )}
                {options.map((opt) => (
                  <option
                    key={opt}
                    value={opt}
                    className="bg-white text-gray-900 font-sans font-normal"
                  >
                    {opt}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                  activeFocus ? "text-brand-gold" : "text-gray-400"
                }`}
              />
            </div>
          ) : useMultiline ? (
            <AutoResizeTextarea
              ref={textareaRef}
              sizeVariant="md"
              value={editValue ?? (typeof value === "string" ? value : "")}
              onChange={(e) => onEditChange?.(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              className={`!px-2 transition-colors ${focusBoxClasses}`}
            />
          ) : (
            <input
              ref={inputRef}
              type={inputType}
              min={min}
              max={max}
              inputMode={numericOnly && inputType === "text" ? "numeric" : undefined}
              pattern={numericOnly && inputType === "text" ? "[0-9]*" : undefined}
              value={editValue ?? (typeof value === "string" ? value : "")}
              onChange={(e) => {
                const next = numericOnly ? e.target.value.replace(/\D+/g, "") : e.target.value;
                onEditChange?.(next);
              }}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLElement).blur();
                  return;
                }
                if (
                  numericOnly &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey &&
                  e.key.length === 1 &&
                  !/^\d$/.test(e.key)
                ) {
                  e.preventDefault();
                }
              }}
              className={`w-full !h-[48px] sm:!h-9 !px-2 !py-0 rounded-md border text-[14px] sm:text-[12px] leading-5 font-sans font-normal outline-none shadow-none transition-colors ${focusBoxClasses}`}
            />
          )
        ) : (
          <div
            className={`relative w-full px-2 rounded-md border border-transparent bg-transparent text-[14px] sm:text-[12px] font-normal text-gray-900 select-text leading-[20px] ${
              isPublicShared
                ? "h-auto py-0 whitespace-pre-wrap break-words pr-8"
                : useMultiline
                  ? "min-h-[48px] sm:min-h-9 py-[7px] whitespace-pre-wrap break-words"
                  : "h-[48px] sm:h-9 flex items-center"
            }`}
          >
            <span
              className={
                isPublicShared || useMultiline ? "block w-full" : "truncate block w-full"
              }
            >
              {value}
            </span>

            {textToCopy && (
              <button
                type="button"
                onClick={handleCopy}
                className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-navy hover:border-gray-300 shadow-2xs transition-all active:scale-90 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer z-10"
                title={`Copiază ${label}`}
              >
                {copied ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
              </button>
            )}
          </div>
        )}
        <AtmFieldValidationMessage issues={validationIssues} className="px-2" />
      </div>
    );
  }
);

AttributeRow.displayName = "AttributeRow";
