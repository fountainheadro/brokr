import React, { useState } from "react";
import { Loader2, Sparkles, Zap } from "lucide-react";
import { toast } from "react-hot-toast";
import { generateAIText } from "../../../services/geminiService";
import {
  FormLabel,
  FormInput,
  FormGrid,
  FormInputWithCounter,
  SectionHeader,
  FormDivider,
} from "../../../components/FormElements";
import { MolEditableTextArea } from "../../molecules/common/mol_editable-textarea";
import {
  getTodayLocalIsoDate,
  parseAvailabilityIsoDate,
} from "../../../utils/availabilityDateUtils";

export interface DescriereSectionProps {
  data: any;
  onUpdate?: (path: string, val: any) => void;
  fullCRMData?: any;
  propertyId?: string;
}

const toStringArray = (val: unknown): string[] => {
  if (Array.isArray(val)) return val as string[];
  if (typeof val === "string" && val) return [val];
  return [];
};

export const DescriereSection: React.FC<DescriereSectionProps> = React.memo(
  ({ data, onUpdate, fullCRMData, propertyId }) => {
    const safeData = data || {};
    const [isAiGenerating, setIsAiGenerating] = useState(false);

    const handleGenerateWithAI = async () => {
      setIsAiGenerating(true);
      try {
        const category = fullCRMData?.detaliiGenerale?.categoria || "Apartament";
        const transactionType = fullCRMData?.detaliiGenerale?.tranzactie || "Vânzare";
        const zoneVal = fullCRMData?.detaliiGenerale?.localizare?.zona;
        const zone = Array.isArray(zoneVal) ? zoneVal[0] : zoneVal || "București";
        const price = fullCRMData?.pret?.detalii?.pret || "";

        const res = await generateAIText({
          category,
          transactionType,
          zone,
          price,
          specs: fullCRMData?.caracteristici || {},
          originalTitle: safeData.titlu || "",
          originalDescription: safeData.continut || "",
          propertyId: propertyId || "",
        });

        if (res.title) onUpdate?.("crmData.descriere.titlu", res.title);
        if (res.description) onUpdate?.("crmData.descriere.continut", res.description);
        toast.success("Titlul și descrierea au fost generate cu succes prin AI!");
      } catch (err: any) {
        console.error(err);
        toast.error(err.message || "Eroare la generarea textului cu AI");
      } finally {
        setIsAiGenerating(false);
      }
    };

    const generateTemplateTitle = () => {
      if (!fullCRMData) return;

      const tip = fullCRMData.detaliiGenerale?.categoria || "Proprietate";
      const camereVal = fullCRMData.caracteristici?.detalii?.camere;
      const suprafataVal = fullCRMData.caracteristici?.suprafete?.utila;
      const info = camereVal ? `${camereVal} camere` : suprafataVal ? `${suprafataVal} mp` : "";

      const zonaVal = fullCRMData.detaliiGenerale?.localizare?.zona;
      const zona = Array.isArray(zonaVal) ? zonaVal[0] : zonaVal || "";
      const punctInteresArray = fullCRMData.detaliiGenerale?.localizare?.puncteInteres;
      const punctInteres = Array.isArray(punctInteresArray)
        ? punctInteresArray[0]
        : punctInteresArray || "";

      const strongPointArray = fullCRMData.caracteristici?.detalii?.checkList;
      const strongPoint = Array.isArray(strongPointArray)
        ? strongPointArray[0]
        : strongPointArray || "";

      const dotariArray = fullCRMData.utilitati?.dotari?.imobil;
      const dotari = Array.isArray(dotariArray) ? dotariArray[0] : dotariArray || "";

      const parcareVal = fullCRMData.caracteristici?.detalii?.parcari;
      const parcare = parcareVal && parcareVal !== "0" ? "Parcare" : "";

      const parts = [
        `${tip}${info ? " " + info : ""}`,
        zona,
        punctInteres,
        strongPoint,
        dotari,
        parcare,
      ].filter(Boolean);

      let title = parts.join(" | ");
      if (title.length > 70) {
        title = parts.slice(0, 5).join(" | ");
        if (title.length > 70) title = parts.slice(0, 4).join(" | ");
        if (title.length > 70) title = title.substring(0, 67) + "...";
      }

      onUpdate?.("crmData.descriere.titlu", title);
    };

    const generateTemplateDescriere = () => {
      if (!fullCRMData) return;

      const tip = fullCRMData.detaliiGenerale?.categoria || "Apartament";
      const normalizedTip = String(tip || "").trim().toLowerCase();

      const camereVal = fullCRMData.caracteristici?.detalii?.camere || "";
      const baiVal = fullCRMData.caracteristici?.detalii?.bai || "";
      const etajVal = fullCRMData.caracteristici?.detalii?.etaj || "";
      const anVal = fullCRMData.caracteristici?.alteDetalii?.anConstructie || "";
      const suprafataVal = fullCRMData.caracteristici?.suprafete?.utila || "";
      const suprafataTotalaVal = fullCRMData.caracteristici?.suprafete?.utilaTotala || "";
      const compartimentare = fullCRMData.caracteristici?.detalii?.compartimentare || "";

      const zonaVal = fullCRMData.detaliiGenerale?.localizare?.zona;
      const zona = Array.isArray(zonaVal) ? zonaVal[0] : zonaVal || "";

      const puncteInteres = toStringArray(fullCRMData.detaliiGenerale?.localizare?.puncteInteres);
      const incalzire = toStringArray(fullCRMData.utilitati?.sistemIncalzire);
      const climatizare = toStringArray(fullCRMData.utilitati?.climatizare);
      const checkList = toStringArray(fullCRMData.caracteristici?.detalii?.checkList);
      const dotariImobil = toStringArray(fullCRMData.utilitati?.dotari?.imobil);
      const electrocasnice = toStringArray(fullCRMData.utilitati?.dotari?.electrocasnice);
      const mobilat = fullCRMData.utilitati?.dotari?.mobilat || "";

      const isCommercial =
        normalizedTip.includes("comercial") ||
        normalizedTip.includes("birou") ||
        normalizedTip.includes("industrial") ||
        normalizedTip.includes("depozitare") ||
        normalizedTip.includes("hale") ||
        normalizedTip === "hala";

      const lines: string[] = ["Descriere"];

      if (isCommercial) {
        let descTxt = `Spațiu de tip ${tip.toLowerCase() === "hale" ? "hală" : tip.toLowerCase().replace("spatii ", "spațiu ")}`;
        if (zona) descTxt += ` situat în zona ${zona}`;
        if (suprafataVal) descTxt += `, cu o suprafață utilă de ${suprafataVal} mp`;
        descTxt += `. Proprietatea este pretabilă pentru diverse activități comerciale, de birou sau industriale, beneficiind de vizibilitate excelentă și acces facil.`;
        lines.push(descTxt, "", "Detalii Principale");
        if (suprafataVal) lines.push(`• suprafață utilă: ${suprafataVal} mp`);
        if (etajVal) lines.push(`• etaj: ${etajVal}`);
        if (anVal) lines.push(`• an construcție: ${anVal}`);
        lines.push(
          "",
          "Compartimentare",
          compartimentare
            ? `Spațiul are compartimentare de tip ${compartimentare.toLowerCase()}.`
            : "Compartimentarea flexibilă permite adaptarea facilă la nevoile business-ului dvs.",
          "",
          "Locație"
        );
        if (puncteInteres.length > 0) {
          puncteInteres.forEach((pt) => lines.push(`• ${pt}`));
        } else {
          lines.push("• Zonă cu trafic auto și pietonal intens, acces facil la rețele de transport în comun");
        }
        lines.push("", "Detalii Importante");
        if (incalzire.length > 0) lines.push(`• sistem de încălzire: ${incalzire.join(", ")}`);
        if (climatizare.length > 0) lines.push(`• sistem climatizare: ${climatizare.join(", ")}`);
        if (dotariImobil.length > 0) lines.push(`• dotări clădire: ${dotariImobil.join(", ")}`);
        if (checkList.length > 0) lines.push(`• facilități suplimentare: ${checkList.join(", ")}`);
        if (lines[lines.length - 1] === "Detalii Importante") {
          lines.push("• Toate utilitățile contorizate individual");
        }
      } else {
        const tipLabel =
          tip === "Apartamente" || tip === "Apartament" || tip === "Apatament"
            ? "Apartament"
            : tip === "Case / Vile" || tip === "Casa/Vila"
              ? "Casă/Vilă"
              : "Proprietate";
        let descTxt = tipLabel;
        if (camereVal) descTxt += ` de ${camereVal} camere`;
        if (zona) descTxt += ` situat în zona ${zona}`;
        if (suprafataVal) descTxt += `, cu o suprafață utilă de ${suprafataVal} mp`;
        descTxt += `. Locuința oferă un nivel ridicat de confort, fiind excelent compartimentată și dotată cu tot ce este necesar pentru o mutare rapidă.`;
        lines.push(descTxt, "", "Detalii Principale");
        if (suprafataVal) lines.push(`• suprafață utilă: ${suprafataVal} mp`);
        if (suprafataTotalaVal) lines.push(`• suprafață totală: ${suprafataTotalaVal} mp`);
        if (camereVal) lines.push(`• număr camere: ${camereVal}`);
        if (baiVal) lines.push(`• număr băi: ${baiVal}`);
        if (etajVal) lines.push(`• etaj: ${etajVal}`);
        if (anVal) lines.push(`• an construcție: ${anVal}`);
        const compPart = compartimentare ? ` ${compartimentare.toLowerCase()}` : " decomandată";
        lines.push(
          "",
          "Compartimentare",
          `Locuința are o compartimentare tip${compPart}, fiind concepută pentru a asigura un spațiu aerisit, luminos și foarte bine organizat.`,
          "",
          "Locație"
        );
        if (puncteInteres.length > 0) {
          puncteInteres.forEach((pt) => lines.push(`• ${pt}`));
        } else {
          lines.push(
            "• Puncte de interes comerciale, educaționale și parcuri în imediata apropiere",
            "• Acces rapid la stațiile de transport în comun"
          );
        }
        lines.push("", "Detalii Importante");
        if (mobilat) lines.push(`• mobilat: ${mobilat}`);
        if (incalzire.length > 0) lines.push(`• încălzire: ${incalzire.join(", ")}`);
        if (climatizare.length > 0) lines.push(`• aer condiționat: ${climatizare.join(", ")}`);
        if (dotariImobil.length > 0) lines.push(`• dotări imobil: ${dotariImobil.join(", ")}`);
        if (checkList.length > 0) lines.push(`• facilități: ${checkList.join(", ")}`);
        if (electrocasnice.length > 0) lines.push(`• electrocasnice: ${electrocasnice.join(", ")}`);
        if (lines[lines.length - 1] === "Detalii Importante") {
          lines.push("• Finisaje moderne și materiale premium de construcție");
        }
      }

      lines.push(
        "",
        "Contact",
        "Echipa CautLocuinta.ro",
        "Pentru mai multe detalii sau programarea unei vizionări, mă puteți contacta."
      );
      onUpdate?.("crmData.descriere.continut", lines.join("\n"));
    };

    return (
      <div className="space-y-4">
        <div className="bg-amber-50/60 border border-amber-200/80 rounded-lg p-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Sparkles size={16} />
            </div>
            <div>
              <h4 className="font-title text-[13px] sm:text-xs font-semibold text-gray-900">
                Generare Text Marketing cu AI (La cerere)
              </h4>
              <p className="text-[13px] sm:text-[11px] text-gray-500">
                Apasă doar dacă dorești să generezi automat un titlu sub 70 caractere și descrierea conform regulilor oficiale.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleGenerateWithAI}
            disabled={isAiGenerating}
            className="px-4 py-2 bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-medium rounded-md transition-all flex items-center gap-2 shrink-0 disabled:opacity-50 shadow-xs cursor-pointer"
          >
            {isAiGenerating ? (
              <>
                <Loader2 size={13} className="animate-spin text-amber-400" />
                <span>Se generează...</span>
              </>
            ) : (
              <>
                <Sparkles size={13} className="text-amber-400 fill-amber-400" />
                <span>Generează cu AI</span>
              </>
            )}
          </button>
        </div>

        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <SectionHeader>Titlu</SectionHeader>
            <button
              onClick={generateTemplateTitle}
              className="text-[13px] sm:text-[11px] font-semibold text-[--color-accent] hover:bg-[--color-accent]/10 px-3 py-1 rounded-full transition-colors border border-[--color-accent]/20 flex items-center gap-2"
            >
              <Zap size={12} fill="currentColor" />
              Construiește Titlu (Template)
            </button>
          </div>
          <FormInputWithCounter
            value={safeData.titlu}
            limit={70}
            onChange={(val) => onUpdate?.("crmData.descriere.titlu", val)}
          />
        </div>
        <FormDivider />
        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <SectionHeader>Descriere</SectionHeader>
            <button
              type="button"
              onClick={generateTemplateDescriere}
              className="text-[13px] sm:text-[11px] font-semibold text-[--color-accent] hover:bg-[--color-accent]/10 px-3 py-1 rounded-full transition-colors border border-[--color-accent]/20 flex items-center gap-2"
            >
              <Zap size={12} fill="currentColor" />
              Construiește Descriere (Template)
            </button>
          </div>
          <MolEditableTextArea
            initialValue={safeData.continut || ""}
            height="h-80"
            onUpdate={(val) => onUpdate?.("crmData.descriere.continut", val)}
          />
        </div>
        <FormDivider />
        <FormGrid cols={2}>
          <div>
            <FormLabel>Disponibilitate</FormLabel>
            <FormInput
              type="date"
              min={getTodayLocalIsoDate()}
              value={parseAvailabilityIsoDate(safeData.disponibilitate)}
              onChange={(val) => onUpdate?.("crmData.descriere.disponibilitate", val)}
            />
          </div>
        </FormGrid>
        <FormGrid cols={2}>
          <div>
            <FormLabel>Video (Link Youtube)</FormLabel>
            <FormInput
              value={safeData.video}
              onChange={(val) => onUpdate?.("crmData.descriere.video", val)}
            />
          </div>
          <div>
            <FormLabel>Tur Virtual</FormLabel>
            <FormInput
              value={safeData.turVirtual}
              onChange={(val) => onUpdate?.("crmData.descriere.turVirtual", val)}
            />
          </div>
        </FormGrid>
      </div>
    );
  }
);

DescriereSection.displayName = "DescriereSection";
