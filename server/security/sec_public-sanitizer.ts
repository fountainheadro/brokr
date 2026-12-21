import { shouldUseModifiedAdContent } from "../../src/utils/publicContentUtils";

const PRIVATE_TOP_LEVEL_KEYS = new Set([
  "ownerName",
  "ownerPhone",
  "ownerEmail",
  "proprietar",
  "numeProprietar",
  "telefonProprietar",
  "contacteAditionale",
  "memoPrivat",
  "notePrivate",
  "privateNotes",
  "internalNotes",
  "adminNotes",
  "clientNotes",
  "commissionNotes",
  "comisioane",
  "commissionValue",
  "createdBy",
  "createdByUid",
  "updatedBy",
  "updatedByUid",
  "ownerUid",
  "agentNotes",
  "url",
  "sourceUrl",
  "notes",
  "rawText",
  "rawDescription",
  "originalText",
  "scrapedHtml",
]);

const PRIVATE_LOCATION_KEYS = new Set([
  "strada",
  "numar",
  "nr",
  "bloc",
  "scara",
  "apartament",
  "ap",
  "ansamblu",
  "complex",
  "adresa",
  "coordonate",
  "lat",
  "lng",
]);

const PRIVATE_CRITERII_KEYS = new Set([
  "cetatenie",
  "cetatenieList",
  "animal",
  "animaleList",
  "profil",
  "copii",
  "clientName",
  "clientPhone",
  "requirements",
  "selectedContacts",
  "interesatiContacts",
  "propuseContacts",
  "interesatDeProperties",
  "propuseProperties",
  "agentPhone",
  "agentEmail",
  "notes",
  "chiriasDoritProfil",
  "chiriasDoritCategoriiEvitat",
  "chiriasDoritAnimale",
  "chiriasDoritFumatori",
  "chiriasDoritDurataMinima",
  "chiriasDoritObservatii",
  "cumparatorDoritTipFinantare",
  "cumparatorDoritSumaCash",
  "cumparatorDoritSumaCredit",
  "cumparatorDoritStadiuFinantare",
  "cumparatorDoritPlata",
  "cumparatorDoritTip",
  "cumparatorDoritTermenEliberare",
  "cumparatorDoritObservatii",
  "acteTipProprietate",
  "acteCadastruIntabulare",
  "acteCertificatEnergetic",
  "acteSarciniIpoteci",
  "acteObservatii",
  "strada",
  "numar",
  "bloc",
  "scara",
  "adresaEtaj",
  "apartament",
  "latitude",
  "longitude",
  "approxLatitude",
  "approxLongitude",
  "approxRadius",
]);

function stripLiftFromDotariString(raw: string): string {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== "lift")
    .join(", ");
}

function sanitizeCriteriiFormularMap(rawObj: Record<string, any>): Record<string, any> {
  const critCopy: Record<string, any> = {};
  for (const [ck, cv] of Object.entries(rawObj)) {
    if (PRIVATE_CRITERII_KEYS.has(ck) || PRIVATE_LOCATION_KEYS.has(ck)) continue;
    if (ck === "blocDotariList" && Array.isArray(cv)) {
      critCopy[ck] = cv.filter((item) => String(item ?? "").trim().toLowerCase() !== "lift");
    } else if (ck === "blocDotari" && typeof cv === "string") {
      critCopy[ck] = stripLiftFromDotariString(cv);
    } else {
      critCopy[ck] = cv;
    }
  }
  return critCopy;
}

export interface SanitizePublicOptions {
  tokenizeImageUrl?: (rawUrl: string) => string;
}

/**
 * Strips private owner PII, source URLs, exact street/building identifiers, internal memos,
 * and agent-only fields from a lead/property document before returning it from
 * unauthenticated public share endpoints (/api/public-property/:id).
 */
export function sanitizePublicProperty<T extends Record<string, any>>(
  raw: T,
  options?: SanitizePublicOptions
): Partial<T> {
  if (!raw || typeof raw !== "object") return {};

  const tokenize = options?.tokenizeImageUrl;

  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (PRIVATE_TOP_LEVEL_KEYS.has(key)) {
      continue;
    }
    cleaned[key] = value;
  }

  if (tokenize) {
    if (typeof cleaned.coverImage === "string" && cleaned.coverImage.trim()) {
      cleaned.coverImage = tokenize(cleaned.coverImage.trim());
    }
    if (Array.isArray(cleaned.images)) {
      cleaned.images = cleaned.images
        .map((img) => {
          if (typeof img === "string" && img.trim()) return tokenize(img.trim());
          if (img && typeof img === "object" && typeof img.original === "string" && img.original.trim()) {
            return { ...img, original: tokenize(img.original.trim()) };
          }
          return img;
        })
        .filter(Boolean);
    }
  }

  if (cleaned.criteriiFormular && typeof cleaned.criteriiFormular === "object") {
    cleaned.criteriiFormular = sanitizeCriteriiFormularMap(cleaned.criteriiFormular);
  }

  if (cleaned.extractedData && typeof cleaned.extractedData === "object") {
    const extCopy: Record<string, any> = {};
    for (const [k, v] of Object.entries(cleaned.extractedData)) {
      if (PRIVATE_TOP_LEVEL_KEYS.has(k)) continue;
      extCopy[k] = v;
    }

    if (extCopy.crmData && typeof extCopy.crmData === "object") {
      const crmCopy: Record<string, any> = {};
      for (const [k, v] of Object.entries(extCopy.crmData)) {
        if (PRIVATE_TOP_LEVEL_KEYS.has(k)) continue;
        crmCopy[k] = v;
      }

      if (crmCopy.detaliiGenerale && typeof crmCopy.detaliiGenerale === "object") {
        const dgCopy = { ...crmCopy.detaliiGenerale };
        if (dgCopy.localizare && typeof dgCopy.localizare === "object") {
          const locCopy: Record<string, any> = {};
          for (const [lk, lv] of Object.entries(dgCopy.localizare)) {
            if (PRIVATE_LOCATION_KEYS.has(lk)) continue;
            locCopy[lk] = lv;
          }
          dgCopy.localizare = locCopy;
        }
        crmCopy.detaliiGenerale = dgCopy;
      }

      if (crmCopy.criteriiFormular && typeof crmCopy.criteriiFormular === "object") {
        crmCopy.criteriiFormular = sanitizeCriteriiFormularMap(crmCopy.criteriiFormular);
      }

      if (tokenize && crmCopy.imagini && typeof crmCopy.imagini === "object") {
        const imgCopy: Record<string, any> = {};
        for (const [cat, list] of Object.entries(crmCopy.imagini)) {
          if (Array.isArray(list)) {
            imgCopy[cat] = list.map((item: any) => {
              if (typeof item === "string" && item.trim()) return tokenize(item.trim());
              if (item && typeof item === "object" && typeof item.original === "string" && item.original.trim()) {
                return { ...item, original: tokenize(item.original.trim()) };
              }
              return item;
            });
          } else {
            imgCopy[cat] = list;
          }
        }
        crmCopy.imagini = imgCopy;
      }

      extCopy.crmData = crmCopy;
    }

    if (
      extCopy.presentationSections?.bloc &&
      typeof extCopy.presentationSections.bloc === "object" &&
      typeof extCopy.presentationSections.bloc["Dotări"] === "string"
    ) {
      extCopy.presentationSections = {
        ...extCopy.presentationSections,
        bloc: {
          ...extCopy.presentationSections.bloc,
          "Dotări": stripLiftFromDotariString(extCopy.presentationSections.bloc["Dotări"]),
        },
      };
    }

    cleaned.extractedData = extCopy;
  }

  // Ensure the exact original platform ad description is available on public shared pages
  // for raw leads (even older crawled records that stored it in rawDescription/notes)
  // while still keeping private fields like notes/rawDescription/owner PII stripped.
  const existingOrigDesc =
    typeof cleaned.extractedData?.originalDescription === "string"
      ? cleaned.extractedData.originalDescription.trim()
      : "";
  if (!existingOrigDesc) {
    const fallbackOrigDesc =
      (typeof raw.extractedData?.originalDescription === "string" && raw.extractedData.originalDescription.trim()) ||
      (typeof raw.rawDescription === "string" && raw.rawDescription.trim()) ||
      (typeof raw.originalText === "string" && raw.originalText.trim()) ||
      (!shouldUseModifiedAdContent(raw) && typeof raw.extractedData?.crmData?.descriere?.continut === "string"
        ? raw.extractedData.crmData.descriere.continut.trim()
        : "") ||
      (!shouldUseModifiedAdContent(raw) && typeof raw.notes === "string" ? raw.notes.trim() : "");

    if (fallbackOrigDesc) {
      cleaned.extractedData = {
        ...(cleaned.extractedData && typeof cleaned.extractedData === "object" ? cleaned.extractedData : {}),
        originalDescription: fallbackOrigDesc,
      };
    }
  }

  return cleaned as Partial<T>;
}
