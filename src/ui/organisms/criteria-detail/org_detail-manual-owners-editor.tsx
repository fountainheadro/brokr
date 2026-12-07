import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Contact, ContactPersonType } from "../../../services/contactsService";
import {
  DuplicateContactPhoneWarning,
  findExistingContactByPhone,
  type MatchedExistingContact,
} from "../../../components/EntityTagPickers";
import {
  PersonTypeSelectField,
  ManualContactBasicFields,
  formatManualContactFullName,
  MAX_MANUAL_OWNERS,
  type ManualContactFormData,
} from "../../../components/ManualContactFields";

export interface DetailManualOwnersEditorProps {
  contacts: Contact[];
  manualContact: ManualContactFormData;
  manualContacts?: ManualContactFormData[];
  isVanzari: boolean;
  disabled: boolean;
  onManualPersonTypeChange: (nextType: ContactPersonType) => void;
  onManualContactChange: (
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onManualOwnerChangeAt: (
    index: number,
    updater: (prev: ManualContactFormData) => ManualContactFormData
  ) => void;
  onAddManualOwner: () => void;
  onRemoveManualOwner: (index: number) => void;
  onResolveDuplicateContact: (matched: MatchedExistingContact, openEdit: boolean) => void;
}

export const DetailManualOwnersEditor: React.FC<DetailManualOwnersEditorProps> = React.memo(
  ({
    contacts,
    manualContact,
    manualContacts,
    isVanzari,
    disabled,
    onManualPersonTypeChange,
    onManualContactChange,
    onManualOwnerChangeAt,
    onAddManualOwner,
    onRemoveManualOwner,
    onResolveDuplicateContact,
  }) => {
    const renderManualPhoneWarning = (phoneValue: string) => {
      const matched = findExistingContactByPhone(contacts, phoneValue);
      if (!matched) return null;
      return (
        <DuplicateContactPhoneWarning
          matched={matched}
          disabled={disabled}
          onUse={(m) => onResolveDuplicateContact(m, false)}
          onEdit={(m) => onResolveDuplicateContact(m, true)}
        />
      );
    };

    const manualOwners =
      manualContacts && manualContacts.length > 0 ? manualContacts : [manualContact];
    const ownerSingular = isVanzari ? "Vânzător" : "Proprietar";
    const ownerSingularLower = isVanzari ? "vânzător" : "proprietar";

    if (manualContact.personType !== "fizica") {
      return (
        <ManualContactBasicFields
          data={manualContact}
          onChange={onManualContactChange}
          disabled={disabled}
          phoneWarning={renderManualPhoneWarning(manualContact.phone)}
        />
      );
    }

    return (
      <div className="space-y-3">
        <PersonTypeSelectField
          value={manualContact.personType}
          onChange={onManualPersonTypeChange}
          disabled={disabled}
        />

        {manualOwners.length === 1 ? (
          <ManualContactBasicFields
            data={manualOwners[0]}
            onChange={(updater) => onManualOwnerChangeAt(0, updater)}
            disabled={disabled}
            hidePersonType
            phoneWarning={renderManualPhoneWarning(manualOwners[0].phone)}
          />
        ) : (
          <div className="space-y-3">
            {manualOwners.map((owner, idx) => {
              const namePreview = formatManualContactFullName(owner);
              return (
                <div
                  key={`detail-manual-owner-${idx}`}
                  className="rounded-lg border border-gray-200 bg-gray-50/40 p-3 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-200/80">
                    <span className="text-[11px] font-semibold text-[#051D35] truncate">
                      {ownerSingular} {idx + 1}
                      {namePreview ? ` — ${namePreview}` : ""}
                    </span>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRemoveManualOwner(idx)}
                      title={`Șterge ${ownerSingularLower}`}
                      aria-label={`Șterge ${ownerSingularLower} ${idx + 1}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      <span>Șterge</span>
                    </button>
                  </div>
                  <ManualContactBasicFields
                    data={owner}
                    onChange={(updater) => onManualOwnerChangeAt(idx, updater)}
                    disabled={disabled}
                    hidePersonType
                    phoneWarning={renderManualPhoneWarning(owner.phone)}
                  />
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          disabled={disabled || manualOwners.length >= MAX_MANUAL_OWNERS}
          onClick={onAddManualOwner}
          className="w-full h-8 px-3 rounded-md border border-dashed border-gray-300 hover:border-[#BE9662] bg-gray-50/60 hover:bg-[#BE9662]/5 text-[11px] font-semibold text-[#051D35] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus size={13} className="text-[#BE9662]" />
          <span>
            Adaugă {ownerSingularLower} ({manualOwners.length}/{MAX_MANUAL_OWNERS})
          </span>
        </button>
      </div>
    );
  }
);

DetailManualOwnersEditor.displayName = "DetailManualOwnersEditor";
