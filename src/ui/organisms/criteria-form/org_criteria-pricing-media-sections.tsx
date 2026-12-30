import React, { useRef, useState } from "react";
import { Upload, Plus, Link as LinkIcon, X, Image as ImageIcon } from "lucide-react";
import {
  getBuildingTypeFormLabels,
  TVA_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { AccordionSection } from "../../molecules/common/mol_criteria-form-controls";
import { CHIRIAS_DORIT_DURATA_OPTIONS } from "../../../components/DomainExtraSections";
import { AutoResizeTextarea } from "../../../components/AutoResizeTextarea";
import { OrgPropertyPublishingSection } from "../portals/org_property-publishing-section";
import {
  getTodayLocalIsoDate,
  parseAvailabilityIsoDate,
} from "../../../utils/availabilityDateUtils";

export interface CriteriaPricingIntroSectionsProps {
  state: PropertyCriteriaFormState;
  disabled: boolean;
  isChirias: boolean;
  isOwnerVariant: boolean;
  isPropertyInternal: boolean;
  hideComision?: boolean;
  hideIntroducere?: boolean;
  inputClass: string;
  selectClass: string;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
}

export const CriteriaIntroducereSection: React.FC<{
  state: PropertyCriteriaFormState;
  disabled: boolean;
  inputClass: string;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
}> = React.memo(({ state, disabled, inputClass, isSectionOpen, toggleSection, setField }) => (
  <AccordionSection
    title="Introducere"
    isOpen={isSectionOpen("introducere")}
    onToggle={() => toggleSection("introducere")}
  >
    <div>
      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
        Titlu proprietate
      </label>
      <input
        type="text"
        value={state.propertyTitle}
        onChange={(e) => setField("propertyTitle", e.target.value)}
        placeholder={getBuildingTypeFormLabels(state.buildingType).titlePlaceholder}
        className={inputClass}
      />
    </div>
    <div>
      <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
        Descriere
      </label>
      <AutoResizeTextarea
        sizeVariant="sm"
        value={state.requirements}
        onChange={(e) => setField("requirements", e.target.value)}
        placeholder="Descrierea proprietății..."
        disabled={disabled}
      />
    </div>
  </AccordionSection>
));

export const CriteriaPricingIntroSections: React.FC<CriteriaPricingIntroSectionsProps> = React.memo(
  ({
    state,
    disabled,
    isChirias,
    isOwnerVariant,
    isPropertyInternal,
    hideComision = false,
    hideIntroducere = false,
    inputClass,
    selectClass,
    isSectionOpen,
    toggleSection,
    setField,
  }) => (
    <>
      <AccordionSection
        title="Preț și condiții"
        isOpen={isSectionOpen("pretConditii")}
        onToggle={() => toggleSection("pretConditii")}
      >
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              {isPropertyInternal ? "Preț" : "Preț maxim"}
            </label>
            <input
              type="text"
              value={state.pret}
              onChange={(e) => setField("pret", e.target.value)}
              placeholder={isChirias ? "ex. 600 € / lună" : "ex. 120.000 €"}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
              Disponibilitate
            </label>
            <input
              type="date"
              min={getTodayLocalIsoDate()}
              value={parseAvailabilityIsoDate(state.disponibilitate)}
              onChange={(e) => setField("disponibilitate", e.target.value)}
              disabled={disabled}
              className={inputClass}
            />
          </div>
        </div>

        {isChirias ? (
          <>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Avans
                </label>
                <input
                  type="text"
                  value={state.avans}
                  onChange={(e) => setField("avans", e.target.value)}
                  placeholder="ex. 1 lună"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Garanție
                </label>
                <input
                  type="text"
                  value={state.garantie}
                  onChange={(e) => setField("garantie", e.target.value)}
                  placeholder="ex. 1 lună"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Durată minimă contract
                </label>
                <select
                  value={state.chiriasDoritDurataMinima}
                  onChange={(e) => setField("chiriasDoritDurataMinima", e.target.value)}
                  className={selectClass}
                >
                  <option value="">Selectează...</option>
                  {CHIRIAS_DORIT_DURATA_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {!hideComision && (
                <div>
                  <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                    Comision
                  </label>
                  <input
                    type="text"
                    value={state.comision}
                    onChange={(e) => setField("comision", e.target.value)}
                    placeholder="ex. 50% + TVA"
                    className={inputClass}
                  />
                </div>
              )}
            </div>
          </>
        ) : isOwnerVariant ? (
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">TVA</label>
              <select
                value={state.tva}
                onChange={(e) => setField("tva", e.target.value)}
                disabled={disabled}
                className={selectClass}
              >
                <option value="">Selectează...</option>
                {TVA_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {!hideComision && (
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Comision
                </label>
                <input
                  type="text"
                  value={state.comision}
                  onChange={(e) => setField("comision", e.target.value)}
                  placeholder="ex. 2% + TVA"
                  className={inputClass}
                />
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">TVA</label>
                <select
                  value={state.tva}
                  onChange={(e) => setField("tva", e.target.value)}
                  disabled={disabled}
                  className={selectClass}
                >
                  <option value="">Selectează...</option>
                  {TVA_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Finanțare
                </label>
                <input
                  type="text"
                  value={state.modalitateAchizitie}
                  onChange={(e) => setField("modalitateAchizitie", e.target.value)}
                  placeholder="ex. Credit bancar / fonduri proprii"
                  className={inputClass}
                />
              </div>
            </div>

            {!hideComision && (
              <div>
                <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                  Comision
                </label>
                <input
                  type="text"
                  value={state.comision}
                  onChange={(e) => setField("comision", e.target.value)}
                  placeholder="ex. 2% + TVA"
                  className={inputClass}
                />
              </div>
            )}
          </>
        )}
      </AccordionSection>

      {isPropertyInternal && !hideIntroducere && (
        <CriteriaIntroducereSection
          state={state}
          disabled={disabled}
          inputClass={inputClass}
          isSectionOpen={isSectionOpen}
          toggleSection={toggleSection}
          setField={setField}
        />
      )}
    </>
  )
);

export interface CriteriaNotesMediaSectionsProps {
  notes: string;
  manualPhotos: string[];
  selectedPublishingPortals?: string[];
  publishingPortalOptions?: Record<string, Record<string, boolean>>;
  disabled: boolean;
  isPropertyInternal: boolean;
  hideNotes?: boolean;
  notesTitle?: string;
  afterNotesSlot?: React.ReactNode;
  afterPublishingSlot?: React.ReactNode;
  isSectionOpen: (key: string) => boolean;
  toggleSection: (key: string) => void;
  onChangeNotes: (next: string) => void;
  onChangePhotos: (updater: (prev: string[]) => string[]) => void;
  onTogglePublishingPortal?: (providerId: string, selected: boolean) => void;
  onChangePublishingPortalOption?: (providerId: string, optionKey: string, value: boolean) => void;
}

export const CriteriaNotesMediaSections: React.FC<CriteriaNotesMediaSectionsProps> = React.memo(
  ({
    notes,
    manualPhotos,
    selectedPublishingPortals = [],
    publishingPortalOptions = {},
    disabled,
    isPropertyInternal,
    hideNotes = false,
    notesTitle,
    afterNotesSlot,
    afterPublishingSlot,
    isSectionOpen,
    toggleSection,
    onChangeNotes,
    onChangePhotos,
    onTogglePublishingPortal,
    onChangePublishingPortalOption,
  }) => {
    const [photoUrlDraft, setPhotoUrlDraft] = useState("");
    const mediaFileInputRef = useRef<HTMLInputElement | null>(null);

    const handleManualPhotoFiles = (files: FileList | File[]) => {
      const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
      if (valid.length === 0) return;
      valid.forEach((file) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === "string") {
            const dataUrl = ev.target.result;
            onChangePhotos((prev) => [...prev, dataUrl]);
          }
        };
        reader.readAsDataURL(file);
      });
    };

    const handleAddManualPhotoUrl = () => {
      const trimmed = photoUrlDraft.trim();
      if (!trimmed) return;
      if (
        !/^https?:\/\//i.test(trimmed) &&
        !trimmed.startsWith("/api/") &&
        !trimmed.startsWith("data:image/")
      ) {
        return;
      }
      onChangePhotos((prev) => [...prev, trimmed]);
      setPhotoUrlDraft("");
    };

    return (
      <>
        {!hideNotes && (
          <AccordionSection
            title={notesTitle ?? (isPropertyInternal ? "Note" : "Alte informații")}
            isOpen={isSectionOpen("alteInformatii")}
            onToggle={() => toggleSection("alteInformatii")}
          >
            <div>
              <label className="block text-[13px] sm:text-[11px] font-semibold text-gray-700 mb-1">
                Note și observații
              </label>
              <AutoResizeTextarea
                sizeVariant="sm"
                value={notes}
                onChange={(e) => onChangeNotes(e.target.value)}
                placeholder="Note și observații suplimentare..."
                disabled={disabled}
              />
            </div>
          </AccordionSection>
        )}

        {afterNotesSlot}

        {isPropertyInternal && (
          <AccordionSection
            title={
              selectedPublishingPortals.length > 0
                ? `Publicare (${selectedPublishingPortals.length} selectate)`
                : "Publicare"
            }
            isOpen={isSectionOpen("publicare")}
            onToggle={() => toggleSection("publicare")}
          >
            <OrgPropertyPublishingSection
              mode="draft"
              selectedPortals={selectedPublishingPortals}
              portalOptions={publishingPortalOptions}
              onTogglePortal={(providerId, selected) =>
                onTogglePublishingPortal?.(providerId, selected)
              }
              onChangePortalOption={(providerId, optionKey, value) =>
                onChangePublishingPortalOption?.(providerId, optionKey, value)
              }
            />
          </AccordionSection>
        )}

        {afterPublishingSlot}

        {isPropertyInternal && (
          <AccordionSection
            title={`Galerie media (${manualPhotos.length})`}
            isOpen={isSectionOpen("galerieMedia")}
            onToggle={() => toggleSection("galerieMedia")}
          >
            <div className="space-y-3">
              <div
                onClick={() => mediaFileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleManualPhotoFiles(e.dataTransfer.files);
                  }
                }}
                className="p-3 rounded-lg border border-dashed border-gray-300 bg-gray-50/70 hover:border-brand-gold hover:bg-amber-50/20 transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 text-[13px] sm:text-[11px] text-gray-600">
                  <Upload size={13} className="text-brand-gold shrink-0" />
                  <span>Încarcă sau trage fotografii (JPG, PNG, WEBP)</span>
                </div>
                <span className="h-[40px] sm:h-7 px-2.5 rounded-md bg-white border border-gray-200 text-[13px] sm:text-[11px] font-semibold text-brand-navy flex items-center gap-1 shrink-0">
                  <Plus size={11} className="text-brand-gold" />
                  <span>Adaugă</span>
                </span>
                <input
                  ref={mediaFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleManualPhotoFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <LinkIcon
                    size={12}
                    className="text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={photoUrlDraft}
                    onChange={(e) => setPhotoUrlDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddManualPhotoUrl();
                      }
                    }}
                    placeholder="Sau lipește URL imagine (https://...)"
                    className="w-full h-[44px] sm:h-8 pl-7 pr-2.5 text-[13px] sm:text-xs font-normal border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddManualPhotoUrl}
                  className="h-[44px] sm:h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-semibold text-brand-navy cursor-pointer shrink-0"
                >
                  Adaugă URL
                </button>
              </div>

              {manualPhotos.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {manualPhotos.map((src, idx) => (
                    <div
                      key={`manual-photo-${idx}`}
                      className="relative aspect-[4/3] rounded-md overflow-hidden border border-gray-200 bg-gray-100 group"
                    >
                      <img
                        src={src}
                        alt={`Foto ${idx + 1}`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[11px] sm:text-[9px] tabular-nums">
                        {idx === 0 ? "Copertă" : `#${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangePhotos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-1 right-1 h-5 w-5 rounded bg-white/90 hover:bg-red-600 text-gray-700 hover:text-white flex items-center justify-center cursor-pointer"
                        title="Șterge"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-4 text-center rounded-md border border-dashed border-gray-200 bg-gray-50/50 text-[13px] sm:text-[11px] text-gray-400 flex flex-col items-center gap-1">
                  <ImageIcon size={16} className="text-gray-300" />
                  <span>Nicio fotografie atașată</span>
                </div>
              )}
            </div>
          </AccordionSection>
        )}
      </>
    );
  }
);
