import React, { useEffect, useState } from "react";
import {
  FormLabel,
  FormInput,
  FormSelect,
  FormCheckbox,
  FormGrid,
  SectionHeader,
  FormDivider,
} from "../../../components/FormElements";
import {
  COMPARTIMENTARE_OPTIONS,
  CONFORT_OPTIONS,
  DESTINATIE_OPTIONS,
  ETAJ_OPTIONS,
  ORIENTARE_OPTIONS,
  STADIU_CONSTRUCTIE_OPTIONS,
  TIP_IMOBIL_OPTIONS,
  STRUCTURA_OPTIONS,
  RISC_SEISMIC_OPTIONS,
  CLASA_ENERGETICA_OPTIONS,
  TIP_APARTAMENT_OPTIONS,
  TIP_SPATIU_COMERCIAL_OPTIONS,
} from "../../../constants";
import {
  isChecked,
  isCommercialCategory,
  toggleInList,
} from "../../../utils/propertyFormHelpers";

export interface CaracteristiciSectionProps {
  data: any;
  onUpdate?: (path: string, val: any) => void;
  categoria?: string;
}

export const CaracteristiciSection: React.FC<CaracteristiciSectionProps> = React.memo(
  ({ data, onUpdate, categoria }) => {
    const safeData = data || { detalii: {}, alteDetalii: {}, suprafete: {}, energetica: {} };
    const isSpatiuComercial = isCommercialCategory(categoria);

    const [utila, setUtila] = useState(safeData.suprafete?.utila || "");
    const [balcoane, setBalcoane] = useState(safeData.suprafete?.balcoane || "");
    const [terase, setTerase] = useState(safeData.suprafete?.terase || "");
    const [construita, setConstruita] = useState(safeData.suprafete?.construita || "");
    const [utilaTotala, setUtilaTotala] = useState(safeData.suprafete?.utilaTotala || "");

    useEffect(() => {
      const u = safeData.suprafete?.utila || "";
      const b = safeData.suprafete?.balcoane || "";
      const t = safeData.suprafete?.terase || "";

      setUtila(u);
      setBalcoane(b);
      setTerase(t);

      const uVal = parseFloat(u) || 0;
      const bVal = parseFloat(b) || 0;
      const tVal = parseFloat(t) || 0;

      const normCat = (categoria || "").toLowerCase();
      const isApartmentOrVilla =
        normCat.includes("apartament") ||
        normCat.includes("casa") ||
        normCat.includes("vila") ||
        normCat.includes("vile");
      const multiplier = isApartmentOrVilla ? 1.2 : 1.1;

      const calculatedConstruita = uVal > 0 ? (uVal * multiplier).toFixed(2) : "";
      const calculatedUtilaTotala =
        uVal > 0 || bVal > 0 || tVal > 0 ? (uVal + bVal + tVal).toFixed(2) : "";

      setConstruita(calculatedConstruita);
      setUtilaTotala(calculatedUtilaTotala);

      if (calculatedConstruita && safeData.suprafete?.construita !== calculatedConstruita) {
        onUpdate?.("crmData.caracteristici.suprafete.construita", calculatedConstruita);
      }
      if (calculatedUtilaTotala && safeData.suprafete?.utilaTotala !== calculatedUtilaTotala) {
        onUpdate?.("crmData.caracteristici.suprafete.utilaTotala", calculatedUtilaTotala);
      }
    }, [safeData.suprafete, categoria]);

    const recalculateAndSave = (nextUtila: string, nextBalcoane: string, nextTerase: string) => {
      const uVal = parseFloat(nextUtila) || 0;
      const bVal = parseFloat(nextBalcoane) || 0;
      const tVal = parseFloat(nextTerase) || 0;

      const normCat = (categoria || "").toLowerCase();
      const isApartmentOrVilla =
        normCat.includes("apartament") ||
        normCat.includes("casa") ||
        normCat.includes("vila") ||
        normCat.includes("vile");
      const multiplier = isApartmentOrVilla ? 1.2 : 1.1;

      const calculatedConstruita = uVal > 0 ? (uVal * multiplier).toFixed(2) : "";
      const calculatedUtilaTotala =
        uVal > 0 || bVal > 0 || tVal > 0 ? (uVal + bVal + tVal).toFixed(2) : "";

      setConstruita(calculatedConstruita);
      setUtilaTotala(calculatedUtilaTotala);

      onUpdate?.("crmData.caracteristici.suprafete.construita", calculatedConstruita);
      onUpdate?.("crmData.caracteristici.suprafete.utilaTotala", calculatedUtilaTotala);
    };

    const handleUtilaChange = (val: string) => {
      setUtila(val);
      onUpdate?.("crmData.caracteristici.suprafete.utila", val);
      recalculateAndSave(val, balcoane, terase);
    };

    const handleBalcoaneChange = (val: string) => {
      setBalcoane(val);
      onUpdate?.("crmData.caracteristici.suprafete.balcoane", val);
      recalculateAndSave(utila, val, terase);
    };

    const handleTeraseChange = (val: string) => {
      setTerase(val);
      onUpdate?.("crmData.caracteristici.suprafete.terase", val);
      recalculateAndSave(utila, balcoane, val);
    };

    const toggleChecklist = (label: string, checked: boolean) => {
      const next = toggleInList(safeData.detalii?.checkList, label, checked);
      onUpdate?.("crmData.caracteristici.detalii.checkList", next);
    };

    if (isSpatiuComercial) {
      return (
        <div className="space-y-4">
          <div className="space-y-4">
            <SectionHeader>Detalii</SectionHeader>
            <FormGrid cols={5}>
              <div><FormLabel>Încăperi</FormLabel><FormInput value={safeData.detalii?.camere} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.camere", val)} /></div>
              <div><FormLabel>Compartimentare</FormLabel><FormSelect value={safeData.detalii?.compartimentare} options={COMPARTIMENTARE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.compartimentare", val)} /></div>
              <div><FormLabel>Etaj</FormLabel><FormSelect value={safeData.detalii?.etaj} options={ETAJ_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.etaj", val)} /></div>
              <div><FormLabel>Băi</FormLabel><FormInput value={safeData.detalii?.bai} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.bai", val)} /></div>
              <div><FormLabel>Terase</FormLabel><FormInput value={safeData.detalii?.terase} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.terase", val)} /></div>
            </FormGrid>
            <FormGrid cols={6}>
              <div><FormLabel>Parcări</FormLabel><FormInput value={safeData.detalii?.parcari} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.parcari", val)} /></div>
              <div><FormLabel>Garaje</FormLabel><FormInput value={safeData.detalii?.garaje} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.garaje", val)} /></div>
              <div className="col-span-2 pt-8">
                <FormCheckbox
                  label="Cheia in agentie"
                  checked={isChecked(safeData.detalii?.checkList, "Cheia in agentie")}
                  onChange={(val) => toggleChecklist("Cheia in agentie", val)}
                />
              </div>
            </FormGrid>
          </div>

          <FormDivider />

          <div className="space-y-4">
            <SectionHeader>Suprafețe</SectionHeader>
            <FormGrid cols={6}>
              <div><FormLabel>Utilă</FormLabel><FormInput value={utila} unit="m2" onChange={handleUtilaChange} /></div>
              <div><FormLabel>Construită</FormLabel><FormInput value={construita} unit="m2" onChange={(val) => { setConstruita(val); onUpdate?.("crmData.caracteristici.suprafete.construita", val); }} /></div>
              <div><FormLabel>Utilă Totală</FormLabel><FormInput value={utilaTotala} unit="m2" onChange={(val) => { setUtilaTotala(val); onUpdate?.("crmData.caracteristici.suprafete.utilaTotala", val); }} /></div>
              <div><FormLabel>Curte</FormLabel><FormInput value={safeData.suprafete?.gradina} unit="m2" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.gradina", val)} /></div>
              <div><FormLabel>Vitrină</FormLabel><FormInput value={safeData.suprafete?.vitrina} unit="m" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.vitrina", val)} /></div>
              <div><FormLabel>Front Stradal</FormLabel><FormInput value={safeData.suprafete?.frontStradal} unit="m" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.frontStradal", val)} /></div>
            </FormGrid>
          </div>

          <FormDivider />

          <div className="space-y-4">
            <SectionHeader>Clădire</SectionHeader>
            <FormGrid cols={6}>
              <div><FormLabel>Stadiu Construcție</FormLabel><FormSelect value={safeData.alteDetalii?.stadiuConstructie || "Finalizata"} options={STADIU_CONSTRUCTIE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.stadiuConstructie", val)} /></div>
              <div><FormLabel>Tip</FormLabel><FormSelect value={safeData.alteDetalii?.tipImobil} options={TIP_SPATIU_COMERCIAL_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.tipImobil", val)} /></div>
              <div><FormLabel>Structură</FormLabel><FormSelect value={safeData.alteDetalii?.structura} options={STRUCTURA_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.structura", val)} /></div>
              <div><FormLabel>Risc Seismic</FormLabel><FormSelect value={safeData.alteDetalii?.riscSeismic || "-"} options={RISC_SEISMIC_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.riscSeismic", val)} /></div>
              <div><FormLabel>An Construcție</FormLabel><FormInput value={safeData.alteDetalii?.anConstructie} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.anConstructie", val)} /></div>
              <div><FormLabel>Anul Renovării</FormLabel><FormInput value={safeData.alteDetalii?.anRenovare} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.anRenovare", val)} /></div>
            </FormGrid>

            <div className="mt-4">
              <FormLabel>Înălțime</FormLabel>
              <div className="flex flex-wrap items-center gap-4 mt-4">
                {(["S +", "D +", "P +"] as const).map((label) => (
                  <div key={label} className="flex items-center gap-2">
                    <FormCheckbox
                      label={label}
                      checked={isChecked(safeData.detalii?.checkList, label)}
                      onChange={(val) => toggleChecklist(label, val)}
                    />
                  </div>
                ))}
                <div className="flex items-center gap-3">
                  <div className="w-16">
                    <FormInput
                      value={safeData.alteDetalii?.niveluriConstructie?.split("+")?.[1]?.trim() || ""}
                      onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.niveluriConstructie", val)}
                    />
                  </div>
                  <span className="text-[15px] sm:text-[13px] text-[#6a7282] font-normal">Etaje +</span>
                </div>
                <div className="flex items-center gap-2">
                  <FormCheckbox
                    label="M"
                    checked={isChecked(safeData.detalii?.checkList, "M")}
                    onChange={(val) => toggleChecklist("M", val)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <SectionHeader>Detalii</SectionHeader>
        <FormGrid cols={4}>
          <div><FormLabel>Tip Apartament</FormLabel><FormSelect value={safeData.detalii?.tipApartament} options={TIP_APARTAMENT_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.tipApartament", val)} /></div>
          <div><FormLabel>Compartimentare</FormLabel><FormSelect value={safeData.detalii?.compartimentare} options={COMPARTIMENTARE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.compartimentare", val)} /></div>
          <div><FormLabel>Confort</FormLabel><FormSelect value={safeData.detalii?.confort} options={CONFORT_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.confort", val)} /></div>
          <div><FormLabel>Destinație</FormLabel><FormSelect value={safeData.detalii?.destinatie} options={DESTINATIE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.destinatie", val)} /></div>
        </FormGrid>
        <FormGrid cols={6}>
          <div><FormLabel>Camere</FormLabel><FormInput value={safeData.detalii?.camere} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.camere", val)} /></div>
          <div><FormLabel>Dormitoare</FormLabel><FormInput value={safeData.detalii?.dormitoare} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.dormitoare", val)} /></div>
          <div><FormLabel>Bucătării</FormLabel><FormInput value={safeData.detalii?.bucatarii} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.bucatarii", val)} /></div>
          <div><FormLabel>Băi</FormLabel><FormInput value={safeData.detalii?.bai} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.bai", val)} /></div>
          <div><FormLabel>Balcoane</FormLabel><FormInput value={safeData.detalii?.balcoane} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.balcoane", val)} /></div>
          <div><FormLabel>Terase</FormLabel><FormInput value={safeData.detalii?.terase} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.terase", val)} /></div>
        </FormGrid>
        <FormGrid cols={6}>
          <div><FormLabel>Etaj</FormLabel><FormSelect value={safeData.detalii?.etaj} options={ETAJ_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.etaj", val)} /></div>
          <div><FormLabel>Orientare</FormLabel><FormSelect value={safeData.detalii?.orientare} options={ORIENTARE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.orientare", val)} /></div>
          <div><FormLabel>An Construcție</FormLabel><FormInput value={safeData.alteDetalii?.anConstructie} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.anConstructie", val)} /></div>
          <div><FormLabel>Anul Renovării</FormLabel><FormInput value={safeData.alteDetalii?.anRenovare} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.anRenovare", val)} /></div>
          <div><FormLabel>Parcări</FormLabel><FormInput value={safeData.detalii?.parcari} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.parcari", val)} /></div>
          <div><FormLabel>Garaje</FormLabel><FormInput value={safeData.detalii?.garaje} onChange={(val) => onUpdate?.("crmData.caracteristici.detalii.garaje", val)} /></div>
        </FormGrid>
        <div className="flex flex-wrap gap-4 py-2">
          {["Geam la baie", "Bucatarie deschisa", "Pet friendly", "Cheia in agentie"].map((label) => (
            <FormCheckbox
              key={label}
              label={label}
              checked={isChecked(safeData.detalii?.checkList, label)}
              onChange={(val) => toggleChecklist(label, val)}
            />
          ))}
        </div>
        <FormDivider />
        <SectionHeader>Suprafețe</SectionHeader>
        <FormGrid cols={6}>
          <div><FormLabel>Utilă</FormLabel><FormInput value={utila} unit="m2" onChange={handleUtilaChange} /></div>
          <div><FormLabel>Construită</FormLabel><FormInput value={construita} unit="m2" onChange={(val) => { setConstruita(val); onUpdate?.("crmData.caracteristici.suprafete.construita", val); }} /></div>
          <div><FormLabel>Utilă Totală</FormLabel><FormInput value={utilaTotala} unit="m2" onChange={(val) => { setUtilaTotala(val); onUpdate?.("crmData.caracteristici.suprafete.utilaTotala", val); }} /></div>
          <div><FormLabel>Balcoane</FormLabel><FormInput value={balcoane} unit="m2" onChange={handleBalcoaneChange} /></div>
          <div><FormLabel>Terase</FormLabel><FormInput value={terase} unit="m2" onChange={handleTeraseChange} /></div>
          <div><FormLabel>Suprafață Grădină</FormLabel><FormInput value={safeData.suprafete?.gradina} unit="m2" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.gradina", val)} /></div>
        </FormGrid>
        <FormGrid cols={3}>
          <div><FormLabel>Teren Liber</FormLabel><FormInput value={safeData.suprafete?.terenLiber} unit="m" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.terenLiber", val)} /></div>
          <div><FormLabel>Front Stradal</FormLabel><FormInput value={safeData.suprafete?.frontStradal} unit="m" onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.frontStradal", val)} /></div>
          <div><FormLabel>Nr. Terase</FormLabel><FormInput value={safeData.suprafete?.numarTerase} onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.numarTerase", val)} /></div>
        </FormGrid>
        <FormGrid cols={3}>
          <div><FormLabel>Nr. Balcoane</FormLabel><FormInput value={safeData.suprafete?.numarBalcoane} onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.numarBalcoane", val)} /></div>
          <div><FormLabel>Numar Fronturi</FormLabel><FormInput value={safeData.suprafete?.numarFronturi} onChange={(val) => onUpdate?.("crmData.caracteristici.suprafete.numarFronturi", val)} /></div>
        </FormGrid>
        <FormDivider />
        <SectionHeader>Clădire</SectionHeader>
        <div className="space-y-4 mb-4">
          <FormGrid cols={4}>
            <div><FormLabel>Stadiu Construcție</FormLabel><FormSelect value={safeData.alteDetalii?.stadiuConstructie || "Finalizata"} options={STADIU_CONSTRUCTIE_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.stadiuConstructie", val)} /></div>
            <div><FormLabel>Tip</FormLabel><FormSelect value={safeData.alteDetalii?.tipImobil || "Bloc Mixt"} options={TIP_IMOBIL_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.tipImobil", val)} /></div>
            <div><FormLabel>Structură</FormLabel><FormSelect value={safeData.alteDetalii?.structura} options={STRUCTURA_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.structura", val)} /></div>
            <div><FormLabel>Risc Seismic</FormLabel><FormSelect value={safeData.alteDetalii?.riscSeismic || ""} options={RISC_SEISMIC_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.riscSeismic", val)} /></div>
          </FormGrid>

          <div className="mt-4">
            <FormLabel>Înălțime</FormLabel>
            <div className="flex flex-wrap items-center gap-4 mt-4">
              {(["S +", "D +", "P +"] as const).map((label) => (
                <div key={label} className="flex items-center gap-2">
                  <FormCheckbox
                    label={label}
                    checked={isChecked(safeData.detalii?.checkList, label)}
                    onChange={(val) => toggleChecklist(label, val)}
                  />
                </div>
              ))}
              <div className="flex items-center gap-3">
                <div className="w-16">
                  <FormInput
                    value={
                      safeData.alteDetalii?.niveluriConstructie?.split("+")?.[1]?.trim() ||
                      safeData.alteDetalii?.niveluriConstructie ||
                      ""
                    }
                    onChange={(val) => onUpdate?.("crmData.caracteristici.alteDetalii.niveluriConstructie", val)}
                  />
                </div>
                <span className="text-[15px] sm:text-[13px] text-[#6a7282] font-normal">Etaje +</span>
              </div>
            </div>
          </div>
        </div>
        <FormDivider />
        <SectionHeader>Performanță Energetică</SectionHeader>
        <FormGrid cols={4}>
          <div><FormLabel>Clasǎ Energetică</FormLabel><FormSelect value={safeData.energetica?.clasa || ""} options={CLASA_ENERGETICA_OPTIONS} onChange={(val) => onUpdate?.("crmData.caracteristici.energetica.clasa", val)} /></div>
        </FormGrid>
        <FormGrid cols={3} className="mt-4">
          <div><FormLabel>Consum Anual Specific</FormLabel><FormInput value={safeData.energetica?.consumAnual} unit="kWh/m2an" onChange={(val) => onUpdate?.("crmData.caracteristici.energetica.consumAnual", val)} /></div>
          <div><FormLabel>Indice de Emisii Echivalent CO2</FormLabel><FormInput value={safeData.energetica?.emisiiCO2} unit="kgco2/m2an" onChange={(val) => onUpdate?.("crmData.caracteristici.energetica.emisiiCO2", val)} /></div>
          <div><FormLabel>Consum Specific din Surse Regenerabile</FormLabel><FormInput value={safeData.energetica?.consumRegenerabile} unit="kWh/m2an" onChange={(val) => onUpdate?.("crmData.caracteristici.energetica.consumRegenerabile", val)} /></div>
        </FormGrid>
      </div>
    );
  }
);

CaracteristiciSection.displayName = "CaracteristiciSection";
