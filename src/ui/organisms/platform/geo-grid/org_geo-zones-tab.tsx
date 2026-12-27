import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  ADMIN_LAYER_META,
  BUCHAREST_SECTORS,
  DEFAULT_ZONE_COLORS,
  isBucharestCity,
  type GeoAdminLayerType,
  type GeoZoneDefinition,
} from "../../../../core/geo/typ_h3-grid";
import type { GeoStudioTool } from "../../../../hooks/useGeoGridStudio";
import {
  AtmBadge,
  AtmButton,
  AtmInputText,
  AtmSelect,
  AtmSubmenuTab,
  type AtmSelectOption,
} from "../../../atoms/common";
import { MolFormField } from "../../../molecules/common/mol_form-field";

export interface OrgGeoZonesTabProps {
  cityName: string;
  activeAdminLayer: GeoAdminLayerType;
  adminLayerCounts: Record<GeoAdminLayerType, number>;
  zones: GeoZoneDefinition[];
  activeZoneId: string | null;
  scrollToZoneNonce: number;
  zoneCellCounts: Record<string, number>;
  onSelectAdminLayer: (layer: GeoAdminLayerType) => void;
  onSelectZone: (id: string) => void;
  onToolChange: (tool: GeoStudioTool) => void;
  onCreateZone: (input: {
    name: string;
    color: string;
    sector?: string;
    microZonesText?: string;
  }) => void;
  onUpdateZone: (
    zoneId: string,
    patch: { name?: string; color?: string; sector?: string; microZones?: string[] }
  ) => void;
  onDeleteZone: (id: string) => void;
}

const SECTOR_OPTIONS: AtmSelectOption[] = [
  { value: "", label: "Fără sector" },
  ...BUCHAREST_SECTORS.map((s) => ({ value: s, label: s })),
];

const COLOR_PRESETS = DEFAULT_ZONE_COLORS.slice(0, 8);

const LAYER_PLACEHOLDERS: Record<GeoAdminLayerType, string> = {
  oras: "ex: Limită București",
  sector: "ex: Sector 1",
  cartier: "ex: Floreasca, Dorobanți",
  zona: "ex: Zona Nord, Piața Victoriei",
};

export const OrgGeoZonesTab: React.FC<OrgGeoZonesTabProps> = React.memo(
  ({
    cityName,
    activeAdminLayer,
    adminLayerCounts,
    zones,
    activeZoneId,
    scrollToZoneNonce,
    zoneCellCounts,
    onSelectAdminLayer,
    onSelectZone,
    onToolChange,
    onCreateZone,
    onUpdateZone,
    onDeleteZone,
  }) => {
    const isBucharest = isBucharestCity(cityName);
    const showSectorDropdown = isBucharest && activeAdminLayer === "cartier";
    const showMicroZonesField = activeAdminLayer === "cartier";

    const availableSubLayers = useMemo(
      () => ADMIN_LAYER_META.filter((m) => !m.bucharestOnly || isBucharest),
      [isBucharest]
    );

    const activeLayerMeta = useMemo(
      () =>
        ADMIN_LAYER_META.find((m) => m.id === activeAdminLayer) || ADMIN_LAYER_META[2],
      [activeAdminLayer]
    );

    // Creation form state
    const [newZoneName, setNewZoneName] = useState("");
    const [newZoneSector, setNewZoneSector] = useState("");
    const [newZoneMicros, setNewZoneMicros] = useState("");
    const [newZoneColor, setNewZoneColor] = useState(
      DEFAULT_ZONE_COLORS[zones.length % DEFAULT_ZONE_COLORS.length]
    );

    // Inline edit state
    const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
    const [editName, setEditName] = useState("");
    const [editSector, setEditSector] = useState("");
    const [editMicros, setEditMicros] = useState("");
    const [editColor, setEditColor] = useState(DEFAULT_ZONE_COLORS[0]);

    // DOM refs for auto-scrolling when a map cell selects a zone
    const zoneRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

    // Reset transient editing state when switching city or admin sub-layer
    useEffect(() => {
      setNewZoneName("");
      setNewZoneSector("");
      setNewZoneMicros("");
      setEditingZoneId(null);
      setNewZoneColor(
        activeAdminLayer === "oras"
          ? activeLayerMeta.defaultColor
          : DEFAULT_ZONE_COLORS[zones.length % DEFAULT_ZONE_COLORS.length]
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cityName, activeAdminLayer]);

    // Auto-scroll selected zone row into view when selected from map cell or list
    useEffect(() => {
      if (!activeZoneId) return;
      const el = zoneRowRefs.current[activeZoneId];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }, [activeZoneId, scrollToZoneNonce]);

    const handleAddZoneSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!newZoneName.trim()) return;
      onCreateZone({
        name: newZoneName,
        color: newZoneColor,
        sector: showSectorDropdown ? newZoneSector : "",
        microZonesText: showMicroZonesField ? newZoneMicros : "",
      });
      setNewZoneName("");
      setNewZoneSector("");
      setNewZoneMicros("");
      setNewZoneColor(
        DEFAULT_ZONE_COLORS[(zones.length + 1) % DEFAULT_ZONE_COLORS.length]
      );
      onToolChange("brush");
    };

    const startEditingZone = (zone: GeoZoneDefinition) => {
      setEditingZoneId(zone.id);
      setEditName(zone.name);
      setEditSector(zone.sector || "");
      setEditMicros(zone.microZones.join(", "));
      setEditColor(zone.color);
    };

    const cancelEditingZone = () => {
      setEditingZoneId(null);
    };

    const handleSaveEdit = (e: React.FormEvent, zoneId: string) => {
      e.preventDefault();
      const trimmedName = editName.trim();
      if (!trimmedName) return;
      const microZones = showMicroZonesField
        ? editMicros
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean)
        : [];

      onUpdateZone(zoneId, {
        name: trimmedName,
        color: editColor,
        sector: showSectorDropdown ? editSector : "",
        microZones,
      });
      setEditingZoneId(null);
    };

    return (
      <div className="space-y-3">
        {/* Sub-layer switcher: Oraș | Sector (București) | Cartier | Zonă */}
        <div className="flex items-center gap-1 flex-wrap pb-2 border-b border-gray-100">
          {availableSubLayers.map((meta) => (
            <AtmSubmenuTab
              key={meta.id}
              label={meta.label}
              count={adminLayerCounts[meta.id]}
              active={activeAdminLayer === meta.id}
              onClick={() => onSelectAdminLayer(meta.id)}
            />
          ))}
        </div>

        {/* Create Element Card */}
        <form
          onSubmit={handleAddZoneSubmit}
          className="p-3 rounded-xl bg-gray-50/80 border border-gray-200 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] sm:text-xs font-semibold text-brand-navy">
              Adaugă {activeLayerMeta.singularLabel.toLowerCase()}
            </span>
            <AtmBadge variant="brand" size="sm">
              {cityName}
            </AtmBadge>
          </div>

          <MolFormField label={`Nume ${activeLayerMeta.label.toLowerCase()}`} required>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={newZoneColor}
                onChange={(e) => setNewZoneColor(e.target.value)}
                className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border border-gray-200 cursor-pointer shrink-0 p-0.5 bg-white"
                title="Culoare strat"
              />
              <AtmInputText
                sizeVariant="sm"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                placeholder={LAYER_PLACEHOLDERS[activeAdminLayer]}
              />
            </div>
          </MolFormField>

          {showSectorDropdown && (
            <MolFormField label="Sector">
              <AtmSelect
                sizeVariant="sm"
                value={newZoneSector}
                onChange={(e) => setNewZoneSector(e.target.value)}
                options={SECTOR_OPTIONS}
              />
            </MolFormField>
          )}

          {/* Quick color swatches */}
          <div className="flex items-center gap-1 flex-wrap">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNewZoneColor(preset)}
                title={`Alege culoarea ${preset}`}
                className={`w-4 h-4 rounded-sm border transition-transform cursor-pointer ${
                  newZoneColor.toLowerCase() === preset.toLowerCase()
                    ? "ring-2 ring-brand-navy ring-offset-1 scale-110 border-white"
                    : "border-black/15 hover:scale-105"
                }`}
                style={{ backgroundColor: preset }}
              />
            ))}
          </div>

          {showMicroZonesField && (
            <MolFormField
              label="Micro-zone"
              hint="Opțional, separate prin virgulă (ex: Parc Verdi, Barbu Văcărescu)"
            >
              <AtmInputText
                sizeVariant="sm"
                value={newZoneMicros}
                onChange={(e) => setNewZoneMicros(e.target.value)}
                placeholder="Micro-zone (cu virgulă)"
              />
            </MolFormField>
          )}

          <AtmButton
            type="submit"
            variant="primary"
            size="sm"
            disabled={!newZoneName.trim()}
            leftIcon={<Plus size={13} />}
            className="w-full"
          >
            Creează și pictează pe grid
          </AtmButton>
        </form>

        {/* Defined Elements List */}
        <div className="space-y-1.5">
          <div className="text-[13px] sm:text-[11px] font-semibold text-gray-700 flex items-center justify-between gap-2">
            <span>
              {activeLayerMeta.label} definite ({zones.length})
            </span>
            <span className="text-[12px] sm:text-[10px] font-normal text-gray-400">
              Click pe celulă sau listă
            </span>
          </div>

          {zones.length === 0 ? (
            <div className="text-[13px] sm:text-[11px] text-gray-500 p-4 rounded-xl border border-dashed border-gray-300 bg-gray-50/40 text-center">
              Niciun element definit încă pe stratul <strong>{activeLayerMeta.label}</strong>{" "}
              pentru <strong>{cityName}</strong>. Creează primul element mai sus și folosește
              Pensula sau Poligonul.
            </div>
          ) : (
            zones.map((z) => {
              const count = zoneCellCounts[z.id] || 0;
              const isSelected = activeZoneId === z.id;
              const isEditing = editingZoneId === z.id;

              if (isEditing) {
                return (
                  <div
                    key={z.id}
                    ref={(el) => {
                      zoneRowRefs.current[z.id] = el;
                    }}
                    className="p-3 rounded-xl border border-brand-gold bg-brand-gold/5 space-y-2.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy">
                        Editează {activeLayerMeta.singularLabel.toLowerCase()}
                      </span>
                      <AtmButton
                        type="button"
                        variant="icon"
                        size="sm"
                        onClick={cancelEditingZone}
                        title="Anulează editarea"
                      >
                        <X size={13} />
                      </AtmButton>
                    </div>

                    <form
                      onSubmit={(e) => handleSaveEdit(e, z.id)}
                      className="space-y-2"
                    >
                      <MolFormField label="Nume" required>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md border border-gray-200 cursor-pointer shrink-0 p-0.5 bg-white"
                            title="Culoare strat"
                          />
                          <AtmInputText
                            sizeVariant="sm"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder={LAYER_PLACEHOLDERS[activeAdminLayer]}
                          />
                        </div>
                      </MolFormField>

                      <div className="flex items-center gap-1 flex-wrap">
                        {COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditColor(preset)}
                            className={`w-4 h-4 rounded-sm border transition-transform cursor-pointer ${
                              editColor.toLowerCase() === preset.toLowerCase()
                                ? "ring-2 ring-brand-navy ring-offset-1 scale-110 border-white"
                                : "border-black/15 hover:scale-105"
                            }`}
                            style={{ backgroundColor: preset }}
                          />
                        ))}
                      </div>

                      {showSectorDropdown && (
                        <MolFormField label="Sector">
                          <AtmSelect
                            sizeVariant="sm"
                            value={editSector}
                            onChange={(e) => setEditSector(e.target.value)}
                            options={SECTOR_OPTIONS}
                          />
                        </MolFormField>
                      )}

                      {showMicroZonesField && (
                        <MolFormField label="Micro-zone (cu virgulă)">
                          <AtmInputText
                            sizeVariant="sm"
                            value={editMicros}
                            onChange={(e) => setEditMicros(e.target.value)}
                            placeholder="ex: Zona Nord, Piața Centrală"
                          />
                        </MolFormField>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        <AtmButton
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={!editName.trim()}
                          leftIcon={<Check size={12} />}
                          className="flex-1"
                        >
                          Salvează
                        </AtmButton>
                        <AtmButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={cancelEditingZone}
                        >
                          Anulează
                        </AtmButton>
                      </div>
                    </form>
                  </div>
                );
              }

              return (
                <div
                  key={z.id}
                  ref={(el) => {
                    zoneRowRefs.current[z.id] = el;
                  }}
                  onClick={() => onSelectZone(z.id)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                    isSelected
                      ? "border-brand-navy bg-brand-navy/5 ring-1 ring-brand-navy/25 shadow-2xs"
                      : "border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-sm shrink-0 border border-black/15"
                      style={{ backgroundColor: z.color }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-brand-navy truncate">
                          {z.name}
                        </span>
                        {z.sector && (
                          <AtmBadge
                            variant="default"
                            size="sm"
                            className="shrink-0 !py-0 !px-1.5 !text-[11px] sm:text-[9px]"
                          >
                            {z.sector}
                          </AtmBadge>
                        )}
                      </div>
                      <div className="text-[12px] sm:text-[10px] text-gray-500 truncate mt-0.5">
                        {count} celule Res 10
                        {z.microZones.length > 0 ? ` · ${z.microZones.join(", ")}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <AtmButton
                      type="button"
                      variant="icon"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectZone(z.id);
                        startEditingZone(z);
                      }}
                      title="Editează elementul"
                    >
                      <Pencil size={13} />
                    </AtmButton>
                    <AtmButton
                      type="button"
                      variant="icon"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteZone(z.id);
                      }}
                      title="Șterge elementul și celulele asociate"
                      className="hover:!text-rose-600"
                    >
                      <Trash2 size={13} />
                    </AtmButton>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }
);

OrgGeoZonesTab.displayName = "OrgGeoZonesTab";
