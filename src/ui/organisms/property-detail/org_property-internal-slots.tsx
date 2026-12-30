import React, { useRef, useState } from "react";
import { BadgePercent, Copy, FileText } from "lucide-react";
import toast from "react-hot-toast";
import { CHIRIAS_DORIT_DURATA_OPTIONS } from "../../../components/DomainExtraSections";
import { TVA_OPTIONS } from "../../../core/crm/cfg_property-criteria";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
import { AttributeRow } from "../../molecules/common/mol_attribute-row";
import { SectionEditButton } from "../../molecules/common/mol_detail-section-controls";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import {
  SHORTEST_PORTAL_DESCRIPTION_MAX,
  SHORTEST_PORTAL_TITLE_MAX,
} from "../../../core/portals/cfg_portal-catalog";
import {
  DEFAULT_PORTAL_DESCRIPTION_APPENDS,
  type PortalDescriptionAppendConfig,
} from "../../../core/portals/utl_portal-description-append";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";
import { AtmSwitch } from "../../atoms/common/atm_switch";
import { extractDigitsOnlyPrice } from "../../../utils/propertyPresentationDerivation";
import {
  formatAvailabilityDisplayDate,
  getTodayLocalIsoDate,
  parseAvailabilityIsoDate,
} from "../../../utils/availabilityDateUtils";

function formatRomanianCharCount(count: number): string {
  if (count === 1) return "1 caracter";
  const mod100 = count % 100;
  if (count > 0 && (mod100 === 0 || mod100 >= 20)) {
    return `${count} de caractere`;
  }
  return `${count} caractere`;
}

function renderTextWithLimitHighlight(text: string, maxChars: number): React.ReactNode {
  if (text.length <= maxChars) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, maxChars)}
      <span className="text-orange-600">{text.slice(maxChars)}</span>
    </span>
  );
}

export interface OrgPropertyPretConditiiCardProps {
  isRent: boolean;
  formattedPrice: string;
  defaultCommission: string;
  isEditing: boolean;
  isDirty: boolean;
  values: Record<string, string>;
  draftValues?: Record<string, string>;
  fieldIssues?: PortalFieldIssuesMap;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onFieldChange: (label: string, value: string) => void;
}

export const OrgPropertyPretConditiiCard: React.FC<OrgPropertyPretConditiiCardProps> = React.memo(
  ({
    isRent,
    formattedPrice,
    defaultCommission,
    isEditing,
    isDirty,
    values,
    draftValues,
    fieldIssues,
    onStartEdit,
    onCancel,
    onSave,
    onFieldChange,
  }) => {
    const renderRow = (
      label: string,
      fallbackVal: string,
      isLast: boolean = false,
      options?: string[],
      extra?: {
        fieldId?: string;
        validationIssues?: PortalFieldIssuesMap[keyof PortalFieldIssuesMap];
        numericOnly?: boolean;
        inputType?: "text" | "date";
        min?: string;
        emptyOptionLabel?: string;
      }
    ) => {
      const originalVal = values?.[label] ?? fallbackVal;
      const currentVal = isEditing ? (draftValues?.[label] ?? originalVal) : originalVal;
      const valStr =
        typeof currentVal === "string"
          ? currentVal.trim()
          : currentVal == null
            ? ""
            : String(currentVal).trim();
      const isDateField = extra?.inputType === "date";
      const displayDateVal = isDateField ? formatAvailabilityDisplayDate(valStr) : "";
      const isEmptyVal = isDateField
        ? !displayDateVal
        : valStr === "-" || valStr === "" || valStr === "N/A" || valStr === "null";
      const resolvedEditValue = isDateField
        ? parseAvailabilityIsoDate(currentVal)
        : extra?.numericOnly
          ? extractDigitsOnlyPrice(currentVal)
          : !isEmptyVal && typeof currentVal === "string"
            ? currentVal
            : "";
      const displayVal = isDateField ? displayDateVal : currentVal;

      return (
        <AttributeRow
          key={label}
          label={label}
          value={isEmptyVal ? <span className="text-gray-400">-</span> : displayVal}
          copyValue={!isEmptyVal && typeof displayVal === "string" ? displayVal : ""}
          isEditing={isEditing}
          editValue={resolvedEditValue}
          onEditChange={(newVal) => onFieldChange(label, newVal)}
          isLast={isLast}
          options={options}
          emptyOptionLabel={extra?.emptyOptionLabel}
          fieldId={extra?.fieldId}
          validationIssues={extra?.validationIssues}
          numericOnly={extra?.numericOnly}
          inputType={extra?.inputType}
          min={extra?.min}
        />
      );
    };

    return (
      <div
        id="sec-pret-conditii"
        className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]"
      >
        <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
          <div className="flex items-center gap-3">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <BadgePercent size={16} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">
              Preț și condiții
            </h2>
          </div>
          <SectionEditButton
            isEditing={isEditing}
            isDirty={isDirty}
            onStartEdit={onStartEdit}
            onCancel={onCancel}
            onSave={onSave}
          />
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 font-sans">
          {isRent ? (
            <>
              {renderRow("Preț", formattedPrice, false, undefined, {
                fieldId: "prop-field-price",
                validationIssues: fieldIssues?.price,
                numericOnly: true,
              })}
              {renderRow("Disponibilitate", "", false, undefined, {
                inputType: "date",
                min: getTodayLocalIsoDate(),
              })}
              {renderRow("Avans", "1 luna")}
              {renderRow("Garanție", "1 luna")}
              {renderRow("Durată minimă contract", "12 luni", false, [
                ...CHIRIAS_DORIT_DURATA_OPTIONS,
              ])}
              {renderRow("Comision", defaultCommission, true)}
            </>
          ) : (
            <>
              {renderRow("Preț", formattedPrice, false, undefined, {
                fieldId: "prop-field-price",
                validationIssues: fieldIssues?.price,
                numericOnly: true,
              })}
              {renderRow("TVA", "", false, [...TVA_OPTIONS], {
                emptyOptionLabel: "Selectează...",
              })}
              {renderRow("Situație juridică", "Fara probleme")}
              {renderRow("Disponibilitate", "", false, undefined, {
                inputType: "date",
                min: getTodayLocalIsoDate(),
              })}
              {renderRow("Comision", defaultCommission, true)}
            </>
          )}
        </div>
      </div>
    );
  }
);
OrgPropertyPretConditiiCard.displayName = "OrgPropertyPretConditiiCard";

export interface OrgPropertyIntroducereCardProps {
  displayTitle: string;
  isEditing: boolean;
  isDirty: boolean;
  titleValue: string;
  summaryValue: string;
  draftTitle?: string;
  draftSummary?: string;
  fieldIssues?: PortalFieldIssuesMap;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  onFieldChange: (label: "titlu" | "summary", value: string) => void;
  descriptionAppends?: PortalDescriptionAppendConfig;
  isSavingDescriptionAppends?: boolean;
  onToggleDescriptionAppend?: (
    key: keyof PortalDescriptionAppendConfig,
    checked: boolean
  ) => void;
}

export const OrgPropertyIntroducereCard: React.FC<OrgPropertyIntroducereCardProps> = React.memo(
  ({
    displayTitle,
    isEditing,
    isDirty,
    titleValue,
    summaryValue,
    draftTitle,
    draftSummary,
    fieldIssues,
    onStartEdit,
    onCancel,
    onSave,
    onFieldChange,
    descriptionAppends = DEFAULT_PORTAL_DESCRIPTION_APPENDS,
    isSavingDescriptionAppends = false,
    onToggleDescriptionAppend,
  }) => {
    const [titleFocused, setTitleFocused] = useState(false);
    const [introFocused, setIntroFocused] = useState(false);
    const introTitleInputRef = useRef<HTMLTextAreaElement>(null);
    const introTextareaRef = useRef<HTMLTextAreaElement>(null);

    const resolvedTitle = titleValue || displayTitle;
    const currentTitleValue = isEditing ? (draftTitle ?? resolvedTitle) : resolvedTitle;
    const currentSummaryValue = isEditing ? (draftSummary ?? summaryValue ?? "") : (summaryValue ?? "");
    const titleHasOverflow = currentTitleValue.length > SHORTEST_PORTAL_TITLE_MAX;
    const descHasOverflow = currentSummaryValue.length > SHORTEST_PORTAL_DESCRIPTION_MAX;

    const titleIssues = fieldIssues?.title;
    const descIssues = fieldIssues?.description;
    const titleHasError = Boolean(titleIssues?.some((i) => i.severity === "error"));
    const titleHasWarn = !titleHasError && Boolean(titleIssues && titleIssues.length > 0);
    const descHasError = Boolean(descIssues?.some((i) => i.severity === "error"));
    const descHasWarn = !descHasError && Boolean(descIssues && descIssues.length > 0);

    const titleSurfaceBgClass = titleFocused
      ? titleHasError
        ? "bg-red-50/40"
        : "bg-amber-50/35"
      : titleHasError
        ? "bg-red-50/30 hover:bg-red-50/50"
        : titleHasWarn
          ? "bg-amber-50/30 hover:bg-amber-50/50"
          : "bg-gray-50/90 hover:bg-gray-100/70";

    const titleBorderClass = titleFocused
      ? titleHasError
        ? "!border-red-500"
        : "!border-brand-gold"
      : titleHasError
        ? "border-red-300"
        : titleHasWarn
          ? "border-amber-300"
          : "border-gray-200";

    const descSurfaceBgClass = introFocused
      ? descHasError
        ? "bg-red-50/40"
        : "bg-amber-50/35"
      : descHasError
        ? "bg-red-50/30 hover:bg-red-50/50"
        : descHasWarn
          ? "bg-amber-50/30 hover:bg-amber-50/50"
          : "bg-gray-50/90 hover:bg-gray-100/70";

    const descBorderClass = introFocused
      ? descHasError
        ? "!border-red-500"
        : "!border-brand-gold"
      : descHasError
        ? "border-red-300"
        : descHasWarn
          ? "border-amber-300"
          : "border-gray-200";

    return (
      <div
        id="sec-introducere"
        className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]"
      >
        <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
          <div className="flex items-center gap-3">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <FileText size={16} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy">Introducere</h2>
          </div>
          <SectionEditButton
            isEditing={isEditing}
            isDirty={isDirty}
            onStartEdit={onStartEdit}
            onCancel={onCancel}
            onSave={onSave}
          />
        </div>

        <div className="p-5 space-y-4 font-sans">
          <div
            id="prop-field-title"
            className="group/row relative flex flex-col min-w-0 font-sans scroll-mt-28 rounded-lg transition-shadow"
          >
            <label
              onClick={() => {
                if (isEditing) introTitleInputRef.current?.focus();
              }}
              className={`flex items-center gap-1.5 px-2 text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none ${
                isEditing ? "cursor-pointer" : ""
              }`}
            >
              <span>Titlu proprietate</span>
              {isEditing && (
                <span className="text-gray-400 font-normal">
                  ({formatRomanianCharCount(currentTitleValue.length)})
                </span>
              )}
            </label>
            {isEditing ? (
              <div className="relative w-full">
                {titleHasOverflow && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none select-none absolute inset-0 rounded-md border border-transparent px-2 py-[7px] text-[14px] sm:text-[12px] leading-[20px] font-sans font-normal whitespace-pre-wrap break-words overflow-hidden transition-colors ${titleSurfaceBgClass}`}
                  >
                    <span className="text-gray-900">
                      {currentTitleValue.slice(0, SHORTEST_PORTAL_TITLE_MAX)}
                    </span>
                    <span className="text-orange-600">
                      {currentTitleValue.slice(SHORTEST_PORTAL_TITLE_MAX)}
                    </span>
                    {currentTitleValue.endsWith("\n") ? "\u200b" : null}
                  </div>
                )}
                <AutoResizeTextarea
                  ref={introTitleInputRef}
                  sizeVariant="md"
                  value={currentTitleValue}
                  onChange={(e) => onFieldChange("titlu", e.target.value)}
                  onFocus={() => setTitleFocused(true)}
                  onBlur={() => setTitleFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      (e.target as HTMLElement).blur();
                    }
                  }}
                  placeholder="Titlul proprietății afișat pe pagina publică..."
                  className={`relative z-10 !px-2 whitespace-pre-wrap break-words transition-colors ${titleBorderClass} ${
                    titleHasOverflow
                      ? "!bg-transparent hover:!bg-transparent focus:!bg-transparent !text-transparent caret-gray-900 selection:bg-sky-200/60"
                      : `${titleSurfaceBgClass} text-gray-900`
                  }`}
                />
              </div>
            ) : (
              <div className="relative w-full min-h-[48px] sm:min-h-9 px-2 py-[7px] rounded-md border border-transparent bg-transparent text-[14px] sm:text-[12px] font-normal text-gray-900 select-text leading-[20px] whitespace-pre-wrap break-words">
                {resolvedTitle ? (
                  renderTextWithLimitHighlight(resolvedTitle, SHORTEST_PORTAL_TITLE_MAX)
                ) : (
                  <span>-</span>
                )}
                {resolvedTitle && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(resolvedTitle);
                      if (ok) toast.success("Copiat: Titlu proprietate");
                      else toast.error("Nu s-a putut copia titlul.");
                    }}
                    className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-navy hover:border-gray-300 shadow-2xs transition-all absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer z-10"
                    title="Copiază Titlu proprietate"
                  >
                    <Copy size={11} />
                  </button>
                )}
              </div>
            )}
            <AtmFieldValidationMessage issues={titleIssues} className="px-2" />
          </div>

          <div
            id="prop-field-description"
            className="group/row relative flex flex-col min-w-0 font-sans scroll-mt-28 rounded-lg transition-shadow"
          >
            <label
              onClick={() => {
                if (isEditing) introTextareaRef.current?.focus();
              }}
              className={`flex items-center gap-2 px-2 text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none ${
                isEditing ? "cursor-pointer" : ""
              }`}
            >
              <span>Descriere</span>
            </label>
            {isEditing ? (
              <div className="relative w-full">
                {descHasOverflow && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none select-none absolute inset-0 rounded-md border border-transparent px-2 py-[7px] text-[14px] sm:text-[12px] leading-[20px] font-sans font-normal whitespace-pre-wrap break-words overflow-hidden transition-colors ${descSurfaceBgClass}`}
                  >
                    <span className="text-gray-900">
                      {currentSummaryValue.slice(0, SHORTEST_PORTAL_DESCRIPTION_MAX)}
                    </span>
                    <span className="text-orange-600">
                      {currentSummaryValue.slice(SHORTEST_PORTAL_DESCRIPTION_MAX)}
                    </span>
                    {currentSummaryValue.endsWith("\n") ? "\u200b" : null}
                  </div>
                )}
                <AutoResizeTextarea
                  ref={introTextareaRef}
                  sizeVariant="md"
                  value={currentSummaryValue}
                  onChange={(e) => onFieldChange("summary", e.target.value)}
                  onFocus={() => setIntroFocused(true)}
                  onBlur={() => setIntroFocused(false)}
                  placeholder="Descrierea proprietății afișată pe pagina publică..."
                  className={`relative z-10 !px-2 whitespace-pre-wrap break-words transition-colors ${descBorderClass} ${
                    descHasOverflow
                      ? "!bg-transparent hover:!bg-transparent focus:!bg-transparent !text-transparent caret-gray-900 selection:bg-sky-200/60"
                      : `${descSurfaceBgClass} text-gray-900`
                  }`}
                />
              </div>
            ) : (
              <div className="relative w-full min-h-[48px] sm:min-h-9 px-2 py-[7px] rounded-md border border-transparent bg-transparent text-[14px] sm:text-[12px] font-normal text-gray-900 select-text leading-[20px] whitespace-pre-wrap break-words">
                {summaryValue?.trim() ? (
                  renderTextWithLimitHighlight(summaryValue, SHORTEST_PORTAL_DESCRIPTION_MAX)
                ) : (
                  <span className="text-gray-400">-</span>
                )}
                {summaryValue?.trim() && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(summaryValue);
                      if (ok) toast.success("Copiat: Descriere");
                      else toast.error("Nu s-a putut copia descrierea.");
                    }}
                    className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-brand-navy hover:border-gray-300 shadow-2xs transition-all absolute right-2 top-2 cursor-pointer z-10"
                    title="Copiază Descriere"
                  >
                    <Copy size={11} />
                  </button>
                )}
              </div>
            )}
            <AtmFieldValidationMessage issues={descIssues} className="px-2" />
          </div>

          {onToggleDescriptionAppend && (
            <div className="px-2 pt-3 border-t border-gray-100 space-y-2.5">
              <p className="text-[14px] sm:text-[12px] leading-5 font-normal text-gray-700">
                Completează descrierea cu aceste date extrase automat de AI:
              </p>
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 max-w-[480px]">
                  <AtmSwitch
                    checked={descriptionAppends.apartament}
                    disabled={isSavingDescriptionAppends}
                    onChange={(checked) => onToggleDescriptionAppend("apartament", checked)}
                    label="Adaugă date apartament"
                  />
                  <AtmSwitch
                    checked={descriptionAppends.bloc}
                    disabled={isSavingDescriptionAppends}
                    onChange={(checked) => onToggleDescriptionAppend("bloc", checked)}
                    label="Adaugă date bloc"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 max-w-[480px]">
                  <AtmSwitch
                    checked={descriptionAppends.cartier}
                    disabled={isSavingDescriptionAppends}
                    onChange={(checked) => onToggleDescriptionAppend("cartier", checked)}
                    label="Adaugă date cartier"
                  />
                  <AtmSwitch
                    checked={descriptionAppends.transport}
                    disabled={isSavingDescriptionAppends}
                    onChange={(checked) => onToggleDescriptionAppend("transport", checked)}
                    label="Adaugă date transport"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
OrgPropertyIntroducereCard.displayName = "OrgPropertyIntroducereCard";
