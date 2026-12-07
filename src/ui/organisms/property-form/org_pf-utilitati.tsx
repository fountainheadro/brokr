import React from "react";
import {
  FormLabel,
  FormCheckbox,
  FormRadio,
  FormGrid,
  SectionHeader,
  FormDivider,
} from "../../../components/FormElements";
import {
  isChecked,
  isCommercialCategory,
  normalizeForMatch,
  toggleInList,
} from "../../../utils/propertyFormHelpers";

export interface UtilitatiSectionProps {
  data: any;
  onUpdate?: (path: string, val: any) => void;
  categoria?: string;
}

const CheckboxColumn: React.FC<{
  title: string;
  options: readonly string[];
  list: unknown[] | undefined;
  fieldPath: string;
  onUpdate?: (path: string, val: any) => void;
  className?: string;
}> = ({ title, options, list, fieldPath, onUpdate, className = "space-y-2" }) => (
  <div className={className}>
    <FormLabel>{title}</FormLabel>
    {options.map((label) => (
      <FormCheckbox
        key={label}
        label={label}
        checked={isChecked(list, label)}
        onChange={(val) => {
          const next = toggleInList(list, label, val);
          onUpdate?.(fieldPath, next);
        }}
      />
    ))}
  </div>
);

const HEATING_OPTIONS = [
  "Termoficare", "Centrala proprie", "Centrala imobil", "Convectoare",
  "Soba teracota", "Centrala pe lemne", "Incalzire pardoseala",
  "Calorifere", "Semineu", "Pompa de caldura",
] as const;

const STARE_OPTIONS = ["Finisat", "Semifinisat", "Ultrafinisat", "Buna", "Necesita renovare", "Renovat"] as const;
const IZOLATII_OPTIONS = ["Exterior", "Interior", "Bloc izolat termic"] as const;
const PERETI_OPTIONS = ["Vopsea lavabila", "Var", "Faianta", "Lambriu", "Tapet", "Marmura", "Huma", "Vinarom", "Stucco veneziano"] as const;
const PODELE_OPTIONS = ["Parchet", "Gresie", "Marmura", "Mocheta", "Dusumea", "Linoleum", "Nefinisat", "Pardoseala flotanta"] as const;
const FERESTRE_OPTIONS = ["PVC", "Lemn", "Aluminiu", "Termopan"] as const;
const MOBILAT_OPTIONS = ["Complet", "Partial", "Nemobilat", "Lux", "Modern"] as const;
const CONTORIZARE_OPTIONS = ["Apometre", "Contor caldura", "Contor gaz", "Contor curent electric", "Contorizare separata"] as const;

export const UtilitatiSection: React.FC<UtilitatiSectionProps> = React.memo(
  ({ data, onUpdate, categoria }) => {
    const safeData = data || {
      general: [],
      sistemIncalzire: [],
      climatizare: [],
      finisaje: {},
      dotari: {},
      aditionale: {},
    };
    const isSpatiuComercial = isCommercialCategory(categoria, true);
    const isBirou = normalizeForMatch(categoria || "").includes("birou");

    if (isSpatiuComercial) {
      return (
        <div className="space-y-4">
          <SectionHeader>Utilități</SectionHeader>
          <FormGrid cols={3}>
            <CheckboxColumn
              title="General"
              options={[
                "Curent electric", "Apa", "Canalizare", "Gaz", "Put", "Fosa septica",
                "Curent trifazic", "CATV", "Telefon", "Utilitati in zona", "Sistem irigatie",
              ]}
              list={safeData.general}
              fieldPath="crmData.utilitati.general"
              onUpdate={onUpdate}
            />
            <CheckboxColumn
              title="Sistem Încălzire"
              options={HEATING_OPTIONS}
              list={safeData.sistemIncalzire}
              fieldPath="crmData.utilitati.sistemIncalzire"
              onUpdate={onUpdate}
            />
            <CheckboxColumn
              title="Climatizare"
              options={[
                "Aer conditionat", "Ventiloconvectoare", "Sistem climatizare in 2 tevi",
                "Sistem de climatizare in 4 tevi", "Control individual AC",
                "Aport de aer proaspat", "Centrala de tratare a aerului",
              ]}
              list={safeData.climatizare}
              fieldPath="crmData.utilitati.climatizare"
              onUpdate={onUpdate}
            />
          </FormGrid>

          <FormDivider />

          <SectionHeader>Finisaje</SectionHeader>
          <FormGrid cols={4}>
            <div className="space-y-2">
              <FormLabel>Stare</FormLabel>
              {STARE_OPTIONS.map((l) => (
                <FormRadio
                  key={l}
                  label={l}
                  checked={normalizeForMatch(safeData.finisaje?.stare || "").includes(normalizeForMatch(l))}
                  onChange={(val) => onUpdate?.("crmData.utilitati.finisaje.stare", val ? l : "")}
                />
              ))}
            </div>
            <CheckboxColumn title="Izolații" options={IZOLATII_OPTIONS} list={safeData.finisaje?.izolatii} fieldPath="crmData.utilitati.finisaje.izolatii" onUpdate={onUpdate} />
            <CheckboxColumn title="Pereți" options={PERETI_OPTIONS} list={safeData.finisaje?.pereti} fieldPath="crmData.utilitati.finisaje.pereti" onUpdate={onUpdate} />
            <CheckboxColumn title="Podele" options={PODELE_OPTIONS} list={safeData.finisaje?.podele} fieldPath="crmData.utilitati.finisaje.podele" onUpdate={onUpdate} />
          </FormGrid>

          <FormGrid cols={4} className="mt-4">
            <CheckboxColumn title="Ferestre" options={FERESTRE_OPTIONS} list={safeData.finisaje?.ferestre} fieldPath="crmData.utilitati.finisaje.ferestre" onUpdate={onUpdate} />
            <CheckboxColumn
              className="col-span-2 space-y-2"
              title="Iluminat"
              options={[
                "Lampi", "Spoturi", "Aplice", "Exterior cladire",
                "Lumina naturala", "Iluminat interior sistem LED", "Iluminat interior fluorescent",
              ]}
              list={safeData.finisaje?.iluminat}
              fieldPath="crmData.utilitati.finisaje.iluminat"
              onUpdate={onUpdate}
            />
          </FormGrid>

          {isBirou && (
            <>
              <FormDivider />
              <SectionHeader>Dotări</SectionHeader>
              <FormGrid cols={4}>
                <div className="space-y-2">
                  <FormLabel>Mobilat</FormLabel>
                  {MOBILAT_OPTIONS.map((l) => (
                    <FormRadio
                      key={l}
                      label={l}
                      checked={normalizeForMatch(safeData.dotari?.mobilat || "").includes(normalizeForMatch(l))}
                      onChange={(val) => onUpdate?.("crmData.utilitati.dotari.mobilat", val ? l : "")}
                    />
                  ))}
                </div>
                <CheckboxColumn title="Contorizare" options={CONTORIZARE_OPTIONS} list={safeData.dotari?.contorizare} fieldPath="crmData.utilitati.dotari.contorizare" onUpdate={onUpdate} />
                <CheckboxColumn
                  title="Imobil"
                  options={[
                    "Interfon", "Videointerfon", "Supraveghere video", "Lift",
                    "Lift cu destinatie programata", "Receptie", "Curte", "Curte comuna",
                    "Fatada tip Cortina de sticla", "Fatada ventilata", "BMS",
                    "Acces securizat parcare", "Semaforizare parcare", "Statii incarcare auto electrice",
                    "Acces pentru persoane cu disabilitati", "Sprinklere", "Hidranti interior",
                    "Hidranti exterior", "Detectoare fum/temperatura", "Sistem detectie incendiu",
                  ]}
                  list={safeData.dotari?.imobil}
                  fieldPath="crmData.utilitati.dotari.imobil"
                  onUpdate={onUpdate}
                />
                <CheckboxColumn
                  title="Spații"
                  options={[
                    "Pivnita", "Crama", "Spatiu depozitare", "Anexe", "Dependinte",
                    "Parcare proprie", "Parcare acoperita", "Spatiu verde amenajat",
                  ]}
                  list={safeData.dotari?.spatii}
                  fieldPath="crmData.utilitati.dotari.spatii"
                  onUpdate={onUpdate}
                />
              </FormGrid>

              <FormDivider />
              <SectionHeader>Adiționale</SectionHeader>
              <FormGrid cols={4}>
                <CheckboxColumn
                  title="Sistem Electric"
                  options={["Control electric individual", "Generator", "Sursa UPS"]}
                  list={safeData.aditionale?.sistemElectric}
                  fieldPath="crmData.utilitati.aditionale.sistemElectric"
                  onUpdate={onUpdate}
                />
                <CheckboxColumn
                  className="col-span-2 space-y-2"
                  title="Servicii"
                  options={[
                    "Administrare", "Curatenie", "Paza", "Supraveghere video",
                    "Ingrijire spatii verzi", "Curatenie parcare",
                  ]}
                  list={safeData.aditionale?.servicii}
                  fieldPath="crmData.utilitati.aditionale.servicii"
                  onUpdate={onUpdate}
                />
              </FormGrid>
            </>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <SectionHeader>Utilități</SectionHeader>
        <FormGrid cols={3}>
          <CheckboxColumn
            title="General"
            options={["Curent electric", "Apa", "Canalizare", "Gaz", "Put", "Fosa septica", "Curent trifazic", "CATV", "Telefon"]}
            list={safeData.general}
            fieldPath="crmData.utilitati.general"
            onUpdate={onUpdate}
          />
          <CheckboxColumn title="Sistem Încălzire" options={HEATING_OPTIONS} list={safeData.sistemIncalzire} fieldPath="crmData.utilitati.sistemIncalzire" onUpdate={onUpdate} />
          <CheckboxColumn title="Climatizare" options={["Aer conditionat", "Ventiloconvectoare", "Aeroterme"]} list={safeData.climatizare} fieldPath="crmData.utilitati.climatizare" onUpdate={onUpdate} />
        </FormGrid>

        <FormDivider />
        <SectionHeader>Finisaje</SectionHeader>
        <FormGrid cols={4}>
          <CheckboxColumn title="Stare" options={STARE_OPTIONS} list={safeData.finisaje?.stare} fieldPath="crmData.utilitati.finisaje.stare" onUpdate={onUpdate} />
          <CheckboxColumn title="Izolații" options={IZOLATII_OPTIONS} list={safeData.finisaje?.izolatii} fieldPath="crmData.utilitati.finisaje.izolatii" onUpdate={onUpdate} />
          <CheckboxColumn title="Pereți" options={PERETI_OPTIONS} list={safeData.finisaje?.pereti} fieldPath="crmData.utilitati.finisaje.pereti" onUpdate={onUpdate} />
          <CheckboxColumn title="Podele" options={PODELE_OPTIONS} list={safeData.finisaje?.podele} fieldPath="crmData.utilitati.finisaje.podele" onUpdate={onUpdate} />
        </FormGrid>

        <FormGrid cols={4} className="mt-4">
          <CheckboxColumn title="Ferestre" options={FERESTRE_OPTIONS} list={safeData.finisaje?.ferestre} fieldPath="crmData.utilitati.finisaje.ferestre" onUpdate={onUpdate} />
          <CheckboxColumn title="Jaluzele" options={["Verticale", "Orizontale"]} list={safeData.finisaje?.jaluzele} fieldPath="crmData.utilitati.finisaje.jaluzele" onUpdate={onUpdate} />
          <CheckboxColumn title="Rulouri" options={["Aluminiu", "Lemn", "PVC"]} list={safeData.finisaje?.rulouri} fieldPath="crmData.utilitati.finisaje.rulouri" onUpdate={onUpdate} />
          <CheckboxColumn title="Ușă Intrare" options={["Metal", "Lemn", "PVC", "Pal"]} list={safeData.finisaje?.usaIntrare} fieldPath="crmData.utilitati.finisaje.usaIntrare" onUpdate={onUpdate} />
        </FormGrid>

        <FormGrid cols={4} className="mt-4">
          <CheckboxColumn title="Uși Interior" options={["Celulare", "Lemn", "Panel", "PVC", "Sticla", "Metal"]} list={safeData.finisaje?.usiInterior} fieldPath="crmData.utilitati.finisaje.usiInterior" onUpdate={onUpdate} />
        </FormGrid>

        <FormDivider />
        <SectionHeader>Dotări</SectionHeader>
        <FormGrid cols={4}>
          <div className="space-y-2">
            <FormLabel>Mobilat</FormLabel>
            <div className="flex flex-col gap-1">
              {MOBILAT_OPTIONS.map((l) => (
                <FormRadio
                  key={l}
                  label={l}
                  checked={normalizeForMatch(safeData.dotari?.mobilat || "").includes(normalizeForMatch(l))}
                  onChange={(val) => onUpdate?.("crmData.utilitati.dotari.mobilat", val ? l : "")}
                />
              ))}
            </div>
          </div>
          <CheckboxColumn title="Spații Adiționale" options={["Terasa", "Wc serviciu", "Boxa la subsol", "Debara", "Pivnita", "Dressing"]} list={safeData.dotari?.spatiiAditionale} fieldPath="crmData.utilitati.dotari.spatiiAditionale" onUpdate={onUpdate} />
          <CheckboxColumn title="Bucătărie" options={["Mobilata", "Partial mobilata", "Utilata", "Partial utilata", "Nemobilata", "Neutilata"]} list={safeData.dotari?.bucatarie} fieldPath="crmData.utilitati.dotari.bucatarie" onUpdate={onUpdate} />
          <CheckboxColumn title="Contorizare" options={CONTORIZARE_OPTIONS} list={safeData.dotari?.contorizare} fieldPath="crmData.utilitati.dotari.contorizare" onUpdate={onUpdate} />
        </FormGrid>

        <FormGrid cols={4} className="mt-4">
          <CheckboxColumn title="Electrocasnice" options={["Masina de spalat rufe", "Frigider", "Aragaz", "Masina de spalat vase", "TV", "Cafetiera", "Cuptor microunde", "Hota", "Plita electrica"]} list={safeData.dotari?.electrocasnice} fieldPath="crmData.utilitati.dotari.electrocasnice" onUpdate={onUpdate} />
          <CheckboxColumn title="Imobil" options={["Interfon", "Videointerfon", "Supraveghere video", "Lift", "Spatii agrement", "Sauna", "SPA", "Acoperis", "Curte", "Curte comuna", "Gradina", "Piscina interioara", "Piscina exterioara", "Uscatorie", "Receptie", "Jacuzzi", "Semineu", "Senzor de fum", "Sistem de alarma", "Telecomanda poarta acces auto"]} list={safeData.dotari?.imobil} fieldPath="crmData.utilitati.dotari.imobil" onUpdate={onUpdate} />
          <CheckboxColumn title="Amenajare Străzi" options={["Asfaltate", "Pietruite", "Neamenajate", "Betonate", "Iluminat stradal", "Mijloace de transport in comun", "De pamant"]} list={safeData.dotari?.amenajareStrazi} fieldPath="crmData.utilitati.dotari.amenajareStrazi" onUpdate={onUpdate} />
          <CheckboxColumn title="Priveliște" options={["Panoramica", "Spre lac", "Spre mare", "Spre munte", "Spre oras", "Spre padure"]} list={safeData.dotari?.priveliste} fieldPath="crmData.utilitati.dotari.priveliste" onUpdate={onUpdate} />
        </FormGrid>
      </div>
    );
  }
);

UtilitatiSection.displayName = "UtilitatiSection";
