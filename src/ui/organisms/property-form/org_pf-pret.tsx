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
import { isChecked, toggleInList } from "../../../utils/propertyFormHelpers";
import { MolEditableTextArea } from "../../molecules/common/mol_editable-textarea";

export interface PretSectionProps {
  data: any;
  tranzactie?: string;
  onUpdate?: (path: string, val: any) => void;
}

const getHalfPrice = (pret: string): string => {
  if (!pret) return "";
  const numericPrice = parseFloat(pret.replace(/[^0-9.]/g, ""));
  if (isNaN(numericPrice)) return "";
  return Math.round(numericPrice * 0.5).toString();
};

export const PretSection: React.FC<PretSectionProps> = React.memo(
  ({ data, tranzactie, onUpdate }) => {
    const safeData = data || { detalii: {}, comisioane: {}, contract: {} };
    const isVanzare = String(tranzactie || "").toLowerCase().includes("vanzare");
    const [currentPret, setCurrentPret] = useState(safeData.detalii?.pret || "");

    useEffect(() => {
      setCurrentPret(safeData.detalii?.pret || "");
    }, [safeData.detalii?.pret]);

    const calculatedCommission = !isVanzare ? getHalfPrice(currentPret) : "";

    return (
      <div className="space-y-4">
        <SectionHeader>Detalii Preț</SectionHeader>
        <div className="grid grid-cols-4 gap-4 items-start">
          <div>
            <FormLabel>Preț</FormLabel>
            <FormInput
              value={currentPret}
              onChange={(val) => {
                setCurrentPret(val);
                onUpdate?.("crmData.pret.detalii.pret", val);
              }}
            />
          </div>
          <div>
            <FormLabel>Monedă</FormLabel>
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <FormSelect
                  value={safeData.detalii?.moneda}
                  onChange={(val) => onUpdate?.("crmData.pret.detalii.moneda", val)}
                />
              </div>
              <div className="h-[48px] flex items-center shrink-0">
                <FormCheckbox
                  label="+ TVA"
                  checked={safeData.detalii?.tvaIncluded}
                  onChange={(val) => onUpdate?.("crmData.pret.detalii.tvaIncluded", val)}
                />
              </div>
            </div>
          </div>
          <div>
            <FormLabel>Preț/m²</FormLabel>
            <FormInput
              value={safeData.detalii?.pretMp}
              onChange={(val) => onUpdate?.("crmData.pret.detalii.pretMp", val)}
            />
          </div>
          <div>
            <FormLabel>Ultim Preț (Opțional)</FormLabel>
            <FormInput
              value={safeData.detalii?.ultimPret}
              onChange={(val) => onUpdate?.("crmData.pret.detalii.ultimPret", val)}
            />
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex gap-4">
            {["Pret negociabil", "Pret la cerere", "Regim hotelier", "Afiseaza pret/m²"].map((l) => (
              <FormCheckbox
                key={l}
                label={l}
                checked={isChecked(safeData.detalii?.checkList, l.replace("²", "2"))}
                onChange={(val) => {
                  const next = toggleInList(safeData.detalii?.checkList, l.replace("²", "2"), val);
                  onUpdate?.("crmData.pret.detalii.checkList", next);
                }}
              />
            ))}
          </div>
          <div className="flex-1 flex justify-end">
            <button className="h-[48px] sm:h-10 px-6 bg-white border border-[--color-border] rounded-full text-[14px] sm:text-[12px] font-semibold text-[--color-text-main] hover:bg-gray-50 transition-colors shadow-none">
              Vezi istoric pret
            </button>
          </div>
        </div>

        <FormGrid cols={4}>
          <div><FormLabel>Avans</FormLabel><FormInput value={safeData.detalii?.avans || currentPret} onChange={(val) => onUpdate?.("crmData.pret.detalii.avans", val)} /></div>
          <div><FormLabel>Garanție</FormLabel><FormInput value={safeData.detalii?.garantie} onChange={(val) => onUpdate?.("crmData.pret.detalii.garantie", val)} /></div>
          <div><FormLabel>Plată Acceptată</FormLabel><FormSelect value={safeData.detalii?.plataAcceptata} onChange={(val) => onUpdate?.("crmData.pret.detalii.plataAcceptata", val)} /></div>
        </FormGrid>

        <FormGrid cols={4}>
          <div><FormLabel>Preț Garaj</FormLabel><FormInput value={safeData.detalii?.pretGaraj} onChange={(val) => onUpdate?.("crmData.pret.detalii.pretGaraj", val)} /></div>
          <div><FormLabel>Preț Parcare</FormLabel><FormInput value={safeData.detalii?.pretParcare} onChange={(val) => onUpdate?.("crmData.pret.detalii.pretParcare", val)} /></div>
        </FormGrid>

        <div>
          <FormLabel>Note Private Preț</FormLabel>
          <MolEditableTextArea
            initialValue={safeData.detalii?.notePrivate || ""}
            height="h-24"
            onUpdate={(val) => onUpdate?.("crmData.pret.detalii.notePrivate", val)}
          />
        </div>

        <FormDivider />
        <SectionHeader>Comisioane</SectionHeader>
        <FormGrid cols={4}>
          <div>
            <FormLabel>{isVanzare ? "Comision Cumpărător (%)" : "Comision Chiriaș (%)"}</FormLabel>
            <FormInput value={safeData.comisioane?.comisionCumparatorProcent || "50%"} onChange={(val) => onUpdate?.("crmData.pret.comisioane.comisionCumparatorProcent", val)} />
          </div>
          <div>
            <FormLabel>{isVanzare ? "Valoare Comision Cumpărător" : "Valoare Comision Chiriaș"}</FormLabel>
            <FormInput value={!isVanzare ? calculatedCommission || safeData.comisioane?.comisionCumparatorValoare : safeData.comisioane?.comisionCumparatorValoare} onChange={(val) => onUpdate?.("crmData.pret.comisioane.comisionCumparatorValoare", val)} />
          </div>
          <div>
            <FormLabel>{isVanzare ? "Comision Proprietar (%)" : "Comision Locator (%)"}</FormLabel>
            <FormInput value={safeData.comisioane?.comisionProprietarProcent || "50%"} onChange={(val) => onUpdate?.("crmData.pret.comisioane.comisionProprietarProcent", val)} />
          </div>
          <div>
            <FormLabel>{isVanzare ? "Valoare Comision Proprietar" : "Valoare Comision Locator"}</FormLabel>
            <FormInput value={!isVanzare ? calculatedCommission || safeData.comisioane?.comisionProprietarValoare : safeData.comisioane?.comisionProprietarValoare} onChange={(val) => onUpdate?.("crmData.pret.comisioane.comisionProprietarValoare", val)} />
          </div>
        </FormGrid>
        <div className="mb-4">
          <FormCheckbox
            label="Colaborare"
            checked={safeData.comisioane?.colaborare}
            onChange={(val) => onUpdate?.("crmData.pret.comisioane.colaborare", val)}
          />
        </div>
        <FormDivider />
        <SectionHeader>Contract</SectionHeader>
        <FormGrid cols={3}>
          <div><FormLabel>Tip Contract</FormLabel><FormSelect value={safeData.contract?.tip} options={["Intermediere", "Exclusivitate", "Reprezentare Exclusiva"]} onChange={(val) => onUpdate?.("crmData.pret.contract.tip", val)} /></div>
          <div><FormLabel>Contract Semnat</FormLabel><FormSelect value={safeData.contract?.semnat} options={["Da", "Nu", "In curs"]} onChange={(val) => onUpdate?.("crmData.pret.contract.semnat", val)} /></div>
          <div><FormLabel>Nr. Contract</FormLabel><FormInput value={safeData.contract?.nr} onChange={(val) => onUpdate?.("crmData.pret.contract.nr", val)} /></div>
        </FormGrid>
        <FormGrid cols={2}>
          <div><FormLabel>Data Semnare</FormLabel><FormInput value={safeData.contract?.dataSemnare} type="date" onChange={(val) => onUpdate?.("crmData.pret.contract.dataSemnare", val)} /></div>
          <div><FormLabel>Data Expirare</FormLabel><FormInput value={safeData.contract?.dataExpirare} type="date" onChange={(val) => onUpdate?.("crmData.pret.contract.dataExpirare", val)} /></div>
        </FormGrid>
      </div>
    );
  }
);

PretSection.displayName = "PretSection";
