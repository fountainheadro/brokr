import React, { useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import type { Lead } from "../../../services/leadsService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { CriteriaSectionKey } from "../../../utils/criteriaValueParsers";
import { SectionActionButtons } from "../../molecules/common/mol_detail-section-controls";
import { PropertyTagsPicker, type SelectedPropertyItem } from "../../../components/EntityTagPickers";
import {
  resolvePropertyRecordForNavigation,
  type SelectablePropertyTx,
} from "../../../hooks/useSelectableProperties";

export interface DetailInteresatDeSectionProps {
  activeItems: SelectedPropertyItem[];
  draftItems: SelectedPropertyItem[];
  properties: Lead[];
  transactionType: SelectablePropertyTx;
  isEditing: boolean;
  isSaving: boolean;
  cardShellClass: string;
  cardHeaderClass: string;
  iconBoxClass: string;
  labelStyle: string;
  pickerContainerStyle: string;
  onStartEdit: (section: CriteriaSectionKey) => void;
  onCancelEdit: () => void;
  onSaveSection: (section: CriteriaSectionKey) => void;
  setField: <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => void;
  onSelectProperty?: (property: Lead) => void;
}

export const DetailInteresatDeSection: React.FC<DetailInteresatDeSectionProps> = React.memo(
  ({
    activeItems,
    draftItems,
    properties,
    transactionType,
    isEditing,
    isSaving,
    cardShellClass,
    cardHeaderClass,
    iconBoxClass,
    labelStyle,
    pickerContainerStyle,
    onStartEdit,
    onCancelEdit,
    onSaveSection,
    setField,
    onSelectProperty,
  }) => {
    const [loadingKey, setLoadingKey] = useState<string | null>(null);

    const handleRowClick = async (item: SelectedPropertyItem) => {
      if (!onSelectProperty) return;
      const key = item.id || item.code || item.title;
      setLoadingKey(key);
      try {
        const found = await resolvePropertyRecordForNavigation(item, properties);
        if (found) {
          onSelectProperty(found);
        } else {
          toast.error("Proprietatea nu a fost găsită în portofoliu.");
        }
      } finally {
        setLoadingKey(null);
      }
    };

    return (
      <section id="sec-interesat-de" className={`${cardShellClass} h-full flex flex-col`}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Building2 size={15} />
            </div>
            <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
              Interesat de
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditing}
            isSaving={isSaving}
            onStartEdit={() => onStartEdit("interesati")}
            onCancel={onCancelEdit}
            onSave={() => onSaveSection("interesati")}
          />
        </div>

        <div className="p-5 flex-1">
          {isEditing ? (
            <PropertyTagsPicker
              label="Proprietăți"
              placeholder="Caută proprietate după ID sau titlu..."
              properties={properties}
              selected={draftItems}
              onChange={(next) => setField("interesatDeProperties", next)}
              disabled={isSaving}
              transactionType={transactionType}
              enableRemoteSearch
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          ) : activeItems.length === 0 ? (
            <span className="text-[14px] sm:text-[12px] text-gray-400">-</span>
          ) : (
            <table className="w-full table-auto text-left border-collapse text-[13px] sm:text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                  <th className="py-2 pl-0 pr-4 font-semibold whitespace-nowrap w-[1%]">ID</th>
                  <th className="py-2 pl-4 pr-0 font-semibold">Titlu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {activeItems.map((item, idx) => {
                  const rowKey = item.id || item.code || `${item.title}_${idx}`;
                  const isRowLoading = loadingKey === (item.id || item.code || item.title);
                  const displayTitle =
                    item.title || (item.code ? `Proprietate #${item.code}` : "-");
                  return (
                    <tr
                      key={rowKey}
                      onClick={() => {
                        if (onSelectProperty && !isRowLoading) {
                          void handleRowClick(item);
                        }
                      }}
                      className={
                        onSelectProperty
                          ? "group hover:bg-gray-50/70 transition-colors cursor-pointer"
                          : undefined
                      }
                    >
                      <td className="py-2.5 pl-0 pr-4 align-middle whitespace-nowrap w-[1%] tabular-nums">
                        {isRowLoading ? (
                          <span className="table-id-badge">
                            <Loader2 size={11} className="animate-spin text-gray-400 shrink-0" />
                            <span>{item.code ? item.code.replace(/^#+/, "") : "..."}</span>
                          </span>
                        ) : item.code ? (
                          <span
                            className={
                              onSelectProperty
                                ? "table-id-badge group-hover:bg-gray-200/80 group-hover:border-gray-300 group-hover:text-brand-navy transition-colors"
                                : "table-id-badge"
                            }
                          >
                            <Building2 size={11} className="text-gray-400 shrink-0" />
                            <span>{item.code.replace(/^#+/, "")}</span>
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-4 pr-0 align-middle w-full max-w-0">
                        <div
                          className={
                            onSelectProperty
                              ? "truncate text-[14px] sm:text-[12px] text-gray-800 group-hover:text-brand-navy group-hover:underline"
                              : "truncate text-[14px] sm:text-[12px] text-gray-800"
                          }
                          title={displayTitle}
                        >
                          {displayTitle}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    );
  }
);
DetailInteresatDeSection.displayName = "DetailInteresatDeSection";
