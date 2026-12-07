import type { CRMData } from "../services/geminiService";
import {
  populateApartmentPromoPoints,
  populateCommercialPromoPoints,
  populateHousePromoPoints,
  populateIndustrialPromoPoints,
  populateWarehousePromoPoints,
  type PromoRuleContext,
} from "./propertyPromoRules";

export interface DerivedPromoCardData {
  promoPhone: string;
  dynamicTitle: string;
  resolvedAdv: string[];
  resolvedDot: string[];
  resolvedLoc: string[];
  firstImage: string;
}

const PHOTO_CATEGORIES = ["living", "bucatarie", "camera", "baie", "alteSpatii"] as const;

const REAL_ESTATE_CDNS = [
  "roamcdn.net",
  "apollo.olxcdn.com",
  "olxcdn.com",
  "akamaized.net",
  "pstatic.ro",
  "pcdnh",
];

const NON_PHOTO_URL_KEYWORDS = [
  "logo", "watermark", "banner", "avatar", "placeholder", "icon",
  "schita", "plan", "schiță", "text", "sigla", "siglă",
  "promo", "grafic", "desen", "document", "pdf", ".gif",
  "brand", "afis", "afiș", "anunt", "anunț", "titlu", "title",
];

const PRIORITY_1_IMAGE_KEYWORDS = [
  "gradina", "garden", "terasa", "terace", "terrace",
  "curte", "yard", "exterior", "ansamblu", "vila", "villa",
  "casa", "house", "magazin", "shop", "store", "front",
  "fatada", "facade", "cladire", "building", "spatiu", "space",
  "street", "drone", "drona", "overview", "panoramica", "vedere",
  "outdoor", "outdoors", "fațadă", "clădire", "spațiu", "fațada",
];

function isLogoOrTextUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (REAL_ESTATE_CDNS.some((cdn) => lower.includes(cdn))) return false;
  return NON_PHOTO_URL_KEYWORDS.some((kw) => lower.includes(kw));
}

function isPriority1Keyword(url: string): boolean {
  const lower = url.toLowerCase();
  return PRIORITY_1_IMAGE_KEYWORDS.some((kw) => lower.includes(kw));
}

function parseDescriptionSections(descriptionText: string): {
  avantajeList: string[];
  dotariList: string[];
  locatieList: string[];
} {
  const lines = descriptionText ? descriptionText.split("\n") : [];
  const avantajeList: string[] = [];
  const dotariList: string[] = [];
  const locatieList: string[] = [];
  let currentSection: "none" | "avantaje" | "dotari" | "locatie" = "none";

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const isBullet = trimmed.startsWith("-") || trimmed.startsWith("*") || trimmed.startsWith("•");
    const plainText = trimmed.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

    if (!isBullet) {
      if (plainText.includes("avantaje principale") || plainText.includes("puncte cheie")) {
        currentSection = "avantaje";
        continue;
      }
      if (plainText.includes("dotari") || plainText.includes("spatiul") || plainText.includes("dotări")) {
        currentSection = "dotari";
        continue;
      }
      if (plainText.includes("locatie") || plainText.includes("locație")) {
        currentSection = "locatie";
        continue;
      }
      if (
        trimmed.includes("━━━━━━━━━━━━━━━━━━") ||
        trimmed.startsWith("💰") ||
        trimmed.startsWith("🤝") ||
        trimmed.startsWith("📞") ||
        plainText.includes("suport") ||
        plainText.includes("conditii") ||
        plainText.includes("chirie") ||
        plainText.includes("vanzare") ||
        plainText.includes("vânzare") ||
        plainText.includes("inchiriere")
      ) {
        currentSection = "none";
        continue;
      }
    }

    if (isBullet) {
      const bulletText = trimmed.substring(1).trim();
      if (!bulletText) continue;
      if (currentSection === "avantaje") avantajeList.push(bulletText);
      else if (currentSection === "dotari") dotariList.push(bulletText);
      else if (currentSection === "locatie") locatieList.push(bulletText);
    }
  }

  return { avantajeList, dotariList, locatieList };
}

function resolveDynamicTitle(catVal: string, fullCRMData: CRMData, textBody: string): string {
  if (catVal.includes("apartament")) return "Pe scurt despre acest apartament:";
  if (catVal.includes("birou") || catVal.includes("birouri")) return "Pe scurt despre acest spațiu de birouri:";
  if (catVal.includes("comercial") || catVal.includes("comerciale")) return "Pe scurt despre acest spațiu comercial:";
  if (catVal.includes("industrial") || catVal.includes("industriale")) return "Pe scurt despre acest spațiu industrial:";
  if (catVal.includes("depozitare") || catVal.includes("depozit")) return "Pe scurt despre acest spațiu de depozitare:";
  if (catVal.includes("hale") || catVal.includes("hala")) return "Pe scurt despre această hală:";
  if (catVal.includes("teren") || catVal.includes("terenuri")) return "Pe scurt despre acest teren:";
  if (catVal.includes("casa") || catVal.includes("vila") || catVal.includes("case") || catVal.includes("vile")) {
    const tipCasaLower = String(fullCRMData.caracteristici?.detalii?.tipCasa || "").toLowerCase();
    const confortLower = String(fullCRMData.caracteristici?.detalii?.confort || "").toLowerCase();
    const isLuxuryOrVilla =
      confortLower.includes("lux") ||
      tipCasaLower.includes("vila") ||
      tipCasaLower.includes("vilă") ||
      textBody.includes("luxury") ||
      textBody.includes("lux") ||
      textBody.includes("vila") ||
      textBody.includes("vilă");
    return isLuxuryOrVilla ? "Pe scurt despre această vilă:" : "Pe scurt despre această casă:";
  }
  return "Pe scurt despre această proprietate:";
}

function selectPrimaryPromoImage(safeData: Record<string, { original?: string }[]>): string {
  const cleanByCat: Record<string, string[]> = {
    living: [],
    bucatarie: [],
    camera: [],
    baie: [],
    alteSpatii: [],
  };

  for (const cat of PHOTO_CATEGORIES) {
    const list = safeData[cat] || [];
    for (const img of list) {
      if (img?.original && !isLogoOrTextUrl(img.original)) {
        cleanByCat[cat].push(img.original);
      }
    }
  }

  for (const imgUrl of cleanByCat.alteSpatii) {
    if (isPriority1Keyword(imgUrl)) return imgUrl;
  }
  for (const cat of ["living", "bucatarie", "camera", "baie"] as const) {
    for (const imgUrl of cleanByCat[cat]) {
      if (isPriority1Keyword(imgUrl)) return imgUrl;
    }
  }
  if (cleanByCat.living.length > 0) return cleanByCat.living[0];
  if (cleanByCat.bucatarie.length > 0) return cleanByCat.bucatarie[0];
  if (cleanByCat.camera.length > 0) return cleanByCat.camera[0];
  if (cleanByCat.alteSpatii.length > 0) return cleanByCat.alteSpatii[0];
  if (cleanByCat.baie.length > 0) return cleanByCat.baie[0];

  for (const cat of PHOTO_CATEGORIES) {
    const list = safeData[cat] || [];
    for (const img of list) {
      if (img?.original) return img.original;
    }
  }
  return "";
}

export function computePromoCardData(
  fullCRMData: CRMData | undefined,
  imaginiData: CRMData["imagini"]
): DerivedPromoCardData {
  const promoPhone = "0742 290 816";
  const promoCaracteristici: string[] = [];
  const promoAvantaje: string[] = [];
  let resolvedAdv: string[] = [];
  let resolvedDot: string[] = [];
  let resolvedLoc: string[] = [];
  let dynamicTitle = "Pe scurt despre această proprietate:";

  if (fullCRMData) {
    const catVal = String(fullCRMData.detaliiGenerale?.categoria || "").toLowerCase();
    const textBody = `${fullCRMData.descriere?.continut || ""} ${fullCRMData.descriere?.titlu || ""}`.toLowerCase();
    const lowerText = textBody.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const hasKeywords = (words: string[]) => words.some((w) => lowerText.includes(w));

    dynamicTitle = resolveDynamicTitle(catVal, fullCRMData, textBody);

    const zonaVal = fullCRMData.detaliiGenerale?.localizare?.zona;
    const zonaStr = Array.isArray(zonaVal) ? zonaVal[0] : zonaVal || "";
    const orasStr = fullCRMData.detaliiGenerale?.localizare?.oras || "";
    const sUtila = fullCRMData.caracteristici?.suprafete?.utila;
    const sTeren = fullCRMData.caracteristici?.suprafete?.teren;
    const sBalcoane = fullCRMData.caracteristici?.suprafete?.balcoane;
    const sTerase = fullCRMData.caracteristici?.suprafete?.terase;
    const sComp = fullCRMData.caracteristici?.detalii?.compartimentare;
    const sAn = fullCRMData.caracteristici?.alteDetalii?.anConstructie;
    const sEtaj = fullCRMData.caracteristici?.detalii?.etaj;
    const sOrientare = fullCRMData.caracteristici?.detalii?.orientare;
    const sCamere = fullCRMData.caracteristici?.detalii?.camere;
    const sInaltime = fullCRMData.caracteristici?.alteDetalii?.inaltime;
    const sStare = fullCRMData.utilitati?.finisaje?.stare?.[0];
    const sParcari = fullCRMData.caracteristici?.detalii?.parcari;
    const sIncalzireLeft = fullCRMData.utilitati?.sistemIncalzire?.[0] || "";

    const ctx: PromoRuleContext = {
      fullCRMData,
      hasKeywords,
      zonaStr,
      orasStr,
      sUtila,
      sTeren,
      sBalcoane,
      sTerase,
      sComp,
      sAn,
      sEtaj,
      sOrientare,
      sCamere,
      sInaltime,
      sParcari,
    };

    if (catVal.includes("apartament")) {
      populateApartmentPromoPoints(ctx, promoCaracteristici, promoAvantaje);
    } else if (catVal.includes("casa") || catVal.includes("vila") || catVal.includes("case")) {
      populateHousePromoPoints(ctx, promoCaracteristici, promoAvantaje);
    } else if (
      catVal.includes("birouri") ||
      catVal.includes("comerciale") ||
      catVal.includes("comercial") ||
      catVal.includes("retail") ||
      catVal.includes("showroom")
    ) {
      populateCommercialPromoPoints(ctx, promoCaracteristici, promoAvantaje);
    } else if (
      catVal.includes("depozitare") ||
      catVal.includes("depozit") ||
      catVal.includes("hale") ||
      catVal.includes("hala")
    ) {
      populateWarehousePromoPoints(ctx, promoCaracteristici, promoAvantaje);
    } else if (catVal.includes("industriale") || catVal.includes("industrial")) {
      populateIndustrialPromoPoints(ctx, promoCaracteristici, promoAvantaje);
    }

    const genericCharacteristics = [
      sUtila ? `${sUtila} mp utili` : "",
      sComp ? `Compartimentare practică tip ${sComp.toLowerCase()}` : "",
      sCamere ? `${sCamere} camere spațioase` : "",
      sEtaj ? `Amplasare confortabilă la etajul ${sEtaj}` : "",
      sAn ? `Construcție finalizată în anul ${sAn}` : "",
      sStare ? `Proprietate aflată în stare ${sStare.toLowerCase()}` : "",
    ].filter(Boolean);

    const genericAdvantages = [
      orasStr ? `Situat la o adresă convenabilă în ${orasStr}` : "",
      sIncalzireLeft ? `Confort termic optim prin ${sIncalzireLeft.toLowerCase()}` : "",
      fullCRMData.utilitati?.climatizare?.includes("Aer conditionat") ? "Sistem cu aer condiționat instalat" : "",
      fullCRMData.utilitati?.dotari?.imobil?.includes("Lift") ? "Clădire prevăzută cu lift modern" : "",
      fullCRMData.utilitati?.dotari?.imobil?.includes("Supraveghere video") ? "Sistem de supraveghere video activ" : "",
      sParcari ? "Locuri de parcare asigurate" : "",
    ].filter(Boolean);

    genericCharacteristics.forEach((gc) => {
      if (promoCaracteristici.length < 5 && !promoCaracteristici.includes(gc)) promoCaracteristici.push(gc);
    });
    genericAdvantages.forEach((ga) => {
      if (promoAvantaje.length < 5 && !promoAvantaje.includes(ga)) promoAvantaje.push(ga);
    });

    const isCommercialOrInd =
      catVal.includes("depozitare") ||
      catVal.includes("hale") ||
      catVal.includes("industrial") ||
      catVal.includes("birouri");

    if (promoCaracteristici.length === 0) {
      promoCaracteristici.push(
        ...(isCommercialOrInd
          ? [
              "Suprafață configurabilă pentru diverse activități comerciale",
              "Amplasare ideală având o vizibilitate crescută",
              "Plan modular adaptabil businessului dumneavoastră",
              "Eficiență termică optimă pentru funcționare facilă",
              "Acces auto generos pentru livrări sau vizitatori",
            ]
          : [
              "Design extrem de calitativ și modern",
              "Finisaje deosebite cu atmosferă curată",
              "Compartimentare bine gândită cu spații utile",
              "Lumină naturală intensă pe tot parcursul zilei",
              "Zonă liniștită și sigur conectată cu principalele puncte",
            ])
      );
    }
    if (promoAvantaje.length === 0) {
      promoAvantaje.push(
        ...(isCommercialOrInd
          ? [
              "Poziționare strategică cu facilități logistice lăudabile",
              "Intrare comodă pentru autovehicule și camioane",
              "Sistem de securitate activ în incintă",
              "Cheltuieli de funcționare optimizate echilibrat",
              "Destinație polivalentă potrivită multor ramuri economice",
            ]
          : [
              "Confort locativ suprem pentru viitorii proprietari",
              "Conexiuni facile cu rețeaua de transport stradal",
              "Vecinătate de încredere sigură și discretă",
              "Atmosferă excelentă perfectă pentru relaxare",
              "Randament excelent al achiziției imobiliare în timp",
            ])
      );
    }

    const parsedData = parseDescriptionSections(fullCRMData.descriere?.continut || "");
    resolvedAdv = parsedData.avantajeList.slice(0, 5);
    if (resolvedAdv.length === 0) resolvedAdv = promoAvantaje.slice(0, 5);

    const numCharacteristics: string[] = [];
    if (sUtila) numCharacteristics.push(`${sUtila} mp utili`);
    if (sCamere) numCharacteristics.push(`${sCamere} camere`);
    if (sEtaj) numCharacteristics.push(`etaj ${sEtaj}`);
    if (sBalcoane && Number(sBalcoane) > 0) numCharacteristics.push(`balcon: ${sBalcoane} mp`);
    if (sTerase && Number(sTerase) > 0) numCharacteristics.push(`terasă: ${sTerase} mp`);
    if (sAn) numCharacteristics.push(`an constructie: ${sAn}`);

    resolvedDot = parsedData.dotariList.slice(0, 5);
    if (resolvedDot.length === 0) {
      resolvedDot = [...numCharacteristics, ...promoCaracteristici].filter(Boolean).slice(0, 5);
    }

    const genericLocProps: string[] = [];
    if (zonaStr) genericLocProps.push(`Zona ${zonaStr}`);
    if (orasStr) genericLocProps.push(`Orasul ${orasStr}`);
    if (hasKeywords(["metrou", "statia de metrou", "m-"])) genericLocProps.push("Acces rapid la stația de metrou");
    if (hasKeywords(["parc", "gradina publica", "verde"])) genericLocProps.push("Aproape de parc și zone verzi");
    if (hasKeywords(["transport", "stb", "autobuz", "tramvai"])) genericLocProps.push("Conexiuni excelente transport");
    if (hasKeywords(["mall", "hypermarket", "mega image", "lidl"])) genericLocProps.push("Facilități comerciale în apropiere");

    resolvedLoc = parsedData.locatieList.slice(0, 5);
    if (resolvedLoc.length === 0) resolvedLoc = genericLocProps.slice(0, 5);
    if (resolvedLoc.length === 0) {
      resolvedLoc = [
        "Acces rapid la transportul public",
        "Conexiune excelentă cu zonele de interes",
        "Amplasare convenabilă",
        "Infrastructură de încredere",
        "Vecinătate sigură",
      ];
    }
  }

  if (resolvedAdv.length === 0) {
    resolvedAdv = [
      "Confort deosebit în viața de zi cu zi",
      "Amplasament convenabil de interes sporit",
      "Zonă rezidențială liniștită și sigură",
      "Orientare excelentă cu lumină din plin",
      "Investiție imobiliară sigură cu randament bun",
    ];
  }
  if (resolvedDot.length === 0) {
    resolvedDot = [
      "Finisaje de calitate superioară",
      "Centrală termică proprie instalată",
      "Compartimentare optimizată inteligent",
      "Spații de depozitare suficiente",
      "Ferestre mari cu eficiență termică",
    ];
  }
  if (resolvedLoc.length === 0) {
    resolvedLoc = [
      "Acces rapid către stații de transport public",
      "Proximitate de școli, parcuri și zone comerciale",
      "Zonă deschisă ușor accesibilă auto",
      "Aproape de supermarket-uri și farmacii",
      "Cartier liniștit cu infrastructură urbană modernă",
    ];
  }

  const firstImage = selectPrimaryPromoImage((imaginiData || {}) as Record<string, { original?: string }[]>);

  return { promoPhone, dynamicTitle, resolvedAdv, resolvedDot, resolvedLoc, firstImage };
}
