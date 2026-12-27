import React, { useMemo, useState } from "react";
import { MapPin, Plus, RefreshCw, Search, X } from "lucide-react";
import {
  cityNameToSlug,
  formatGeoCityId,
  TOP_16_ROMANIAN_CITIES,
  type ConfiguredH3CitySummary,
} from "../../../../core/geo/typ_h3-grid";
import {
  AtmButton,
  AtmInputText,
  AtmPrimaryActionButton,
  AtmSelect,
  type AtmSelectOption,
} from "../../../atoms/common";
import { MolFormField } from "../../../molecules/common/mol_form-field";
import { MolGeoCityCard } from "../../../molecules/platform/mol_geo-city-card";

export interface OrgGeoCityCardsViewProps {
  cities: ConfiguredH3CitySummary[];
  isLoading: boolean;
  isCreating: boolean;
  onSelectCity: (cityName: string) => void;
  onCreateCity: (cityName: string) => Promise<boolean>;
}

const CUSTOM_CITY_SENTINEL = "__custom__";

export const OrgGeoCityCardsView: React.FC<OrgGeoCityCardsViewProps> = React.memo(
  ({ cities, isLoading, isCreating, onSelectCity, onCreateCity }) => {
    const [search, setSearch] = useState("");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [selectedPresetCity, setSelectedPresetCity] = useState<string>("");
    const [customCityName, setCustomCityName] = useState("");
    const [localError, setLocalError] = useState<string | null>(null);

    const existingSlugs = useMemo(
      () => new Set(cities.map((c) => c.citySlug)),
      [cities]
    );

    const presetOptions = useMemo<AtmSelectOption[]>(() => {
      const topOpts: AtmSelectOption[] = TOP_16_ROMANIAN_CITIES.map((city) => {
        const slug = cityNameToSlug(city);
        const alreadyExists = existingSlugs.has(slug);
        return {
          value: city,
          label: alreadyExists ? `${city} (deja adăugat)` : city,
          disabled: alreadyExists,
        };
      });
      return [
        { value: "", label: "Selectează un oraș din România..." },
        ...topOpts,
        { value: CUSTOM_CITY_SENTINEL, label: "+ Alt oraș (introducere manuală)" },
      ];
    }, [existingSlugs]);

    const filteredCities = useMemo(() => {
      const q = search.trim().toLowerCase();
      if (!q) return cities;
      return cities.filter(
        (c) =>
          c.cityName.toLowerCase().includes(q) ||
          c.cityId.toLowerCase().includes(q) ||
          c.citySlug.includes(q)
      );
    }, [cities, search]);

    const openAddModal = () => {
      setLocalError(null);
      const firstAvailable = TOP_16_ROMANIAN_CITIES.find(
        (c) => !existingSlugs.has(cityNameToSlug(c))
      );
      setSelectedPresetCity(firstAvailable || CUSTOM_CITY_SENTINEL);
      setCustomCityName("");
      setIsAddModalOpen(true);
    };

    const resolvedNewCityName =
      selectedPresetCity === CUSTOM_CITY_SENTINEL
        ? customCityName.trim()
        : selectedPresetCity.trim();

    const handleSubmitCreate = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!resolvedNewCityName) {
        setLocalError("Selectează sau introdu numele orașului.");
        return;
      }
      const slug = cityNameToSlug(resolvedNewCityName);
      if (!slug) {
        setLocalError("Numele orașului nu este valid.");
        return;
      }
      if (existingSlugs.has(slug)) {
        setLocalError(`Orașul „${resolvedNewCityName}” există deja. Deschide cardul său direct.`);
        return;
      }
      setLocalError(null);
      const ok = await onCreateCity(resolvedNewCityName);
      if (ok) {
        setIsAddModalOpen(false);
        setCustomCityName("");
      }
    };

    return (
      <div className="space-y-4">
        {/* Top Action Bar — identical rhythm to CRM Cereri list */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:w-72">
            <AtmInputText
              sizeVariant="sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              leftIcon={<Search size={13} />}
              placeholder="Caută oraș sau ID (ex: OR-BUC)..."
            />
          </div>

          <AtmPrimaryActionButton
            label="Adaugă oraș"
            onClick={openAddModal}
            title="Adaugă un oraș nou în Hartă Zone & H3"
          />
        </div>

        {/* Cards Grid */}
        {isLoading ? (
          <div className="h-[340px] rounded-xl border border-gray-200 bg-white flex flex-col items-center justify-center gap-2 text-[13px] sm:text-xs text-gray-500">
            <RefreshCw size={18} className="animate-spin text-brand-navy" />
            <span>Se încarcă orașele configurate...</span>
          </div>
        ) : filteredCities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-gray-100 mx-auto flex items-center justify-center text-brand-navy">
              <MapPin size={18} />
            </div>
            <div className="space-y-1">
              <div className="text-[14px] sm:text-sm font-semibold text-brand-navy">
                {search.trim()
                  ? "Niciun oraș găsit pentru filtrul introdus"
                  : "Niciun oraș configurat încă"}
              </div>
              <p className="text-[13px] sm:text-xs text-gray-500">
                {search.trim()
                  ? "Încearcă un alt termen de căutare sau adaugă un oraș nou."
                  : "Adaugă primul oraș pentru a defini straturile Administrativ, Transport și Puncte de interes."}
              </p>
            </div>
            <div className="pt-1">
              <AtmButton
                type="button"
                variant="primary"
                size="md"
                leftIcon={<Plus size={14} />}
                onClick={openAddModal}
              >
                Adaugă oraș nou
              </AtmButton>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredCities.map((city) => (
              <MolGeoCityCard
                key={city.citySlug}
                city={city}
                onSelect={onSelectCity}
              />
            ))}
          </div>
        )}

        {/* Add New City Modal */}
        {isAddModalOpen && (
          <div
            className="fixed inset-0 z-[1000] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => !isCreating && setIsAddModalOpen(false)}
          >
            <div
              className="bg-white rounded-xl border border-gray-200 shadow-2xl w-full max-w-md overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-gray-200 bg-gray-50/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin size={15} className="text-brand-gold" />
                  <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy">
                    Adaugă oraș nou
                  </h3>
                </div>
                <AtmButton
                  type="button"
                  variant="icon"
                  size="sm"
                  disabled={isCreating}
                  onClick={() => setIsAddModalOpen(false)}
                  title="Închide"
                >
                  <X size={14} />
                </AtmButton>
              </div>

              <form onSubmit={handleSubmitCreate} className="p-4 space-y-3.5">
                <MolFormField label="Selectează orașul" required>
                  <AtmSelect
                    sizeVariant="md"
                    value={selectedPresetCity}
                    onChange={(e) => {
                      setSelectedPresetCity(e.target.value);
                      setLocalError(null);
                    }}
                    options={presetOptions}
                  />
                </MolFormField>

                {selectedPresetCity === CUSTOM_CITY_SENTINEL && (
                  <MolFormField
                    label="Nume oraș"
                    required
                    hint="Introduceți denumirea oficială (ex: Suceava, Voluntari, Otopeni)"
                  >
                    <AtmInputText
                      sizeVariant="md"
                      value={customCityName}
                      onChange={(e) => {
                        setCustomCityName(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="ex: Voluntari"
                      autoFocus
                    />
                  </MolFormField>
                )}

                {resolvedNewCityName && (
                  <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-between text-[13px] sm:text-xs">
                    <span className="text-gray-500">ID generat automat:</span>
                    <span className="table-id-badge-interactive">
                      <MapPin size={11} className="text-gray-400 shrink-0" />
                      <span>{formatGeoCityId(resolvedNewCityName)}</span>
                    </span>
                  </div>
                )}

                {localError && (
                  <div className="text-[13px] sm:text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {localError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                  <AtmButton
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={isCreating}
                    onClick={() => setIsAddModalOpen(false)}
                  >
                    Anulează
                  </AtmButton>
                  <AtmButton
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isCreating}
                    disabled={!resolvedNewCityName}
                    leftIcon={<Plus size={14} />}
                  >
                    Creează orașul
                  </AtmButton>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }
);

OrgGeoCityCardsView.displayName = "OrgGeoCityCardsView";
