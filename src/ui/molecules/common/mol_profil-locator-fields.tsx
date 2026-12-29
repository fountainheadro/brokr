import React from "react";
import { InlineDetailField } from "../../../components/InlineDetailField";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";

export const LOCATOR_PROFIL_CATEGORIE_OPTIONS = [
  "Investitor",
  "Proprietar rezident",
  "Proprietar nerezident",
  "Moștenitor",
] as const;

export const LOCATOR_PROFIL_IMPLICARE_OPTIONS = [
  "Directă",
  "Prin împuternicit",
  "Prin administrator",
] as const;

export const LOCATOR_PROFIL_FLEXIBILITATE_OPTIONS = [
  "Ridicată",
  "Medie",
  "Redusă",
] as const;

export interface ProfilLocatorValues {
  locatorProfilCategorie: string;
  locatorProfilImplicare: string;
  locatorProfilFlexibilitateNegociere: string;
  locatorProfilObservatii: string;
}

const FORM_SELECT_CLASS =
  "w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold bg-white cursor-pointer disabled:opacity-60";

const FORM_LABEL_CLASS = "block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1";

export const ProfilLocatorFormFields: React.FC<{
  values: ProfilLocatorValues;
  onChange: <K extends keyof ProfilLocatorValues>(
    key: K,
    value: ProfilLocatorValues[K]
  ) => void;
  disabled?: boolean;
  notesLabel?: string;
  notesPlaceholder?: string;
}> = ({
  values,
  onChange,
  disabled = false,
  notesLabel = "Observații profil locator",
  notesPlaceholder = "Observații privind profilul locatorului...",
}) => {
  return (
    <div className="space-y-3">
      {/* Row 1: Categorie (full width) */}
      <div>
        <label className={FORM_LABEL_CLASS}>Categorie</label>
        <select
          value={values.locatorProfilCategorie}
          onChange={(e) => onChange("locatorProfilCategorie", e.target.value)}
          disabled={disabled}
          className={FORM_SELECT_CLASS}
        >
          <option value="">Selectează...</option>
          {LOCATOR_PROFIL_CATEGORIE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>

      {/* Row 2: Implicare | Flexibilitate negociere */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={FORM_LABEL_CLASS}>Implicare</label>
          <select
            value={values.locatorProfilImplicare}
            onChange={(e) => onChange("locatorProfilImplicare", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {LOCATOR_PROFIL_IMPLICARE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={FORM_LABEL_CLASS}>Flexibilitate negociere</label>
          <select
            value={values.locatorProfilFlexibilitateNegociere}
            onChange={(e) => onChange("locatorProfilFlexibilitateNegociere", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {LOCATOR_PROFIL_FLEXIBILITATE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 3: Observații (full width) */}
      <div>
        <label className={FORM_LABEL_CLASS}>{notesLabel}</label>
        <AutoResizeTextarea
          sizeVariant="sm"
          value={values.locatorProfilObservatii}
          onChange={(e) => onChange("locatorProfilObservatii", e.target.value)}
          placeholder={notesPlaceholder}
          disabled={disabled}
        />
      </div>
    </div>
  );
};

export const ProfilLocatorDetailFields: React.FC<{
  values: ProfilLocatorValues;
  draft: ProfilLocatorValues;
  isEditing: boolean;
  disabled?: boolean;
  notesLabel?: string;
  notesPlaceholder?: string;
  onChange: <K extends keyof ProfilLocatorValues>(
    key: K,
    value: ProfilLocatorValues[K]
  ) => void;
}> = ({
  values,
  draft,
  isEditing,
  disabled = false,
  notesLabel = "Observații profil locator",
  notesPlaceholder = "Observații privind profilul locatorului...",
  onChange,
}) => {
  return (
    <div className="space-y-4">
      {/* Row 1: Categorie (full width) */}
      <InlineDetailField
        label="Categorie"
        options={[...LOCATOR_PROFIL_CATEGORIE_OPTIONS]}
        emptyOptionLabel="Selectează..."
        isEditing={isEditing}
        value={values.locatorProfilCategorie || "-"}
        editValue={draft.locatorProfilCategorie}
        onChange={(v) => onChange("locatorProfilCategorie", v)}
      />

      {/* Row 2: Implicare | Flexibilitate negociere */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <InlineDetailField
          label="Implicare"
          options={[...LOCATOR_PROFIL_IMPLICARE_OPTIONS]}
          emptyOptionLabel="Selectează..."
          isEditing={isEditing}
          value={values.locatorProfilImplicare || "-"}
          editValue={draft.locatorProfilImplicare}
          onChange={(v) => onChange("locatorProfilImplicare", v)}
        />
        <InlineDetailField
          label="Flexibilitate negociere"
          options={[...LOCATOR_PROFIL_FLEXIBILITATE_OPTIONS]}
          emptyOptionLabel="Selectează..."
          isEditing={isEditing}
          value={values.locatorProfilFlexibilitateNegociere || "-"}
          editValue={draft.locatorProfilFlexibilitateNegociere}
          onChange={(v) => onChange("locatorProfilFlexibilitateNegociere", v)}
        />
      </div>

      {/* Row 3: Observații (full width) */}
      <div className="min-w-0 font-sans">
        <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
          {notesLabel}
        </label>
        {isEditing ? (
          <AutoResizeTextarea
            sizeVariant="md"
            value={draft.locatorProfilObservatii}
            onChange={(e) => onChange("locatorProfilObservatii", e.target.value)}
            disabled={disabled}
            placeholder={notesPlaceholder}
          />
        ) : (
          <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
            {values.locatorProfilObservatii.trim() || <span className="text-gray-400">-</span>}
          </div>
        )}
      </div>
    </div>
  );
};
