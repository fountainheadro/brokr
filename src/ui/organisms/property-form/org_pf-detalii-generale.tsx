import React from "react";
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
  EMPTY_STRING_ARRAY,
  isCommercialCategory,
} from "../../../utils/propertyFormHelpers";
import toast from "react-hot-toast";
import { parseCoordValue, type OsmResolvedLocation } from "../../../utils/osmMapsClient";
import type { H3PinResolutionResult } from "../../../core/geo/typ_h3-grid";
import { MolEditableTextArea } from "../../molecules/common/mol_editable-textarea";
import { OsmLocationMapPicker } from "../../../components/maps/OsmLocationMapPicker";

export interface DetaliiGeneraleSectionProps {
  data: any;
  onUpdate?: (path: string, val: any) => void;
  categoria?: string;
}

export const DetaliiGeneraleSection: React.FC<DetaliiGeneraleSectionProps> = React.memo(
  ({ data, onUpdate, categoria }) => {
    const safeData = data || { localizare: {}, detalii: {} };
    const isSpatiuComercial = isCommercialCategory(categoria);
    const localizare = safeData.localizare || {};
    const lat = parseCoordValue(localizare.lat ?? localizare.latitude);
    const lng = parseCoordValue(localizare.lng ?? localizare.longitude);

    const handlePinResolved = (resolved: OsmResolvedLocation) => {
      onUpdate?.("crmData.detaliiGenerale.localizare.lat", resolved.lat);
      onUpdate?.("crmData.detaliiGenerale.localizare.lng", resolved.lng);
      if (resolved.city) {
        onUpdate?.("crmData.detaliiGenerale.localizare.oras", resolved.city);
      }
      if (resolved.sector !== undefined) {
        onUpdate?.("crmData.detaliiGenerale.localizare.sector", resolved.sector);
      }
      if (resolved.strada !== undefined) {
        onUpdate?.("crmData.detaliiGenerale.localizare.strada", resolved.strada);
      }
      if (resolved.numar !== undefined) {
        onUpdate?.("crmData.detaliiGenerale.localizare.numar", resolved.numar);
      }
      if (resolved.bloc !== undefined) {
        onUpdate?.("crmData.detaliiGenerale.localizare.bloc", resolved.bloc);
      }
      if (resolved.scara !== undefined) {
        onUpdate?.("crmData.detaliiGenerale.localizare.scara", resolved.scara);
      }
      if (resolved.zona) {
        onUpdate?.("crmData.detaliiGenerale.localizare.zona", [resolved.zona]);
      }
    };

    const handleClearPin = () => {
      onUpdate?.("crmData.detaliiGenerale.localizare.lat", null);
      onUpdate?.("crmData.detaliiGenerale.localizare.lng", null);
    };

    const handleApplyH3Data = (h3: H3PinResolutionResult) => {
      if (h3.cityName) {
        onUpdate?.("crmData.detaliiGenerale.localizare.oras", h3.cityName);
      }
      if (h3.sector) {
        onUpdate?.("crmData.detaliiGenerale.localizare.sector", h3.sector);
      }
      const nextZones = Array.from(
        new Set([h3.zoneName, ...h3.microZones].filter((z): z is string => Boolean(z && z.trim())))
      );
      if (nextZones.length > 0) {
        onUpdate?.("crmData.detaliiGenerale.localizare.zona", nextZones);
      }

      const detectedPoints: string[] = [];
      const addCommaItems = (raw?: string) => {
        if (!raw) return;
        for (const item of raw.split(",")) {
          const clean = item.trim();
          if (clean && !detectedPoints.includes(clean)) detectedPoints.push(clean);
        }
      };
      addCommaItems(h3.cartierFields.educatie);
      addCommaItems(h3.cartierFields.comert);
      addCommaItems(h3.cartierFields.relaxare);
      addCommaItems(h3.cartierFields.sport);
      addCommaItems(h3.cartierFields.sanatate);
      addCommaItems(h3.cartierFields.divertisment);
      addCommaItems(h3.cartierFields.obiective);
      addCommaItems(h3.cartierFields.benzinarii);
      addCommaItems(h3.cartierFields.lacasuri_cult);
      [
        ...h3.transportFields.metrou,
        ...h3.transportFields.tramvaie,
        ...h3.transportFields.autobuze,
        ...h3.transportFields.troleibuze,
        ...h3.transportFields.tren,
        ...h3.transportFields.aeroport,
      ].forEach((t) => {
        const clean = t.trim();
        if (clean && !detectedPoints.includes(clean)) detectedPoints.push(clean);
      });
      if (detectedPoints.length > 0) {
        onUpdate?.("crmData.detaliiGenerale.localizare.puncteInteres", detectedPoints);
      }

      const detectedImprejurimi = new Set<string>(
        Array.isArray(localizare.imprejurimi) ? localizare.imprejurimi : []
      );
      if (h3.transportFields.metrou.length > 0) detectedImprejurimi.add("Metrou");
      if (
        h3.transportFields.autobuze.length > 0 ||
        h3.transportFields.tramvaie.length > 0 ||
        h3.transportFields.troleibuze.length > 0
      ) {
        detectedImprejurimi.add("RATB");
      }
      if (h3.cartierFields.educatie) detectedImprejurimi.add("Școli");
      if (h3.cartierFields.comert) detectedImprejurimi.add("Supermarket");
      if (h3.cartierFields.relaxare) detectedImprejurimi.add("Parc");
      if (h3.cartierFields.sanatate) detectedImprejurimi.add("Spital");
      if (detectedImprejurimi.size > 0) {
        onUpdate?.("crmData.detaliiGenerale.localizare.imprejurimi", Array.from(detectedImprejurimi));
      }

      if (h3.suggestedViews.length > 0) {
        onUpdate?.("crmData.dotari.priveliste", h3.suggestedViews);
      }

      toast.success(
        `Datele H3${h3.totalMatchedPois > 0 ? ` (${h3.totalMatchedPois} repere & transport)` : ""} au fost aplicate în anunț.`
      );
    };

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
        <div className="space-y-4">
          <SectionHeader>Localizare</SectionHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FormLabel>Oraș</FormLabel>
              <FormSelect
                value={localizare.oras}
                options={ORAS_OPTIONS}
                placeholder="Selecteaza Oras"
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.oras", val)}
              />
            </div>
            <div>
              <FormLabel>Sector</FormLabel>
              <FormInput
                value={localizare.sector}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.sector", val)}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <FormLabel>Stradă</FormLabel>
              <FormInput
                value={localizare.strada}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.strada", val)}
              />
            </div>
            <div>
              <FormLabel>Număr</FormLabel>
              <FormInput
                value={localizare.numar}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.numar", val)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <FormLabel>Bloc</FormLabel>
              <FormInput
                value={localizare.bloc}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.bloc", val)}
              />
            </div>
            <div>
              <FormLabel>Scară</FormLabel>
              <FormInput
                value={localizare.scara}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.scara", val)}
              />
            </div>
            <div>
              <FormLabel>Etaj</FormLabel>
              <FormInput
                value={localizare.etaj}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.etaj", val)}
              />
            </div>
            <div>
              <FormLabel>{isSpatiuComercial ? "Unitate/Ap" : "Apartament"}</FormLabel>
              <FormInput
                value={localizare.apartament}
                onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.apartament", val)}
              />
            </div>
          </div>

          <div>
            <FormLabel>Zonă</FormLabel>
            <EditableMultiSelect
              label="Zonă"
              options={ZONA_OPTIONS}
              initialSelected={localizare.zona || EMPTY_STRING_ARRAY}
              onChange={(val) => onUpdate?.("crmData.detaliiGenerale.localizare.zona", val)}
            />
          </div>

          <OsmLocationMapPicker
            lat={lat}
            lng={lng}
            heightClassName="h-[340px]"
            addressContext={{
              city: localizare.oras,
              sector: localizare.sector,
              strada: localizare.strada,
              numar: localizare.numar,
              bloc: localizare.bloc,
              scara: localizare.scara,
              zona: Array.isArray(localizare.zona) ? localizare.zona[0] : localizare.zona,
            }}
            onPinResolved={handlePinResolved}
            onApplyH3Data={handleApplyH3Data}
            onClearPin={handleClearPin}
          />
        </div>
        <FormDivider />
        <div className="grid grid-cols-2 gap-4">
          <div>
            <FormLabel>Puncte de Interes</FormLabel>
            <FormInput
              value={(localizare.puncteInteres || EMPTY_STRING_ARRAY).join(", ")}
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
              initialSelected={localizare.imprejurimi || EMPTY_STRING_ARRAY}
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
