import type { Lead } from "../services/leadsService";
import { automationSettingsService } from "../services/automationSettingsService";
import { buildTitleFromAutomationRule, extractTitleInputFromLead } from "./titleAutomationEngine";
import { generateStandardAdTitle } from "./propertyTitleGenerator";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { findAreaInText, hasRealNeighborhoodArea } from "./zoneResolutionUtils";

export type LeadTransformTarget = "property" | "my_list";

export interface ApplyLeadContentRulesResult {
  formattedTitle: string;
  formattedDescription: string;
  updatedCrmData: any;
  updatedExtractedData: any;
}

function buildLocalFallbackDescription(params: {
  title: string;
  category: string;
  transactionType: string;
  zone: string;
  price: string;
  specs: any;
  dotari?: any;
  utilitati?: any;
  originalTitle?: string;
  originalDescription?: string;
  propertyId?: string;
}): string {
  const {
    category,
    zone,
    specs,
    dotari,
    utilitati,
    originalTitle = "",
    originalDescription = "",
  } = params;
  const catRaw = String(category || "Apartament").trim();
  const z = String(zone || "").trim();
  const camereRaw = String(specs?.detalii?.camere || "").trim();
  const suprafataRaw = String(specs?.suprafete?.utila || "").replace(/\s*mp$/i, "").trim();
  const etajRaw = String(specs?.detalii?.etaj || "").trim();
  const totalEtajeRaw = String(specs?.detalii?.totalEtaje || specs?.alteDetalii?.nrEtaje || "").trim();
  const compartimentareRaw = String(specs?.detalii?.compartimentare || "").trim();
  const anConstructieRaw = String(specs?.detalii?.anConstructie || specs?.alteDetalii?.anConstructie || "").trim();
  const anRenovareRaw = String(specs?.detalii?.anRenovare || specs?.alteDetalii?.anRenovare || "").trim();
  const rawSource = `${originalTitle}\n${originalDescription}`;
  const normSource = rawSource
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const isGarsoniera =
    /garsonier|studio/i.test(catRaw) ||
    camereRaw === "1" ||
    /^1\s*camer/i.test(camereRaw) ||
    /\bgarsonier[aă]\b/i.test(rawSource);
  const isCommercial = /birou|comercial|industrial|hala|depozit/i.test(catRaw);
  const isCasa = /cas[aă]|vil[aă]/i.test(catRaw);

  const roomsNumMatch = camereRaw.match(/\d+/);
  const subjectLabel = isCommercial
    ? catRaw
    : isCasa
      ? `Casă${roomsNumMatch ? ` ${roomsNumMatch[0]} camere` : ""}`
      : isGarsoniera
        ? "Garsonieră"
        : `Apartament${roomsNumMatch ? ` ${roomsNumMatch[0]} camere` : ""}`;

  const nounPronoun = isCommercial
    ? "Spațiul"
    : isCasa
      ? "Casa"
      : isGarsoniera
        ? "Garsoniera"
        : "Apartamentul";
  const situatWord = isCasa || isGarsoniera ? "situată" : "situat";

  const s1Parts: string[] = [];
  const headChunks: string[] = [subjectLabel];
  if (compartimentareRaw && compartimentareRaw !== "-") {
    headChunks.push(compartimentareRaw.toLowerCase());
  }
  if (suprafataRaw && suprafataRaw !== "-") {
    headChunks.push(`cu o suprafață utilă de ${suprafataRaw} mp`);
  }
  s1Parts.push(headChunks.join(" "));

  if (etajRaw && etajRaw !== "-") {
    const etajLower = etajRaw.toLowerCase();
    const etajPhrase =
      etajLower === "parter" || etajLower === "demisol" || etajLower === "mansardă" || etajLower === "mansarda"
        ? `la ${etajLower}`
        : `la etajul ${etajRaw}${totalEtajeRaw && totalEtajeRaw !== "-" ? `/${totalEtajeRaw}` : ""}`;
    s1Parts.push(etajPhrase);
  }
  if (z && z.toLowerCase() !== "nespecificat" && z.toLowerCase() !== "bucurești") {
    s1Parts.push(`${situatWord} în zona ${z}`);
  } else if (z) {
    s1Parts.push(`${situatWord} în ${z}`);
  }
  const metroMatch = rawSource.match(
    /la\s+(?:aprox\.?\s*|circa\s*)?\d+\s*(?:m|metri|min(?:ute)?)\s*(?:de\s+(?:mers(?:\s+pe\s+jos)?\s+)?)?(?:de\s+|față\s+de\s+|fata\s+de\s+)?(?:sta[țt]ia\s+de\s+)?metrou(?:\s+[A-Z0-9][A-Za-zĂÂÎȘȚăâîșț0-9\-]*(?:\s+[A-Z][A-Za-zĂÂÎȘȚăâîșț0-9\-]*){0,3})?/i
  );
  if (metroMatch) {
    s1Parts.push(metroMatch[0].replace(/\s+/g, " ").trim());
  }

  const sentences: string[] = [`${s1Parts.join(", ")}.`];

  const s2Clauses: string[] = [];
  const mobilatVal = Array.isArray(dotari?.mobilat)
    ? dotari.mobilat[0]
    : typeof dotari?.mobilat === "string"
      ? dotari.mobilat
      : "";
  const utilareVal = String(dotari?.utilare || "").trim();
  const isMobilatComplet =
    /complet|lux|modern/i.test(mobilatVal) ||
    /\bmobilat[aă]?\s*(si|și)\s*utilat[aă]?\s*complet/i.test(rawSource);
  const isUtilatComplet =
    /complet/i.test(utilareVal) ||
    /\bmobilat[aă]?\s*(si|și)\s*utilat[aă]?\s*complet/i.test(rawSource);
  const isNemobilat = /nemobilat|f[aă]r[aă]/i.test(mobilatVal);

  if (isMobilatComplet && isUtilatComplet) {
    s2Clauses.push(
      isCasa || isGarsoniera ? "este mobilată și utilată complet" : "este mobilat și utilat complet"
    );
  } else if (isMobilatComplet) {
    s2Clauses.push(isCasa || isGarsoniera ? "este mobilată complet" : "este mobilat complet");
  } else if (/par[țt]ial/i.test(mobilatVal)) {
    s2Clauses.push(isCasa || isGarsoniera ? "este mobilată parțial" : "este mobilat parțial");
  } else if (isNemobilat) {
    s2Clauses.push(isCasa || isGarsoniera ? "se predă nemobilată" : "se predă nemobilat");
  }

  const locuriParcare = String(dotari?.numarLocuriParcare || "").trim();
  const tipParcare = String(dotari?.tipParcare || "").trim();
  const hasNegativeParking = /f[aă]r[aă]|nu\b/i.test(locuriParcare) || /f[aă]r[aă]|nu\b/i.test(tipParcare);
  if (!hasNegativeParking && (locuriParcare || tipParcare)) {
    const parkText = [
      locuriParcare || "loc de parcare",
      tipParcare && !/inclus/i.test(tipParcare) ? `(${tipParcare.toLowerCase()})` : "",
    ]
      .filter(Boolean)
      .join(" ");
    s2Clauses.push(`are inclus ${parkText}`);
  } else if (!hasNegativeParking && /\bloc\s+de\s+parcare\b/i.test(normSource)) {
    s2Clauses.push("dispune de loc de parcare");
  }

  if (s2Clauses.length > 0) {
    sentences.push(`${nounPronoun} ${s2Clauses.join(" și ")}.`);
  }

  const highlights: string[] = [];
  if (anConstructieRaw && /^\d{4}$/.test(anConstructieRaw)) {
    highlights.push(`imobil construit în ${anConstructieRaw}`);
  }
  if (anRenovareRaw && /^\d{4}$/.test(anRenovareRaw)) {
    highlights.push(`renovat în ${anRenovareRaw}`);
  }
  const incalzireArr = Array.isArray(utilitati?.sistemIncalzire)
    ? utilitati.sistemIncalzire
    : utilitati?.sistemIncalzire
      ? [utilitati.sistemIncalzire]
      : [];
  if (/central[aă]\s*proprie/i.test(incalzireArr.join(" ")) || /\bcentral[aă]\s*proprie\b/i.test(normSource)) {
    highlights.push("centrală proprie");
  }
  if (/\bincalzire\s+in\s+pardoseala\b/i.test(normSource)) {
    highlights.push("încălzire în pardoseală");
  }
  if (/\baer\s+conditionat\b|\bac\b/i.test(normSource)) {
    highlights.push("aer condiționat");
  }
  if (/\bteras[aă]\b/i.test(normSource)) {
    highlights.push("terasă");
  } else if (/\bbalcon\b/i.test(normSource) || Number(specs?.detalii?.balcoane) > 0) {
    highlights.push("balcon");
  }
  if (/\bprima\s+inchiriere\b/i.test(normSource)) {
    highlights.push("prima închiriere");
  }
  if (highlights.length > 0) {
    sentences.push(`Printre dotări și beneficii se numără: ${highlights.join(", ")}.`);
  }

  return sentences.join(" ");
}

function syncTitleInsideDescription(description: string, title: string): string {
  if (!description || !title) return description;
  return description.replace(/^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m, `$1${title}`);
}

/**
 * Applies the agency's Title Automation Rules and Description Rules.
 * Invoked ONLY when transforming a lead into:
 * - Proprietăți (property)
 * - Cereri (cerere)
 * - Lista Mea (my_list)
 */
export async function applyLeadTitleAndDescriptionRules(params: {
  lead: Partial<Lead>;
  targetKind: LeadTransformTarget;
  propertyId?: string;
}): Promise<ApplyLeadContentRulesResult> {
  const { lead, targetKind, propertyId } = params;
  const extracted = (lead.extractedData || {}) as any;
  const crmData = extracted?.crmData || null;

  const category = lead.categoria || crmData?.detaliiGenerale?.categoria || "Apartament";
  const transactionType = lead.transactionType || crmData?.detaliiGenerale?.tranzactie || "Vânzare";
  const oras = crmData?.detaliiGenerale?.localizare?.oras || "București";
  const price = lead.price || crmData?.pret?.detalii?.pret || "";
  const specs = crmData?.caracteristici || {};
  const utilitati = crmData?.utilitati || {};

  const sourceTitle = String(
    extracted?.crawledOriginalTitle ||
      extracted?.originalTitle ||
      extracted?.olxMeta?.originalTitle ||
      lead.title ||
      crmData?.descriere?.titlu ||
      ""
  ).trim();

  const sourceDescription = String(
    extracted?.crawledOriginalDescription ||
      extracted?.originalDescription ||
      crmData?.descriere?.continut ||
      ""
  ).trim();

  // Resolve real zone strictly from verified structured location or the original ad text —
  // never propagate a previously false-matched area that does not belong to the listing.
  const rawZoneVal = crmData?.detaliiGenerale?.localizare?.zona || lead.zone || "";
  const rawZoneStr = Array.isArray(rawZoneVal)
    ? String(rawZoneVal[0] || "").trim()
    : String(rawZoneVal || "").trim();

  const areaFromOriginalAd =
    findAreaInText(sourceTitle, { strict: true }) ||
    findAreaInText(sourceDescription, { strict: true }) ||
    "";

  // If the stored zone is a real neighborhood, keep it ONLY if either:
  // (a) the original ad has no conflicting area and the stored zone wasn't a false-positive match, or
  // (b) it matches the original ad / was explicitly entered on a manual lead (no external crawl URL).
  const isCrawledListing = Boolean(lead.url && /^https?:\/\//i.test(lead.url));
  let verifiedZone = "";
  if (areaFromOriginalAd) {
    verifiedZone = areaFromOriginalAd;
  } else if (hasRealNeighborhoodArea(rawZoneStr)) {
    if (!isCrawledListing) {
      verifiedZone = rawZoneStr;
    } else {
      // For crawled ads, verify the stored zone actually appears in the original ad text or URL slug
      // (or came from a structured OLX/Storia district field that isn't a common-word false positive).
      const rawZoneNorm = rawZoneStr
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
      const origCombinedNorm = `${sourceTitle} ${sourceDescription} ${lead.url || ""}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if (rawZoneNorm && origCombinedNorm.includes(rawZoneNorm)) {
        verifiedZone = rawZoneStr;
      }
    }
  }

  const displayZone = verifiedZone || (hasRealNeighborhoodArea(rawZoneStr) && !isCrawledListing ? rawZoneStr : "");

  // Build a clean automationSource strictly from verified structured fields and the real original ad copy.
  // Never spread stale/polluted `extracted.automationSource` (which may carry old full-page HTML text or bogus stations).
  const extractedLeadInput = extractTitleInputFromLead(lead, {
    transactionType,
    categoria: category,
    zona: verifiedZone,
    oras,
    propertyId: propertyId || lead.propertyId || "",
    rawTitle: sourceTitle,
    rawText: sourceDescription || sourceTitle,
  });
  const automationSource = {
    ...extractedLeadInput,
    compartimentare: specs?.detalii?.compartimentare || lead.compartimentare || "",
    sistemIncalzire: Array.isArray(utilitati?.sistemIncalzire)
      ? utilitati.sistemIncalzire.join(", ")
      : lead.sursaIncalzire || "",
    balcoane: specs?.detalii?.balcoane || "",
  };

  let titleRule = automationSettingsService.getCachedTitleRule();
  try {
    const freshRecord = await automationSettingsService.fetchTitleRule();
    if (freshRecord?.titleRule) {
      titleRule = freshRecord.titleRule;
    }
  } catch {
    // Use cached rule if fetch fails
  }

  const ruleTitle =
    titleRule?.enabled
      ? buildTitleFromAutomationRule(titleRule, automationSource)
      : "";

  const standardFallbackTitle =
    ruleTitle ||
    generateStandardAdTitle({
      ...automationSource,
      titleRule,
    }) ||
    sourceTitle;

  const dotari = crmData?.dotari || {
    mobilat: lead.mobilare ? [lead.mobilare] : [],
    utilare: lead.utilare || "",
    tipParcare: lead.tipParcare || "",
    numarLocuriParcare: lead.numarLocuriParcare || "",
  };

  let formattedTitle = standardFallbackTitle;
  let formattedDescription = buildLocalFallbackDescription({
    title: formattedTitle,
    category,
    transactionType,
    zone: displayZone || oras,
    price,
    specs,
    dotari,
    utilitati,
    originalTitle: sourceTitle,
    originalDescription: sourceDescription,
    propertyId: propertyId || lead.propertyId || "",
  });

  try {
    const aiHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
    const aiRes = await fetch("/api/generate-ai-text", {
      method: "POST",
      headers: aiHeaders,
      body: JSON.stringify({
        category,
        transactionType,
        zone: displayZone,
        price,
        specs,
        dotari,
        utilitati,
        originalTitle: sourceTitle,
        originalDescription: sourceDescription,
        propertyId: propertyId || lead.propertyId || "",
        targetKind,
        forcedTitle: ruleTitle || undefined,
      }),
    });
    if (aiRes.ok) {
      const aiJson = await aiRes.json();
      if (ruleTitle) {
        formattedTitle = ruleTitle;
      } else if (aiJson?.title && typeof aiJson.title === "string") {
        formattedTitle = aiJson.title.trim();
      }
      if (aiJson?.description && typeof aiJson.description === "string") {
        formattedDescription = syncTitleInsideDescription(aiJson.description.trim(), formattedTitle);
      }
    }
  } catch (err) {
    console.warn(`[applyLeadTitleAndDescriptionRules] AI formatting fallback (${targetKind}):`, err);
  }

  formattedDescription = syncTitleInsideDescription(formattedDescription, formattedTitle);

  const existingCriteria =
    (lead.criteriiFormular && typeof lead.criteriiFormular === "object" ? lead.criteriiFormular : null) ||
    (crmData?.criteriiFormular && typeof crmData.criteriiFormular === "object" ? crmData.criteriiFormular : null);
  const syncedCriteria = existingCriteria
    ? {
        ...existingCriteria,
        propertyTitle: formattedTitle,
        requirements: formattedDescription,
      }
    : undefined;

  const updatedCrmData = crmData
    ? {
        ...crmData,
        ...(syncedCriteria ? { criteriiFormular: syncedCriteria } : {}),
        descriere: {
          disponibilitate: crmData.descriere?.disponibilitate || "",
          video: crmData.descriere?.video || "",
          turVirtual: crmData.descriere?.turVirtual || "",
          ...(crmData.descriere || {}),
          titlu: formattedTitle,
          continut: formattedDescription,
        },
      }
    : null;

  const updatedExtractedData = {
    ...extracted,
    ...(updatedCrmData ? { crmData: updatedCrmData } : {}),
    ...(extracted?.presentationSections
      ? {
          presentationSections: {
            ...extracted.presentationSections,
            introducere: {
              ...(extracted.presentationSections.introducere || {}),
              titlu: formattedTitle,
              summary: formattedDescription,
            },
          },
        }
      : {}),
    automationSource,
    crawledOriginalTitle: extracted?.crawledOriginalTitle || sourceTitle,
    crawledOriginalDescription: extracted?.crawledOriginalDescription || sourceDescription,
    originalTitle: sourceTitle,
    originalDescription: sourceDescription,
    markdownMarketing: formattedDescription,
    summary: formattedDescription.substring(0, 300),
  };

  return {
    formattedTitle,
    formattedDescription,
    updatedCrmData,
    updatedExtractedData,
  };
}
