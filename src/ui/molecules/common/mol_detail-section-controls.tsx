import React from "react";
import { Check, Edit3, Loader2, Pencil, X } from "lucide-react";

/** Full-width 4px-4px dashed horizontal divider matching card border color (#e5e7eb) */
export const SectionDashedDivider: React.FC<{ fullBleedClass?: string }> = React.memo(
  ({ fullBleedClass = "-mx-5 w-[calc(100%+2.5rem)]" }) => (
    <div
      role="separator"
      aria-hidden="true"
      className={`${fullBleedClass} h-px bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]`}
    />
  )
);
SectionDashedDivider.displayName = "SectionDashedDivider";

export interface SectionActionButtonsProps {
  isEditing: boolean;
  isSaving: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export const SectionActionButtons: React.FC<SectionActionButtonsProps> = React.memo(
  ({ isEditing, isSaving, onStartEdit, onCancel, onSave }) => {
    if (!isEditing) {
      return (
        <button
          type="button"
          onClick={onStartEdit}
          className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs shrink-0"
        >
          <Pencil size={11} className="text-brand-gold" />
          <span>Modifică</span>
        </button>
      );
    }

    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={isSaving}
          onClick={onCancel}
          className="h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <X size={11} />
          <span>Anulează</span>
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onSave}
          className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
        >
          {isSaving ? (
            <Loader2 size={12} className="animate-spin text-brand-gold" />
          ) : (
            <Check size={12} className="text-brand-gold" />
          )}
          <span>{isSaving ? "Se salvează..." : "Salvează"}</span>
        </button>
      </div>
    );
  }
);
SectionActionButtons.displayName = "SectionActionButtons";

export const ReadOnlyTagsField: React.FC<{
  label: string;
  items: string[];
  emptyText?: string;
}> = React.memo(({ label, items, emptyText = "-" }) => (
  <div className="min-w-0 font-sans">
    <div className="text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none">
      {label}
    </div>
    <div className="min-h-[48px] sm:min-h-9 p-[4px] border border-transparent flex flex-wrap items-center gap-1">
      {items.length === 0 ? (
        <span className="inline-flex items-center h-[26px] text-[14px] sm:text-[12px] text-gray-400 font-normal">
          {emptyText}
        </span>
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
));
ReadOnlyTagsField.displayName = "ReadOnlyTagsField";

export interface SectionEditButtonProps {
  isEditing: boolean;
  isDirty: boolean;
  isSaving?: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  disabled?: boolean;
}

export const SectionEditButton: React.FC<SectionEditButtonProps> = React.memo(
  ({ isEditing, isDirty, isSaving = false, onStartEdit, onCancel, onSave, disabled = false }) => {
    if (isSaving) {
      return (
        <button
          type="button"
          disabled
          className="h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-[11px] font-semibold bg-brand-navy/85 text-white border border-brand-navy/85 flex items-center gap-2 shadow-xs cursor-wait font-sans"
          title="Se salvează modificările..."
        >
          <Loader2 size={12} className="animate-spin text-brand-gold" />
          <span>Se salvează...</span>
        </button>
      );
    }

    if (disabled) return null;

    if (!isEditing) {
      return (
        <button
          type="button"
          onClick={onStartEdit}
          className="h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-700 hover:text-brand-navy border border-gray-200 transition-all flex items-center gap-2 shadow-2xs cursor-pointer font-sans"
          title="Modifică datele acestei secțiuni"
        >
          <Edit3 size={11} className="text-brand-gold" />
          <span>Modifică</span>
        </button>
      );
    }

    if (!isDirty) {
      return (
        <button
          type="button"
          onClick={onCancel}
          className="h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-500 hover:text-gray-800 border border-gray-300 transition-all flex items-center gap-2 shadow-2xs cursor-pointer font-sans"
          title="Renunță la editare"
        >
          <X size={11} className="text-gray-400" />
          <span>Cancel</span>
        </button>
      );
    }

    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-[44px] sm:h-8 px-2 rounded-md text-[13px] sm:text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-500 hover:text-gray-800 border border-gray-200 transition-all flex items-center gap-1 cursor-pointer font-sans"
          title="Renunță la modificări"
        >
          <X size={11} />
          <span>Cancel</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          className="h-[44px] sm:h-8 px-3 rounded-md text-[13px] sm:text-[11px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white border border-brand-navy transition-all flex items-center gap-2 shadow-xs cursor-pointer font-sans"
          title="Salvează modificările secțiunii"
        >
          <Check size={11} className="text-brand-gold" />
          <span>Salvează</span>
        </button>
      </div>
    );
  }
);
SectionEditButton.displayName = "SectionEditButton";
