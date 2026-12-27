import React from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  FileCheck2,
  UserCheck,
  Sparkles,
  MapPin,
  ArrowUpRight,
  Building2,
} from "lucide-react";
import { InlineDetailField } from "./InlineDetailField";
import { ProtectedPublicImage } from "./ProtectedPublicImage";
import { TagMultiSelect } from "./TagMultiSelect";
import { AutoResizeTextarea } from "./AutoResizeTextarea";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { formatCardPriceWithEuro } from "../utils/leadPresentationUtils";
import type { SimilarPublicPropertySummary } from "../services/leadsService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { MolIntermediereContractFile } from "../ui/molecules/common/mol_intermediere-contract-file";
import {
  MolGeneratedContractsPicker,
  type SelectedGeneratedContractItem,
} from "../ui/molecules/common/mol_generated-contracts-picker";

export const INTERMEDIERE_TIP_OPTIONS = [
  "Exclusivitate",
  "Reprezentare",
  "Intermediere simplă",
  "Colaborare",
] as const;

export const INTERMEDIERE_CONTRACT_OPTIONS = [
  "Semnat olograf",
  "Semnat electronic",
  "Semnat în platformă",
  "Nesemnat",
] as const;

export function getIntermediereContractOptions(hasDocumentsAccess: boolean): string[] {
  return hasDocumentsAccess
    ? [...INTERMEDIERE_CONTRACT_OPTIONS]
    : INTERMEDIERE_CONTRACT_OPTIONS.filter((opt) => opt !== "Semnat în platformă");
}

export function isIntermediereFileContractOption(value?: string | null): boolean {
  const norm = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return norm === "semnat olograf" || norm === "semnat electronic";
}

export function isIntermedierePlatformContractOption(value?: string | null): boolean {
  const norm = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return norm === "semnat in platforma";
}

export const CHIRIAS_DORIT_PROFIL_OPTIONS = [
  "Angajați",
  "Companie",
  "Cuplu",
  "Familie cu copii",
  "Familie fără copii",
  "Pensionari",
  "Persoană singură",
  "Străini",
  "Studenți",
] as const;

export const CHIRIAS_DORIT_DURATA_OPTIONS = [
  "3 luni",
  "6 luni",
  "12 luni",
  "24 luni",
  "36 luni",
  "48 luni",
  "60 luni",
] as const;

export const CHIRIAS_DORIT_ANIMALE_OPTIONS = [
  "Fără",
  "Pisică",
  "Câine",
  "Altele",
] as const;

export const CHIRIAS_DORIT_FUMATORI_OPTIONS = [
  "Acceptați",
  "Neacceptați",
  "Doar pe balcon",
] as const;

export const CHIRIAS_CLIENT_FUMATORI_OPTIONS = [
  "Da",
  "Nu",
] as const;

export const CUMPARATOR_TIP_FINANTARE_OPTIONS = [
  "Cash",
  "Credit ipotecar",
  "Noua Casă",
  "Credit de nevoi personale",
  "Mixt (cash + credit)",
  "Altul",
] as const;

export const CUMPARATOR_STADIU_FINANTARE_OPTIONS = [
  "Neînceput",
  "În pregătire",
  "Preaprobat",
  "Aprobat",
  "În curs de acordare",
] as const;

export function isCreditFinantareOption(value?: string | null): boolean {
  const norm = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!norm) return false;
  return (
    norm === "credit" ||
    norm === "credit ipotecar" ||
    norm === "noua casa" ||
    norm === "credit de nevoi personale" ||
    norm === "mixt (cash + credit)" ||
    norm === "mixt" ||
    norm.includes("credit") ||
    norm.includes("noua casa") ||
    norm.includes("mixt")
  );
}

export const ACTE_TIP_PROPRIETATE_OPTIONS = [
  "Contract vânzare-cumpărare",
  "Moștenire",
  "Donație",
  "Construcție nouă",
  "Altul",
] as const;

export const ACTE_CADASTRU_OPTIONS = [
  "Da",
  "În curs",
  "Nu",
] as const;

export const ACTE_CERTIFICAT_ENERGETIC_OPTIONS = [
  "Clasa A",
  "Clasa B",
  "Clasa C",
  "În curs",
  "Fără",
] as const;

export const ACTE_SARCINI_OPTIONS = [
  "Liber de sarcini",
  "Cu ipotecă bancară",
  "Alte sarcini",
] as const;

const FORM_INPUT_CLASS =
  "w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold bg-white disabled:opacity-60";

const FORM_SELECT_CLASS =
  "w-full h-[44px] sm:h-8 px-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold bg-white cursor-pointer disabled:opacity-60";

const FORM_LABEL_CLASS =
  "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none";

const ReadOnlyChipsRow: React.FC<{
  label: string;
  items: string[];
}> = ({ label, items }) => (
  <div className="min-w-0 font-sans">
    <div className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none">
      {label}
    </div>
    <div className="min-h-[48px] sm:min-h-9 p-[4px] border border-transparent flex flex-wrap items-center gap-1">
      {items.length === 0 ? (
        <span className="inline-flex items-center h-[26px] text-[14px] sm:text-[12px] text-gray-400 font-normal">-</span>
      ) : (
        items.map((item) => (
          <span
            key={item}
            className="inline-flex items-center h-[26px] px-2 rounded border border-gray-200 bg-gray-100 text-gray-800 text-[13px] sm:text-[11px] font-normal leading-none"
          >
            {item}
          </span>
        ))
      )}
    </div>
  </div>
);

/* ============================================================================
 * 1. INFORMAȚII INTERMEDIERE (Închirieri & Vânzări — lead-uri, cereri, proprietăți)
 * ============================================================================ */

export interface IntermediereValues {
  intermediereTip: string;
  intermediereComision: string;
  intermediereContract: string;
  intermediereContractFileUrl: string;
  intermediereContractFileKey: string;
  intermediereContractFileName: string;
  intermediereContractIds: SelectedGeneratedContractItem[];
  intermediereObservatii: string;
}

export const IntermediereFormFields: React.FC<{
  values: IntermediereValues;
  onChange: <K extends keyof IntermediereValues>(key: K, value: IntermediereValues[K]) => void;
  disabled?: boolean;
}> = ({ values, onChange, disabled = false }) => {
  const { hasModule } = useTenantContext();
  const hasDocumentsAccess = hasModule("mod_documents");
  const contractOptions = getIntermediereContractOptions(hasDocumentsAccess);
  const showFilePicker = isIntermediereFileContractOption(values.intermediereContract);
  const showPlatformContracts =
    hasDocumentsAccess && isIntermedierePlatformContractOption(values.intermediereContract);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Tip intermediere
          </label>
          <select
            value={values.intermediereTip}
            onChange={(e) => onChange("intermediereTip", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {INTERMEDIERE_TIP_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Comision intermediere
          </label>
          <input
            type="text"
            value={values.intermediereComision}
            onChange={(e) => onChange("intermediereComision", e.target.value)}
            placeholder="ex. 2% + TVA"
            disabled={disabled}
            className={FORM_INPUT_CLASS}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Contract reprezentare
          </label>
          <select
            value={values.intermediereContract}
            onChange={(e) => onChange("intermediereContract", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {contractOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {showFilePicker && (
          <MolIntermediereContractFile
            size="sm"
            isEditing
            disabled={disabled}
            value={{
              fileUrl: values.intermediereContractFileUrl,
              fileKey: values.intermediereContractFileKey,
              fileName: values.intermediereContractFileName,
            }}
            onChange={(next) => {
              onChange("intermediereContractFileUrl", next.fileUrl);
              onChange("intermediereContractFileKey", next.fileKey);
              onChange("intermediereContractFileName", next.fileName);
            }}
          />
        )}

        {showPlatformContracts && (
          <MolGeneratedContractsPicker
            size="sm"
            isEditing
            disabled={disabled}
            selected={values.intermediereContractIds}
            onChange={(next) => onChange("intermediereContractIds", next)}
          />
        )}
      </div>

      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Observații intermediere
        </label>
        <AutoResizeTextarea
          sizeVariant="sm"
          value={values.intermediereObservatii}
          onChange={(e) => onChange("intermediereObservatii", e.target.value)}
          placeholder="Detalii reprezentare / colaborare..."
          disabled={disabled}
        />
      </div>
    </div>
  );
};

export const IntermediereDetailFields: React.FC<{
  values: IntermediereValues;
  draft: IntermediereValues;
  isEditing: boolean;
  disabled?: boolean;
  onChange: <K extends keyof IntermediereValues>(key: K, value: IntermediereValues[K]) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
}> = ({ values, draft, isEditing, disabled = false, onChange, onContractClick }) => {
  const { hasModule } = useTenantContext();
  const hasDocumentsAccess = hasModule("mod_documents");
  const contractOptions = getIntermediereContractOptions(hasDocumentsAccess);

  const activeContract = isEditing ? draft.intermediereContract : values.intermediereContract;
  const showFilePicker = isIntermediereFileContractOption(activeContract);
  const showPlatformContracts =
    hasDocumentsAccess && isIntermedierePlatformContractOption(activeContract);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <InlineDetailField
          label="Tip intermediere"
          options={[...INTERMEDIERE_TIP_OPTIONS]}
          isEditing={isEditing}
          value={values.intermediereTip || "-"}
          editValue={draft.intermediereTip}
          onChange={(v) => onChange("intermediereTip", v)}
        />
        <InlineDetailField
          label="Comision intermediere"
          type="text"
          isEditing={isEditing}
          value={values.intermediereComision || "-"}
          editValue={draft.intermediereComision}
          placeholder="ex. 2% + TVA"
          onChange={(v) => onChange("intermediereComision", v)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
        <InlineDetailField
          label="Contract reprezentare"
          options={contractOptions}
          isEditing={isEditing}
          value={values.intermediereContract || "-"}
          editValue={draft.intermediereContract}
          onChange={(v) => onChange("intermediereContract", v)}
        />

        {showFilePicker && (
          <MolIntermediereContractFile
            size="md"
            isEditing={isEditing}
            disabled={disabled}
            value={{
              fileUrl: isEditing
                ? draft.intermediereContractFileUrl
                : values.intermediereContractFileUrl,
              fileKey: isEditing
                ? draft.intermediereContractFileKey
                : values.intermediereContractFileKey,
              fileName: isEditing
                ? draft.intermediereContractFileName
                : values.intermediereContractFileName,
            }}
            onChange={(next) => {
              onChange("intermediereContractFileUrl", next.fileUrl);
              onChange("intermediereContractFileKey", next.fileKey);
              onChange("intermediereContractFileName", next.fileName);
            }}
          />
        )}

        {showPlatformContracts && (
          <MolGeneratedContractsPicker
            size="md"
            isEditing={isEditing}
            disabled={disabled}
            selected={isEditing ? draft.intermediereContractIds : values.intermediereContractIds}
            onChange={(next) => onChange("intermediereContractIds", next)}
            onContractClick={onContractClick}
          />
        )}
      </div>

      <div className="min-w-0 font-sans">
        <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
          Observații intermediere
        </label>
        {isEditing ? (
          <AutoResizeTextarea
            sizeVariant="md"
            value={draft.intermediereObservatii}
            onChange={(e) => onChange("intermediereObservatii", e.target.value)}
            disabled={disabled}
            placeholder="Detalii reprezentare / colaborare..."
          />
        ) : (
          <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
            {values.intermediereObservatii.trim() || <span className="text-gray-400">-</span>}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. PROFIL CHIRIAȘ (Închirieri -> Proprietăți & Detalii intern; exclus extern)
 * ============================================================================ */

export interface ChiriasDoritValues {
  chiriasDoritProfil: string[];
  chiriasDoritCategoriiEvitat: string[];
  chiriasDoritAnimale: string;
  chiriasDoritFumatori: string;
  chiriasDoritObservatii: string;
}

export const ChiriasDoritFormFields: React.FC<{
  values: ChiriasDoritValues;
  onChange: <K extends keyof ChiriasDoritValues>(key: K, value: ChiriasDoritValues[K]) => void;
  disabled?: boolean;
  profilLabel?: string;
  hideCategoriiEvitat?: boolean;
}> = ({
  values,
  onChange,
  disabled = false,
  profilLabel = "Categorii dorite",
  hideCategoriiEvitat = false,
}) => {
  const handleCategoriiDoriteChange = (next: string[]) => {
    onChange("chiriasDoritProfil", next);
    if (!hideCategoriiEvitat) {
      const cleanedEvitat = values.chiriasDoritCategoriiEvitat.filter((x) => !next.includes(x));
      if (cleanedEvitat.length !== values.chiriasDoritCategoriiEvitat.length) {
        onChange("chiriasDoritCategoriiEvitat", cleanedEvitat);
      }
    }
  };

  const handleCategoriiEvitatChange = (next: string[]) => {
    onChange("chiriasDoritCategoriiEvitat", next);
    const cleanedDorite = values.chiriasDoritProfil.filter((x) => !next.includes(x));
    if (cleanedDorite.length !== values.chiriasDoritProfil.length) {
      onChange("chiriasDoritProfil", cleanedDorite);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3">
        <TagMultiSelect
          label={profilLabel}
          options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
          selected={values.chiriasDoritProfil}
          onChange={handleCategoriiDoriteChange}
          placeholder="Caută categorii..."
          disabled={disabled}
          size="sm"
          labelClassName={FORM_LABEL_CLASS}
        />
        {!hideCategoriiEvitat && (
          <TagMultiSelect
            label="Categorii de evitat"
            options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
            selected={values.chiriasDoritCategoriiEvitat}
            onChange={handleCategoriiEvitatChange}
            placeholder="Caută categorii..."
            disabled={disabled}
            size="sm"
            labelClassName={FORM_LABEL_CLASS}
          />
        )}
      </div>
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Animale de companie
          </label>
          <select
            value={values.chiriasDoritAnimale}
            onChange={(e) => onChange("chiriasDoritAnimale", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {CHIRIAS_DORIT_ANIMALE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Fumători
          </label>
          <select
            value={values.chiriasDoritFumatori}
            onChange={(e) => onChange("chiriasDoritFumatori", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {CHIRIAS_DORIT_FUMATORI_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Observații profil chiriaș
        </label>
        <AutoResizeTextarea
          sizeVariant="sm"
          value={values.chiriasDoritObservatii}
          onChange={(e) => onChange("chiriasDoritObservatii", e.target.value)}
          placeholder="Preferințe locator privind chiriașul..."
          disabled={disabled}
        />
      </div>
    </div>
  );
};

export const ChiriasDoritDetailFields: React.FC<{
  values: ChiriasDoritValues;
  draft: ChiriasDoritValues;
  isEditing: boolean;
  disabled?: boolean;
  variant?: "owner" | "client";
  profilLabel?: string;
  hideCategoriiEvitat?: boolean;
  fumatoriOptionsOverride?: readonly string[];
  onChange: <K extends keyof ChiriasDoritValues>(key: K, value: ChiriasDoritValues[K]) => void;
}> = ({
  values,
  draft,
  isEditing,
  disabled = false,
  variant = "owner",
  profilLabel = "Categorii dorite",
  hideCategoriiEvitat = false,
  fumatoriOptionsOverride,
  onChange,
}) => {
  const isClientVariant = variant === "client";

  const handleCategoriiDoriteChange = (next: string[]) => {
    onChange("chiriasDoritProfil", next);
    if (!isClientVariant && !hideCategoriiEvitat) {
      const cleanedEvitat = draft.chiriasDoritCategoriiEvitat.filter((x) => !next.includes(x));
      if (cleanedEvitat.length !== draft.chiriasDoritCategoriiEvitat.length) {
        onChange("chiriasDoritCategoriiEvitat", cleanedEvitat);
      }
    }
  };

  const handleCategoriiEvitatChange = (next: string[]) => {
    onChange("chiriasDoritCategoriiEvitat", next);
    const cleanedDorite = draft.chiriasDoritProfil.filter((x) => !next.includes(x));
    if (cleanedDorite.length !== draft.chiriasDoritProfil.length) {
      onChange("chiriasDoritProfil", cleanedDorite);
    }
  };

  const fumatoriOptions = fumatoriOptionsOverride
    ? [...fumatoriOptionsOverride]
    : isClientVariant
      ? [...CHIRIAS_CLIENT_FUMATORI_OPTIONS]
      : [...CHIRIAS_DORIT_FUMATORI_OPTIONS];

  return (
    <div className="space-y-4">
      {isClientVariant ? (
        <div>
          {isEditing ? (
            <TagMultiSelect
              label="Categorie chiriaș"
              options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
              selected={draft.chiriasDoritProfil}
              onChange={handleCategoriiDoriteChange}
              placeholder="Caută categorie..."
              disabled={disabled}
            />
          ) : (
            <ReadOnlyChipsRow label="Categorie chiriaș" items={values.chiriasDoritProfil} />
          )}
        </div>
      ) : hideCategoriiEvitat ? (
        <div>
          {isEditing ? (
            <TagMultiSelect
              label={profilLabel}
              options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
              selected={draft.chiriasDoritProfil}
              onChange={handleCategoriiDoriteChange}
              placeholder="Caută categorii..."
              disabled={disabled}
            />
          ) : (
            <ReadOnlyChipsRow label={profilLabel} items={values.chiriasDoritProfil} />
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {isEditing ? (
            <>
              <TagMultiSelect
                label={profilLabel}
                options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
                selected={draft.chiriasDoritProfil}
                onChange={handleCategoriiDoriteChange}
                placeholder="Caută categorii..."
                disabled={disabled}
              />
              <TagMultiSelect
                label="Categorii de evitat"
                options={[...CHIRIAS_DORIT_PROFIL_OPTIONS]}
                selected={draft.chiriasDoritCategoriiEvitat}
                onChange={handleCategoriiEvitatChange}
                placeholder="Caută categorii..."
                disabled={disabled}
              />
            </>
          ) : (
            <>
              <ReadOnlyChipsRow label={profilLabel} items={values.chiriasDoritProfil} />
              <ReadOnlyChipsRow
                label="Categorii de evitat"
                items={values.chiriasDoritCategoriiEvitat}
              />
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <InlineDetailField
          label="Animale de companie"
          options={[...CHIRIAS_DORIT_ANIMALE_OPTIONS]}
          isEditing={isEditing}
          value={values.chiriasDoritAnimale || "-"}
          editValue={draft.chiriasDoritAnimale}
          onChange={(v) => onChange("chiriasDoritAnimale", v)}
        />
        <InlineDetailField
          label="Fumători"
          options={fumatoriOptions}
          isEditing={isEditing}
          value={values.chiriasDoritFumatori || "-"}
          editValue={draft.chiriasDoritFumatori}
          onChange={(v) => onChange("chiriasDoritFumatori", v)}
        />
      </div>

      <div className="min-w-0 font-sans">
        <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
          Observații profil chiriaș
        </label>
        {isEditing ? (
          <AutoResizeTextarea
            sizeVariant="md"
            value={draft.chiriasDoritObservatii}
            onChange={(e) => onChange("chiriasDoritObservatii", e.target.value)}
            disabled={disabled}
            placeholder={
              isClientVariant
                ? "Detalii despre chiriaș (ocupație, număr persoane, alte informații)..."
                : "Preferințe locator privind chiriașul..."
            }
          />
        ) : (
          <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
            {values.chiriasDoritObservatii.trim() || <span className="text-gray-400">-</span>}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. PROFIL CUMPĂRĂTOR (Vânzări -> Proprietăți & Detalii intern; exclus extern)
 * ============================================================================ */

export interface CumparatorDoritValues {
  cumparatorDoritTipFinantare: string;
  cumparatorDoritSumaCash: string;
  cumparatorDoritSumaCredit: string;
  cumparatorDoritStadiuFinantare: string;
}

export const CumparatorDoritFormFields: React.FC<{
  values: CumparatorDoritValues;
  onChange: <K extends keyof CumparatorDoritValues>(
    key: K,
    value: CumparatorDoritValues[K]
  ) => void;
  disabled?: boolean;
}> = ({ values, onChange, disabled = false }) => {
  const showCreditFields = isCreditFinantareOption(values.cumparatorDoritTipFinantare);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Tip finanțare
          </label>
          <select
            value={values.cumparatorDoritTipFinantare}
            onChange={(e) => onChange("cumparatorDoritTipFinantare", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {CUMPARATOR_TIP_FINANTARE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
            Stadiu finanțare
          </label>
          <select
            value={values.cumparatorDoritStadiuFinantare}
            onChange={(e) => onChange("cumparatorDoritStadiuFinantare", e.target.value)}
            disabled={disabled}
            className={FORM_SELECT_CLASS}
          >
            <option value="">Selectează...</option>
            {CUMPARATOR_STADIU_FINANTARE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showCreditFields && (
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Sumă cash
            </label>
            <input
              type="text"
              value={values.cumparatorDoritSumaCash}
              onChange={(e) => onChange("cumparatorDoritSumaCash", e.target.value)}
              placeholder="ex. 30.000 EUR"
              disabled={disabled}
              className={FORM_INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Sumă credit
            </label>
            <input
              type="text"
              value={values.cumparatorDoritSumaCredit}
              onChange={(e) => onChange("cumparatorDoritSumaCredit", e.target.value)}
              placeholder="ex. 90.000 EUR"
              disabled={disabled}
              className={FORM_INPUT_CLASS}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const CumparatorDoritDetailFields: React.FC<{
  values: CumparatorDoritValues;
  draft: CumparatorDoritValues;
  isEditing: boolean;
  disabled?: boolean;
  onChange: <K extends keyof CumparatorDoritValues>(
    key: K,
    value: CumparatorDoritValues[K]
  ) => void;
}> = ({ values, draft, isEditing, onChange }) => {
  const activeTip = isEditing
    ? draft.cumparatorDoritTipFinantare
    : values.cumparatorDoritTipFinantare;
  const showCreditFields =
    isCreditFinantareOption(activeTip) ||
    (!isEditing &&
      Boolean(
        values.cumparatorDoritSumaCash.trim() || values.cumparatorDoritSumaCredit.trim()
      ));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <InlineDetailField
          label="Tip finanțare"
          options={[...CUMPARATOR_TIP_FINANTARE_OPTIONS]}
          isEditing={isEditing}
          value={values.cumparatorDoritTipFinantare || "-"}
          editValue={draft.cumparatorDoritTipFinantare}
          onChange={(v) => onChange("cumparatorDoritTipFinantare", v)}
        />
        <InlineDetailField
          label="Stadiu finanțare"
          options={[...CUMPARATOR_STADIU_FINANTARE_OPTIONS]}
          isEditing={isEditing}
          value={values.cumparatorDoritStadiuFinantare || "-"}
          editValue={draft.cumparatorDoritStadiuFinantare}
          onChange={(v) => onChange("cumparatorDoritStadiuFinantare", v)}
        />
      </div>

      {showCreditFields && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InlineDetailField
            label="Sumă cash"
            type="text"
            isEditing={isEditing}
            value={values.cumparatorDoritSumaCash || "-"}
            editValue={draft.cumparatorDoritSumaCash}
            placeholder="ex. 30.000 EUR"
            onChange={(v) => onChange("cumparatorDoritSumaCash", v)}
          />
          <InlineDetailField
            label="Sumă credit"
            type="text"
            isEditing={isEditing}
            value={values.cumparatorDoritSumaCredit || "-"}
            editValue={draft.cumparatorDoritSumaCredit}
            placeholder="ex. 90.000 EUR"
            onChange={(v) => onChange("cumparatorDoritSumaCredit", v)}
          />
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 4. SITUAȚIE ACTE (Vânzări -> Proprietăți & Detalii intern; exclus extern)
 * ============================================================================ */

export interface SituatieActeValues {
  acteTipProprietate: string;
  acteCadastruIntabulare: string;
  acteCertificatEnergetic: string;
  acteSarciniIpoteci: string;
  acteObservatii: string;
}

export const SituatieActeFormFields: React.FC<{
  values: SituatieActeValues;
  onChange: <K extends keyof SituatieActeValues>(key: K, value: SituatieActeValues[K]) => void;
  disabled?: boolean;
}> = ({ values, onChange, disabled = false }) => (
  <div className="space-y-3">
    <div className="grid grid-cols-1 gap-3">
      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Act de proprietate
        </label>
        <select
          value={values.acteTipProprietate}
          onChange={(e) => onChange("acteTipProprietate", e.target.value)}
          disabled={disabled}
          className={FORM_SELECT_CLASS}
        >
          <option value="">Selectează...</option>
          {ACTE_TIP_PROPRIETATE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Cadastru și intabulare
        </label>
        <select
          value={values.acteCadastruIntabulare}
          onChange={(e) => onChange("acteCadastruIntabulare", e.target.value)}
          disabled={disabled}
          className={FORM_SELECT_CLASS}
        >
          <option value="">Selectează...</option>
          {ACTE_CADASTRU_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-3">
      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Certificat energetic
        </label>
        <select
          value={values.acteCertificatEnergetic}
          onChange={(e) => onChange("acteCertificatEnergetic", e.target.value)}
          disabled={disabled}
          className={FORM_SELECT_CLASS}
        >
          <option value="">Selectează...</option>
          {ACTE_CERTIFICAT_ENERGETIC_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
          Sarcini / Ipoteci
        </label>
        <select
          value={values.acteSarciniIpoteci}
          onChange={(e) => onChange("acteSarciniIpoteci", e.target.value)}
          disabled={disabled}
          className={FORM_SELECT_CLASS}
        >
          <option value="">Selectează...</option>
          {ACTE_SARCINI_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    </div>

    <div>
      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
        Observații acte
      </label>
      <AutoResizeTextarea
        sizeVariant="sm"
        value={values.acteObservatii}
        onChange={(e) => onChange("acteObservatii", e.target.value)}
        placeholder="Note juridice, extras CF, disponibilitate acte pentru credit..."
        disabled={disabled}
      />
    </div>
  </div>
);

export const SituatieActeDetailFields: React.FC<{
  values: SituatieActeValues;
  draft: SituatieActeValues;
  isEditing: boolean;
  disabled?: boolean;
  onChange: <K extends keyof SituatieActeValues>(key: K, value: SituatieActeValues[K]) => void;
}> = ({ values, draft, isEditing, disabled = false, onChange }) => (
  <div className="space-y-4">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <InlineDetailField
        label="Act de proprietate"
        options={[...ACTE_TIP_PROPRIETATE_OPTIONS]}
        isEditing={isEditing}
        value={values.acteTipProprietate || "-"}
        editValue={draft.acteTipProprietate}
        onChange={(v) => onChange("acteTipProprietate", v)}
      />
      <InlineDetailField
        label="Cadastru și intabulare"
        options={[...ACTE_CADASTRU_OPTIONS]}
        isEditing={isEditing}
        value={values.acteCadastruIntabulare || "-"}
        editValue={draft.acteCadastruIntabulare}
        onChange={(v) => onChange("acteCadastruIntabulare", v)}
      />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <InlineDetailField
        label="Certificat energetic"
        options={[...ACTE_CERTIFICAT_ENERGETIC_OPTIONS]}
        isEditing={isEditing}
        value={values.acteCertificatEnergetic || "-"}
        editValue={draft.acteCertificatEnergetic}
        onChange={(v) => onChange("acteCertificatEnergetic", v)}
      />
      <InlineDetailField
        label="Sarcini / Ipoteci"
        options={[...ACTE_SARCINI_OPTIONS]}
        isEditing={isEditing}
        value={values.acteSarciniIpoteci || "-"}
        editValue={draft.acteSarciniIpoteci}
        onChange={(v) => onChange("acteSarciniIpoteci", v)}
      />
    </div>
    <div className="min-w-0 font-sans">
      <label className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none">
        Observații acte
      </label>
      {isEditing ? (
        <AutoResizeTextarea
          sizeVariant="md"
          value={draft.acteObservatii}
          onChange={(e) => onChange("acteObservatii", e.target.value)}
          disabled={disabled}
          placeholder="Note juridice, extras CF, disponibilitate acte pentru credit..."
        />
      ) : (
        <div className="min-h-[48px] sm:min-h-9 py-[7px] border border-transparent text-[14px] sm:text-[12px] leading-[20px] font-normal text-gray-900 whitespace-pre-wrap break-words">
          {values.acteObservatii.trim() || <span className="text-gray-400">-</span>}
        </div>
      )}
    </div>
  </div>
);

/* ============================================================================
 * 5. PROPRIETĂȚI SIMILARE (Exclusiv Detalii proprietate extern — evidențiată)
 * ============================================================================ */

export const SimilarPropertiesSection: React.FC<{
  items: SimilarPublicPropertySummary[];
  isRent: boolean;
  onAuthExpired?: () => void;
}> = ({ items, isRent, onAuthExpired }) => (
  <section
    id="similare"
    className="rounded-xl border-2 border-brand-gold/45 bg-gradient-to-b from-[#FAF6EE] via-white to-white overflow-hidden shadow-sm scroll-mt-[6.5rem] font-sans"
  >
    <div className="px-5 py-4 bg-brand-navy text-white border-b border-brand-gold/30 flex items-center justify-between gap-3 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-gold/20 text-brand-gold flex items-center justify-center shrink-0">
          <Sparkles size={16} />
        </div>
        <div className="min-w-0">
          <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-white truncate">
            Proprietăți similare
          </h2>
          <p className="text-[13px] sm:text-[11px] text-white/70 font-normal truncate">
            Alte oferte de {isRent ? "închiriere" : "vânzare"} recomandate din portofoliu
          </p>
        </div>
      </div>
      {items.length > 0 && (
        <span className="px-2 py-0.5 rounded bg-brand-gold/20 border border-brand-gold/40 text-brand-gold text-[13px] sm:text-[11px] font-semibold tabular-nums shrink-0">
          {items.length}
        </span>
      )}
    </div>

    <div className="p-5">
      {items.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {items.map((item) => {
            const shareCode = (item.shareCode || item.propertyId || item.id).trim();
            const sharePath = `/share/${encodeURIComponent(shareCode)}`;
            const isProtectedImg = Boolean(item.coverImage?.startsWith("/api/public-image?"));
            const metaParts = [
              item.rooms ? `${item.rooms} cam.` : "",
              item.usefulArea ? `${String(item.usefulArea).replace(/\s*mp$/i, "")} mp` : "",
            ].filter(Boolean);

            return (
              <Link
                key={item.id || shareCode}
                to={sharePath}
                className="group flex flex-col bg-white rounded-xl border border-gray-200 hover:border-brand-gold hover:shadow-md transition-all overflow-hidden"
              >
                <div className="relative aspect-[16/10] w-full bg-gray-100 overflow-hidden">
                  {item.coverImage ? (
                    isProtectedImg ? (
                      <ProtectedPublicImage
                        src={getThumbnailImageUrl(item.coverImage, 640)}
                        alt={item.title}
                        fit="cover"
                        onAuthExpired={onAuthExpired}
                        className="group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <img
                        src={getThumbnailImageUrl(item.coverImage, 640)}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                    )
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-300">
                      <Building2 size={24} />
                    </div>
                  )}

                  {item.propertyId && (
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-brand-navy/85 text-white text-[12px] sm:text-[10px] font-semibold tabular-nums">
                      <Building2 size={10} className="text-brand-gold shrink-0" />
                      <span>{item.propertyId.replace(/^#+/, "")}</span>
                    </span>
                  )}
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy line-clamp-2 group-hover:text-brand-gold transition-colors leading-snug">
                      {item.title}
                    </div>
                    {item.zone && (
                      <div className="flex items-center gap-1 text-[13px] sm:text-[11px] text-gray-500 truncate">
                        <MapPin size={11} className="text-brand-gold shrink-0" />
                        <span className="truncate">{item.zone}</span>
                      </div>
                    )}
                    {metaParts.length > 0 && (
                      <div className="text-[13px] sm:text-[11px] text-gray-600">{metaParts.join(" • ")}</div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                    <span className="text-[15px] sm:text-[13px] font-semibold text-brand-navy tabular-nums truncate">
                      {formatCardPriceWithEuro(item.price, "La cerere")}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[13px] sm:text-[11px] font-semibold text-brand-gold shrink-0">
                      <span>Vezi</span>
                      <ArrowUpRight size={12} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="py-7 px-4 text-center rounded-lg border border-dashed border-brand-gold/35 bg-white/80">
          <p className="text-[13px] sm:text-xs font-medium text-gray-600">
            Momentan nu există alte proprietăți similare publicate în această categorie.
          </p>
        </div>
      )}
    </div>
  </section>
);

export const SECTION_ICONS = {
  intermediere: Briefcase,
  chiriasDorit: UserCheck,
  cumparatorDorit: UserCheck,
  situatieActe: FileCheck2,
};
