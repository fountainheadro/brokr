import React, { useRef, useState } from "react";
import { BadgePercent, Copy, FileText } from "lucide-react";
import toast from "react-hot-toast";
import { CHIRIAS_DORIT_DURATA_OPTIONS } from "../../../components/DomainExtraSections";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
import { AttributeRow } from "../../molecules/common/mol_attribute-row";
import { SectionEditButton } from "../../molecules/common/mol_detail-section-controls";
import type { PortalFieldIssuesMap } from "../../../core/portals/cfg_portal-field-targets";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";
import { extractDigitsOnlyPrice } from "../../../utils/propertyPresentationDerivation";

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
      const isEmptyVal = valStr === "-" || valStr === "" || valStr === "N/A" || valStr === "null";
      const resolvedEditValue = extra?.numericOnly
        ? extractDigitsOnlyPrice(currentVal)
        : !isEmptyVal && typeof currentVal === "string"
          ? currentVal
          : "";

      return (
        <AttributeRow
          key={label}
          label={label}
          value={isEmptyVal ? <span className="text-gray-400">-</span> : currentVal}
          copyValue={!isEmptyVal && typeof currentVal === "string" ? currentVal : ""}
          isEditing={isEditing}
          editValue={resolvedEditValue}
          onEditChange={(newVal) => onFieldChange(label, newVal)}
          isLast={isLast}
          options={options}
          fieldId={extra?.fieldId}
          validationIssues={extra?.validationIssues}
          numericOnly={extra?.numericOnly}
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
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <BadgePercent size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">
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
              {renderRow("Disponibilitate", "Imediată")}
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
              {renderRow("TVA", "Scutit de TVA / conform legislației în vigoare")}
              {renderRow("Situație juridică", "Fara probleme")}
              {renderRow("Disponibilitate", "Imediată")}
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
  }) => {
    const [titleFocused, setTitleFocused] = useState(false);
    const [introFocused, setIntroFocused] = useState(false);
    const introTitleInputRef = useRef<HTMLTextAreaElement>(null);
    const introTextareaRef = useRef<HTMLTextAreaElement>(null);

    const resolvedTitle = titleValue || displayTitle;
    const titleIssues = fieldIssues?.title;
    const descIssues = fieldIssues?.description;
    const titleHasError = Boolean(titleIssues?.some((i) => i.severity === "error"));
    const titleHasWarn = !titleHasError && Boolean(titleIssues && titleIssues.length > 0);
    const descHasError = Boolean(descIssues?.some((i) => i.severity === "error"));
    const descHasWarn = !descHasError && Boolean(descIssues && descIssues.length > 0);

    return (
      <div
        id="sec-introducere"
        className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]"
      >
        <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <FileText size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Introducere</h2>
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
              className={`flex items-center gap-2 px-2 text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none ${
                isEditing ? "cursor-pointer" : ""
              }`}
            >
              <span>Titlu proprietate</span>
            </label>
            {isEditing ? (
              <AutoResizeTextarea
                ref={introTitleInputRef}
                sizeVariant="md"
                value={draftTitle ?? resolvedTitle}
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
                className={`!px-2 transition-colors ${
                  titleFocused
                    ? titleHasError
                      ? "!bg-red-50/40 !border-red-500 text-brand-navy"
                      : "!bg-amber-50/35 !border-brand-gold text-brand-navy"
                    : titleHasError
                      ? "bg-red-50/30 hover:bg-red-50/50 border-red-300 text-gray-900"
                      : titleHasWarn
                        ? "bg-amber-50/30 hover:bg-amber-50/50 border-amber-300 text-gray-900"
                        : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900"
                }`}
              />
            ) : (
              <div className="relative w-full min-h-9 px-2 py-[7px] rounded-md border border-transparent bg-transparent text-[12px] font-normal text-gray-900 select-text leading-[20px] whitespace-pre-wrap break-words">
                <span>{resolvedTitle || "-"}</span>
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
              className={`flex items-center gap-2 px-2 text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none ${
                isEditing ? "cursor-pointer" : ""
              }`}
            >
              <span>Descriere</span>
            </label>
            {isEditing ? (
              <AutoResizeTextarea
                ref={introTextareaRef}
                sizeVariant="md"
                value={draftSummary ?? summaryValue ?? ""}
                onChange={(e) => onFieldChange("summary", e.target.value)}
                onFocus={() => setIntroFocused(true)}
                onBlur={() => setIntroFocused(false)}
                placeholder="Descrierea proprietății afișată pe pagina publică..."
                className={`!px-2 transition-colors ${
                  introFocused
                    ? descHasError
                      ? "!bg-red-50/40 !border-red-500 text-brand-navy"
                      : "!bg-amber-50/35 !border-brand-gold text-brand-navy"
                    : descHasError
                      ? "bg-red-50/30 hover:bg-red-50/50 border-red-300 text-gray-900"
                      : descHasWarn
                        ? "bg-amber-50/30 hover:bg-amber-50/50 border-amber-300 text-gray-900"
                        : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900"
                }`}
              />
            ) : (
              <div className="relative w-full min-h-9 px-2 py-[7px] rounded-md border border-transparent bg-transparent text-[12px] font-normal text-gray-900 select-text leading-[20px] whitespace-pre-wrap break-words">
                {summaryValue?.trim() ? (
                  <span>{summaryValue}</span>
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
        </div>
      </div>
    );
  }
);
OrgPropertyIntroducereCard.displayName = "OrgPropertyIntroducereCard";
