import React, { useEffect, useState } from "react";
import { APIProvider, Map } from "@vis.gl/react-google-maps";
import {
  FormLabel,
  FormInput,
  FormSelect,
  FormGrid,
  SectionHeader,
  FormDivider,
  EditableMultiSelect,
} from "../../../components/FormElements";
import {
  STADIU_OPTIONS,
  TRANZACTIE_OPTIONS,
  CATEGORIA_OPTIONS,
  ORAS_OPTIONS,
  IMPREJURIMI_OPTIONS,
  ZONA_OPTIONS,
} from "../../../constants";
import {
  DEFAULT_MAP_CENTER,
  EMPTY_STRING_ARRAY,
  getCachedRuntimeMapsApiKey,
  isCommercialCategory,
  resolveRuntimeGoogleMapsApiKey,
} from "../../../utils/propertyFormHelpers";
import { MolEditableTextArea } from "../../molecules/common/mol_editable-textarea";
import { OrgPfMapController } from "./org_pf-map-controller";

export interface DetaliiGeneraleSectionProps {
  data: any;
  onUpdate?: (path: string, val: any) => void;
  categoria?: string;
}

export const DetaliiGeneraleSection: React.FC<DetaliiGeneraleSectionProps> = React.memo(
  ({ data, onUpdate, categoria }) => {
    const safeData = data || { localizare: {}, detalii: {} };
    const isSpatiuComercial = isCommercialCategory(categoria);

    const [, setMarkerPosition] = useState(DEFAULT_MAP_CENTER);
    const [mapsApiKey, setMapsApiKey] = useState<string>(getCachedRuntimeMapsApiKey);
    const [mapsConfigLoaded, setMapsConfigLoaded] = useState<boolean>(() =>
      Boolean(getCachedRuntimeMapsApiKey())
    );

    useEffect(() => {
      if (mapsApiKey) return;
      let active = true;
      void resolveRuntimeGoogleMapsApiKey().then((resolvedKey) => {
        if (!active) return;
        if (resolvedKey) {
          setMapsApiKey(resolvedKey);
        }
        setMapsConfigLoaded(true);
      });
      return () => {
        active = false;
      };
    }, [mapsApiKey]);

    const hasValidKey = Boolean(mapsApiKey) && mapsApiKey !== "YOUR_API_KEY";

    return (
      <div className="space-y-4">
        <SectionHeader>Detalii Generale</SectionHeader>
        <div className="grid grid-cols-1 gap-4">
          <div className="space-y-4">
            <FormGrid cols={3}>
              <div>
                <FormLabel>Stadiu</FormLabel>
                <FormSelect
                  value={safeData.stadiu || STADIU_OPTIONS[0]}
                  options={STADIU_OPTIONS}
                  placeholder="Activ - Hot"
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.stadiu", val)}
                />
              </div>
              <div>
                <FormLabel>Tranzacție</FormLabel>
                <FormSelect
                  value={safeData.tranzactie}
                  options={TRANZACTIE_OPTIONS}
                  placeholder=""
                  showEmpty={false}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.tranzactie", val)}
                />
              </div>
              <div>
                <FormLabel>Categoria</FormLabel>
                <FormSelect
                  value={safeData.categoria}
                  options={CATEGORIA_OPTIONS}
                  placeholder=""
                  showEmpty={false}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.categoria", val)}
                />
              </div>
            </FormGrid>
            <FormGrid cols={3}>
              <div>
                <FormLabel>
                  {String(safeData.tranzactie || "").toLowerCase().includes("vanz") ||
                  String(safeData.tranzactie || "").toLowerCase().includes("vânz")
                    ? "Proprietar"
                    : "Locator"}
                </FormLabel>
                <FormInput
                  value={safeData.proprietar}
                  placeholder=""
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.proprietar", val)}
                />
              </div>
              <div>
                <FormLabel>Contacte Adiționale</FormLabel>
                <FormInput
                  value={safeData.contacteAditionale}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.contacteAditionale", val)}
                />
              </div>
              <div>
                <FormLabel>Ansamblu Rezidențial</FormLabel>
                <FormInput
                  value={safeData.ansambluRezidential || ""}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.ansambluRezidential", val)}
                />
              </div>
            </FormGrid>
          </div>
        </div>

        <FormDivider />
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1 space-y-4">
            <SectionHeader>Localizare</SectionHeader>
            <div>
              <FormLabel>Oraș</FormLabel>
              <FormSelect
                value={safeData.localizare?.oras}
                options={ORAS_OPTIONS}
                placeholder="Selecteaza Oras"
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.oras", val)}
              />
            </div>
            <div>
              <FormLabel>Zonă</FormLabel>
              <EditableMultiSelect
                label="Zonă"
                options={ZONA_OPTIONS}
                initialSelected={safeData.localizare?.zona || EMPTY_STRING_ARRAY}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.zona", val)}
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <FormLabel>Stradă</FormLabel>
                <FormInput
                  value={safeData.localizare?.strada}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.strada", val)}
                />
              </div>
              <div>
                <FormLabel>Număr</FormLabel>
                <FormInput
                  value={safeData.localizare?.numar}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.numar", val)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <FormLabel>Bloc</FormLabel>
                <FormInput
                  value={safeData.localizare?.bloc}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.bloc", val)}
                />
              </div>
              <div>
                <FormLabel>Scară</FormLabel>
                <FormInput
                  value={safeData.localizare?.scara}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.scara", val)}
                />
              </div>
              <div>
                <FormLabel>{isSpatiuComercial ? "Unitate/Ap" : "Apartament"}</FormLabel>
                <FormInput
                  value={safeData.localizare?.apartament}
                  onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.apartament", val)}
                />
              </div>
            </div>
          </div>

          <div className="lg:w-1/2 aspect-square lg:aspect-auto h-[400px] lg:h-auto min-h-[300px]">
            {!mapsConfigLoaded ? (
              <div className="w-full h-full bg-white rounded-[16px] border border-gray-100 p-5 flex items-center justify-center text-[12px] text-[--color-text-secondary] shadow-soft">
                Se încarcă harta...
              </div>
            ) : !hasValidKey ? (
              <div className="w-full h-full bg-white rounded-[16px] border border-gray-100 p-5 flex flex-col items-center justify-center text-center shadow-soft">
                <h4 className="font-title text-[15px] font-semibold text-[--color-text-main] mb-3">
                  Google Maps API Key Required
                </h4>
                <p className="text-[12px] text-[--color-text-secondary] mb-6">
                  Please add <code>GOOGLE_MAPS_PLATFORM_KEY</code> to your secrets to enable the map.
                </p>
                <a
                  href="https://console.cloud.google.com/google/maps-apis/start?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[13px] text-[--color-accent] font-semibold hover:underline"
                >
                  Get an API Key
                </a>
              </div>
            ) : (
              <div className="relative w-full h-full overflow-hidden rounded-[16px] border border-gray-100 shadow-soft">
                <APIProvider apiKey={mapsApiKey} version="weekly" language="ro" region="RO">
                  <Map
                    {...({
                      defaultCenter: DEFAULT_MAP_CENTER,
                      defaultZoom: 13,
                      disableDefaultUI: true,
                      zoomControl: true,
                      gestureHandling: "greedy",
                      internalUsageAttributionIds: ["gmp_mcp_codeassist_v1_aistudio"],
                      style: { width: "100%", height: "100%" },
                    } as any)}
                  >
                    <OrgPfMapController
                      strada={safeData.localizare?.strada}
                      numar={safeData.localizare?.numar}
                      oras={safeData.localizare?.oras}
                      onLocationFound={setMarkerPosition}
                      onUpdate={onUpdate}
                    />
                  </Map>
                </APIProvider>

                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="flex flex-col items-center justify-center -translate-y-5">
                    <div className="w-9 h-9 rounded-full bg-red-500 border-2 border-white shadow-lg flex items-center justify-center">
                      <div className="w-2 h-2 rounded-full bg-white shadow-inner" />
                    </div>
                    <div className="w-2 h-3 bg-red-500 shadow-sm" />
                    <div className="w-4 h-1 bg-black/30 rounded-full blur-[1px] translate-y-1 scale-x-125" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        <FormDivider />
        <div className="grid grid-cols-2 gap-4">
          <div>
            <FormLabel>Puncte de Interes</FormLabel>
            <FormInput
              value={(safeData.localizare?.puncteInteres || EMPTY_STRING_ARRAY).join(", ")}
              onChange={(val) =>
                onUpdate?.(
                  "crmData.detaliiGenerale.localizare.puncteInteres",
                  val
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
            />
          </div>
          <div>
            <FormLabel>Împrejurimi</FormLabel>
            <EditableMultiSelect
              label="Împrejurimi"
              options={IMPREJURIMI_OPTIONS}
              initialSelected={safeData.localizare?.imprejurimi || EMPTY_STRING_ARRAY}
              onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.imprejurimi", val)}
            />
          </div>
        </div>
        <FormDivider />
        <SectionHeader>Memo Privat</SectionHeader>
        <MolEditableTextArea
          initialValue={safeData.memoPrivat || ""}
          onUpdate={(val) => onUpdate?.("crmData.detaliiGenerale.memoPrivat", val)}
        />
      </div>
    );
  }
);

DetaliiGeneraleSection.displayName = "DetaliiGeneraleSection";
