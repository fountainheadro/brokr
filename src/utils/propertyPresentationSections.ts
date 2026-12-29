import type { Lead } from "../services/leadsService";
import type { DescriptionPatternConfig } from "../core/automation/typ_title-automation";
import type { DerivedPropertyCharacteristics } from "./propertyPresentationDerivation";
import {
  getDescriptionSectionLayout,
  hasCustomDescriptionRows,
} from "./descriptionLayoutUtils";
import {
  resolvePublicDisplayDescription,
  resolvePublicDisplayTitle,
} from "./publicContentUtils";

export function buildPropertySummaryDescription(
  lead: Lead,
  chars: DerivedPropertyCharacteristics,
  addressZona: string
): string {
  const saved = (lead as any)?.extractedData?.presentationSections?.introducere?.summary;
  if (saved && typeof saved === "string" && saved.trim().length > 0) {
    return saved.trim();
  }
  const editedDesc =
    (lead as any)?.extractedData?.descriptionManuallyEdited === true
      ? resolvePublicDisplayDescription(lead, "")
      : "";
  if (editedDesc) {
    return editedDesc;
  }

  const {
    camere,
    suprafataUtila,
    compartimentare,
    etaj,
    anConstructie,
    stareInterior,
    bai,
    balcoane,
  } = chars;
  const camereStr = camere && camere !== "-" ? `${camere} camere` : "";
  const suprafataStr =
    suprafataUtila && suprafataUtila !== "-"
      ? `${suprafataUtila.replace(/mp/i, "").trim()} mp utili`
      : "";
  const compStr =
    compartimentare && compartimentare !== "-" ? compartimentare.toLowerCase() : "decomandat";

  let etajStr = "";
  if (etaj && etaj !== "-") {
    const e = etaj.trim();
    etajStr =
      e.toLowerCase().startsWith("etaj") ||
      e.toLowerCase() === "parter" ||
      e.toLowerCase() === "demisol"
        ? `la ${e.toLowerCase()}`
        : `la etajul ${e}`;
  }

  const anStr =
    anConstructie && anConstructie !== "-" && anConstructie !== "după 2000"
      ? `într-un bloc din ${anConstructie}`
      : "";
  const stareStr =
    stareInterior && stareInterior !== "-"
      ? `în stare ${stareInterior.toLowerCase()}`
      : "în stare bună";
  const baiStr =
    bai && bai !== "-" && bai !== "0"
      ? parseInt(bai, 10) > 1
        ? `${bai} băi`
        : "o baie"
      : "";
  const balconStr =
    balcoane && balcoane !== "-" && balcoane !== "0"
      ? parseInt(balcoane, 10) > 1
        ? `${balcoane} balcoane`
        : "balcon"
      : "";
  const zonaLoc =
    addressZona && addressZona !== "Nespecificat"
      ? `în zona ${addressZona}`
      : "într-o zonă accesibilă";

  const mainSpecsList = [camereStr, suprafataStr].filter(Boolean);
  const mainSpecsText = mainSpecsList.length > 0 ? mainSpecsList.join(", ") : "spațiu generos";

  const sentence1 = `Apartament cu ${mainSpecsText}, compartimentat ${compStr}${etajStr ? `, situat ${etajStr}` : ""}${anStr ? ` ${anStr}` : ""}, ${stareStr}.`;
  const extraFeatures = [baiStr, balconStr].filter(Boolean).join(" și ");
  const sentence2 = extraFeatures
    ? `Locuința dispune de ${extraFeatures}, fiind excelent poziționată ${zonaLoc}, aproape de transport și facilități urbane.`
    : `Locuința este excelent poziționată ${zonaLoc}, oferind confort deosebit și acces facil către toate punctele de interes.`;

  let fullSummary = `${sentence1} ${sentence2}`.trim();
  if (fullSummary.length > 512) {
    fullSummary = fullSummary.substring(0, 508).replace(/\s+[^\s]*$/, "") + "...";
  }
  return fullSummary;
}

export function buildInitialPresentationSections(params: {
  lead: Lead;
  displayTitle: string;
  summaryDescription: string;
  formattedPrice: string;
  defaultCommission: string;
  chars: DerivedPropertyCharacteristics;
}): Record<string, Record<string, string>> {
  const { lead, displayTitle, summaryDescription, formattedPrice, defaultCommission, chars } =
    params;
  const crmData = lead?.extractedData?.crmData;
  const cfGeneral = (lead.criteriiFormular || (crmData as any)?.criteriiFormular || {}) as any;
  const saved = (lead as any)?.extractedData?.presentationSections || {};
  const pretDetalii = (crmData?.pret?.detalii || {}) as Record<string, any>;
  const savedPretCond = (saved.pret_conditii || {}) as Record<string, string | undefined>;

  const pickNonEmpty = (...candidates: Array<unknown>): string => {
    for (const candidate of candidates) {
      if (candidate !== undefined && candidate !== null) {
        const str = String(candidate).trim();
        if (str && str !== "-" && str.toUpperCase() !== "N/A") return str;
      }
    }
    return "";
  };

  const resolvedIntroTitle =
    resolvePublicDisplayTitle(lead, "") ||
    ((lead as any)?.extractedData?.titleManuallyEdited
      ? lead?.title || crmData?.descriere?.titlu || saved.introducere?.titlu || displayTitle
      : crmData?.descriere?.titlu || lead?.title || saved.introducere?.titlu || displayTitle);
  const resolvedIntroSummary =
    saved.introducere?.summary !== undefined &&
    (lead as any)?.extractedData?.descriptionManuallyEdited
      ? String(saved.introducere.summary)
      : resolvePublicDisplayDescription(lead, saved.introducere?.summary || summaryDescription);

  return {
    introducere: {
      titlu: resolvedIntroTitle,
      summary: resolvedIntroSummary,
    },
    pret_conditii: {
      "Preț": formattedPrice,
      "TVA":
        savedPretCond["TVA"] ??
        saved.tranzactie?.["TVA"] ??
        (pickNonEmpty(pretDetalii?.tva, cfGeneral?.tva) ||
          "Scutit de TVA / conform legislației în vigoare"),
      "Situație juridică":
        savedPretCond["Situație juridică"] ??
        saved.acte?.["Situație juridică"] ??
        (pickNonEmpty(cfGeneral?.situatieJuridica) || "Fara probleme"),
      "Disponibilitate":
        savedPretCond["Disponibilitate"] ??
        saved.acte?.["Disponibilitate"] ??
        pickNonEmpty(
          (lead as any)?.disponibilitate,
          cfGeneral?.disponibilitate,
          pretDetalii?.disponibilitate,
          crmData?.descriere?.disponibilitate
        ),
      "Finanțare":
        savedPretCond["Finanțare"] ??
        saved.acte?.["Finanțare"] ??
        (pickNonEmpty(cfGeneral?.modalitateAchizitie) || "Credit bancar / fonduri proprii"),
      "Avans":
        savedPretCond["Avans"] ??
        saved.acte?.["Avans"] ??
        (pickNonEmpty(pretDetalii?.avans, cfGeneral?.avans) || "1 luna"),
      "Garanție":
        savedPretCond["Garanție"] ??
        saved.acte?.["Garanție"] ??
        (pickNonEmpty(pretDetalii?.garantie, cfGeneral?.garantie) || "1 luna"),
      "Durată minimă contract":
        savedPretCond["Durată minimă contract"] ??
        saved.acte?.["Condiții contractuale"] ??
        saved.acte?.["Contract"] ??
        (pickNonEmpty(cfGeneral?.chiriasDoritDurataMinima, cfGeneral?.contractDurata) ||
          "12 luni"),
      "Comision":
        savedPretCond["Comision"] ??
        saved.tranzactie?.["Comision"] ??
        (pickNonEmpty(pretDetalii?.comision, cfGeneral?.comision) || defaultCommission),
    },
    configuratie: {
      "Categorie": saved.configuratie?.["Categorie"] ?? chars.categorieGeneral,
      "Compartimentare": saved.configuratie?.["Compartimentare"] ?? chars.compartimentare,
      "Număr camere": saved.configuratie?.["Număr camere"] ?? chars.camereGeneral,
      "Număr băi": saved.configuratie?.["Număr băi"] ?? chars.baiGeneral,
      "Etaj apartament": saved.configuratie?.["Etaj apartament"] ?? chars.etajApartamentGeneral,
      "Etaje total bloc": saved.configuratie?.["Etaje total bloc"] ?? chars.etajeTotalBlocGeneral,
      "Mobilare": saved.configuratie?.["Mobilare"] ?? chars.mobilareGeneral,
      "Utilare": saved.configuratie?.["Utilare"] ?? chars.utilareGeneral,
      "Stare interior":
        saved.configuratie?.["Stare interior"] ??
        saved.configuratie?.["Stare"] ??
        chars.stareInterior,
      "Sistem încălzire":
        saved.configuratie?.["Sistem încălzire"] ?? chars.sistemIncalzireGeneral,
      "Metodă încălzire":
        saved.configuratie?.["Metodă încălzire"] ?? chars.metodaIncalzireGeneral,
      "Tip parcare": saved.configuratie?.["Tip parcare"] ?? chars.tipParcareGeneral,
      "Număr locuri parcare":
        saved.configuratie?.["Număr locuri parcare"] ?? chars.numarLocuriParcareGeneral,
      "Zonă": saved.configuratie?.["Zonă"] ?? chars.zonaGeneral,
      "Suprafață utilă": saved.configuratie?.["Suprafață utilă"] ?? chars.suprafataUtila,
      "Suprafață construită":
        saved.configuratie?.["Suprafață construită"] ?? chars.suprafataConstruitaGeneral,
      "Anul construcției":
        saved.configuratie?.["Anul construcției"] ??
        saved.configuratie?.["An construcție"] ??
        chars.anConstructie,
      "Etaj": saved.configuratie?.["Etaj"] ?? chars.etaj,
      "An construcție": saved.configuratie?.["An construcție"] ?? chars.anConstructie,
      "Balcon": saved.configuratie?.["Balcon"] ?? chars.balcoane,
      "Stare": saved.configuratie?.["Stare"] ?? chars.stareInterior,
      ...(saved.configuratie || {}),
    },
    finisaje: {
      "Living": saved.finisaje?.["Living"] ?? "vopsea lavabilă, parchet",
      "Camera 1": saved.finisaje?.["Camera 1"] ?? "vopsea lavabilă, parchet",
      "Camera 2": saved.finisaje?.["Camera 2"] ?? "vopsea lavabilă, parchet",
      "Camera 3": saved.finisaje?.["Camera 3"] ?? "vopsea lavabilă, parchet",
      "Camera 4": saved.finisaje?.["Camera 4"] ?? "vopsea lavabilă, parchet",
      "Bucătărie": saved.finisaje?.["Bucătărie"] ?? "vopsea lavabilă, faianță și gresie",
      "Baie 1": saved.finisaje?.["Baie 1"] ?? "faianță și gresie",
      "Baie 2": saved.finisaje?.["Baie 2"] ?? "faianță și gresie",
      "Baie 3": saved.finisaje?.["Baie 3"] ?? "faianță și gresie",
      "Baie 4": saved.finisaje?.["Baie 4"] ?? "faianță și gresie",
      "Hol": saved.finisaje?.["Hol"] ?? "vopsea lavabilă, parchet",
      ...(saved.finisaje || {}),
    },
    mobilare: {
      "Living": saved.mobilare?.["Living"] ?? "canapea, măsuță cafea, comodă",
      "Camera 1": saved.mobilare?.["Camera 1"] ?? "pat, noptiere, dulap",
      "Camera 2": saved.mobilare?.["Camera 2"] ?? "pat, noptiere, dulap",
      "Camera 3": saved.mobilare?.["Camera 3"] ?? "pat, noptiere, dulap",
      "Camera 4": saved.mobilare?.["Camera 4"] ?? "pat, noptiere, dulap",
      "Bucătărie": saved.mobilare?.["Bucătărie"] ?? "mobilă de bucatarie premium",
      "Baie 1": saved.mobilare?.["Baie 1"] ?? "obiecte sanitare premium",
      "Baie 2": saved.mobilare?.["Baie 2"] ?? "obiecte sanitare premium",
      "Baie 3": saved.mobilare?.["Baie 3"] ?? "obiecte sanitare premium",
      "Baie 4": saved.mobilare?.["Baie 4"] ?? "obiecte sanitare premium",
      "Hol": saved.mobilare?.["Hol"] ?? "cuier, pantofar",
      ...(saved.mobilare || {}),
    },
    dotari: {
      "Living": saved.dotari?.["Living"] ?? "aer condiționat, smart TV",
      "Camera 1": saved.dotari?.["Camera 1"] ?? "-",
      "Camera 2": saved.dotari?.["Camera 2"] ?? "-",
      "Camera 3": saved.dotari?.["Camera 3"] ?? "-",
      "Camera 4": saved.dotari?.["Camera 4"] ?? "-",
      "Bucătărie": saved.dotari?.["Bucătărie"] ?? "frigider, plită, cuptor, hotă",
      "Baie 1": saved.dotari?.["Baie 1"] ?? "-",
      "Baie 2": saved.dotari?.["Baie 2"] ?? "-",
      "Baie 3": saved.dotari?.["Baie 3"] ?? "-",
      "Baie 4": saved.dotari?.["Baie 4"] ?? "-",
      "Hol": saved.dotari?.["Hol"] ?? "interfon",
      "Altele": saved.dotari?.["Altele"] ?? "-",
      ...(saved.dotari || {}),
    },
    bloc: {
      "Lift": saved.bloc?.["Lift"] ?? chars.liftGeneral,
      "Grădină": saved.bloc?.["Grădină"] ?? chars.gradinaGeneral,
      "Balcoane, terase, logii":
        saved.bloc?.["Balcoane, terase, logii"] ?? chars.balcoaneTeraseGeneral,
      "Utilități": saved.bloc?.["Utilități"] ?? chars.utilitatiGeneral,
      "Servicii imobil": saved.bloc?.["Servicii imobil"] ?? chars.serviciiImobilGeneral,
      "Acces": saved.bloc?.["Acces"] ?? (cfGeneral?.blocAcces || "Tag magnetic, interfon"),
      "Spații": saved.bloc?.["Spații"] ?? (cfGeneral?.blocSpatii || "-"),
      "Servicii":
        saved.bloc?.["Servicii"] ??
        (cfGeneral?.blocServicii || "Administrație, curățenie spații comune"),
      ...(saved.bloc || {}),
      "Dotări": (() => {
        const rawDotari = String(
          saved.bloc?.["Dotări"] ?? (cfGeneral?.blocDotari || "Supraveghere video")
        );
        const filtered = rawDotari
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s && s.toLowerCase() !== "lift");
        return filtered.join(", ");
      })(),
    },
    imprejurimi: {
      "Educație":
        saved.imprejurimi?.["Educație"] ??
        (cfGeneral?.imprejurimiEducatie ||
          "Grădinițe de stat și private, școli gimnaziale, licee în apropiere"),
      "Comerț":
        saved.imprejurimi?.["Comerț"] ??
        (cfGeneral?.imprejurimiComert || "Numeroase magazine de proximitate."),
      "Benzinării":
        saved.imprejurimi?.["Benzinării"] ??
        (cfGeneral?.imprejurimiBenzinarii || "Multiple statii de alimentare."),
      "Sănătate":
        saved.imprejurimi?.["Sănătate"] ??
        (cfGeneral?.imprejurimiSanatate || "Diverse farmacii."),
      "Relaxare":
        saved.imprejurimi?.["Relaxare"] ??
        (cfGeneral?.imprejurimiRelaxare || "Spatii verzi in apropiere."),
      "Divertisment":
        saved.imprejurimi?.["Divertisment"] ??
        (cfGeneral?.imprejurimiDivertisment || "Restaurante, baruri si cafenele in zona."),
      "Obiective":
        saved.imprejurimi?.["Obiective"] ??
        (cfGeneral?.imprejurimiObiective || "Diverse puncte de atracie din sector."),
      ...(saved.imprejurimi || {}),
    },
    transport: {
      "Metrou": saved.transport?.["Metrou"] || "Stație de metrou în proximitate",
      "Tramvai": saved.transport?.["Tramvai"] || "Linii tramvai în zonă",
      "Troleibuz": saved.transport?.["Troleibuz"] || "Linii troleibuz în apropiere",
      "Autobuz": saved.transport?.["Autobuz"] || "Multiple linii STB în apropiere",
      ...(saved.transport || {}),
    },
    parcare: {
      "Parcare": saved.parcare?.["Parcare"] || "Publica in zona",
      ...(saved.parcare || {}),
    },
    acte: {
      "Situație juridică": saved.acte?.["Situație juridică"] || "Fara probleme",
      "Disponibilitate":
        saved.acte?.["Disponibilitate"] ??
        savedPretCond["Disponibilitate"] ??
        pickNonEmpty(
          (lead as any)?.disponibilitate,
          cfGeneral?.disponibilitate,
          pretDetalii?.disponibilitate,
          crmData?.descriere?.disponibilitate
        ),
      "Finanțare": saved.acte?.["Finanțare"] || "Credit bancar / fonduri proprii",
      "Condiții contractuale":
        saved.acte?.["Condiții contractuale"] || saved.acte?.["Contract"] || "12 luni",
      "Contract":
        saved.acte?.["Contract"] || saved.acte?.["Condiții contractuale"] || "12 luni",
      "Avans": saved.acte?.["Avans"] || "1 luna",
      "Garanție": saved.acte?.["Garanție"] || "1 luna",
      ...(saved.acte || {}),
    },
    tranzactie: {
      ...(saved.tranzactie || {}),
      "Preț": formattedPrice,
      "TVA":
        saved.tranzactie?.["TVA"] || "Scutit de TVA / conform legislației în vigoare",
      "Comision": saved.tranzactie?.["Comision"] || defaultCommission,
    },
  };
}

export function computePropertySectionCompletion(params: {
  criteriaCompletion: Record<string, number>;
  activeDescriptionPattern: DescriptionPatternConfig;
  editingSection: string | null;
  draftSectionData: Record<string, Record<string, string>>;
  sectionData: Record<string, Record<string, string>>;
  imagesCount: number;
  isRent: boolean;
}): Record<string, number> {
  const {
    criteriaCompletion,
    activeDescriptionPattern,
    editingSection,
    draftSectionData,
    sectionData,
    imagesCount,
    isRent,
  } = params;

  const isFilledText = (val: unknown): boolean => {
    if (typeof val !== "string") return false;
    const s = val.trim();
    if (!s) return false;
    const lower = s.toLowerCase();
    return (
      lower !== "-" &&
      lower !== "n/a" &&
      lower !== "nespecificat" &&
      lower !== "nespecificata"
    );
  };

  const calcPresentationPct = (
    secKey: "bloc" | "imprejurimi" | "transport" | "parcare",
    tagToFieldMap: Record<string, string>,
    defaultFields: string[]
  ): number => {
    const layout = getDescriptionSectionLayout(activeDescriptionPattern, secKey);
    const fields = hasCustomDescriptionRows(layout)
      ? layout.rows
          .flatMap((row) => row.columns)
          .filter(
            (col) =>
              col.kind !== "filler" &&
              col.kind !== "divider" &&
              col.kind !== "custom_text" &&
              Boolean(col.tagId && tagToFieldMap[col.tagId])
          )
          .map((col) => tagToFieldMap[col.tagId as string])
      : defaultFields;
    if (fields.length === 0) return 0;
    const source = editingSection === secKey ? draftSectionData[secKey] : sectionData[secKey];
    const filled = fields.filter((field) => isFilledText(source?.[field])).length;
    return Math.round((filled / fields.length) * 100);
  };

  const calcFieldsPct = (secKey: string, fields: string[]): number => {
    if (fields.length === 0) return 0;
    const source = editingSection === secKey ? draftSectionData[secKey] : sectionData[secKey];
    const filled = fields.filter((field) => isFilledText(source?.[field])).length;
    return Math.round((filled / fields.length) * 100);
  };

  const pretConditiiFields = isRent
    ? ["Preț", "Disponibilitate", "Avans", "Garanție", "Durată minimă contract", "Comision"]
    : ["Preț", "TVA", "Situație juridică", "Disponibilitate", "Comision"];

  return {
    ...criteriaCompletion,
    "sec-introducere": calcFieldsPct("introducere", ["titlu", "summary"]),
    "sec-pret-conditii": calcFieldsPct("pret_conditii", pretConditiiFields),
    transport: calcPresentationPct(
      "transport",
      { metrou: "Metrou", tramvai: "Tramvai", troleibuz: "Troleibuz", autobuz: "Autobuz" },
      ["Metrou", "Tramvai", "Troleibuz", "Autobuz"]
    ),
    parcare: calcPresentationPct("parcare", { parcare_info: "Parcare" }, ["Parcare"]),
    "sec-imagini": imagesCount > 0 ? 100 : 0,
  };
}
