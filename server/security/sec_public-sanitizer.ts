import { shouldUseModifiedAdContent } from "../../src/utils/publicContentUtils";
import {
  clampApproximateRadius,
  normalizeLocationPublishMode,
  resolvePublishableLocation,
} from "../../src/utils/locationPrivacyUtils";
import { sanitizePublicMapEditorOverlayData } from "../../src/core/geo/typ_h3-grid";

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

  // Ensure `publicLocation` is always populated according to the agent's `locationPublishMode`
  // even when served directly from a tenant-local lead document (before private keys are stripped).
  const sanitizedMapEditorData = sanitizePublicMapEditorOverlayData(
    raw.extractedData?.mapEditorPublicData
  );
  const rawLocObj = raw.extractedData?.crmData?.detaliiGenerale?.localizare || {};
  const rawCfObj = raw.criteriiFormular || raw.extractedData?.crmData?.criteriiFormular || {};
  const resolvedLocMode = normalizeLocationPublishMode(
    raw.publicLocation?.mode ??
      raw.locationPublishMode ??
      rawCfObj?.locationPublishMode ??
      rawLocObj?.publicareLocalizare ??
      rawLocObj?.locationPublishMode
  );
  const existingPubLoc =
    raw.publicLocation && typeof raw.publicLocation === "object" ? raw.publicLocation : null;
  const existingPubHasCoords =
    existingPubLoc &&
    typeof existingPubLoc.lat === "number" &&
    typeof existingPubLoc.lng === "number" &&
    Number.isFinite(existingPubLoc.lat) &&
    Number.isFinite(existingPubLoc.lng) &&
    (existingPubLoc.lat !== 0 || existingPubLoc.lng !== 0);

  if (resolvedLocMode === "none") {
    const safeNbCenter =
      existingPubLoc?.mode === "none" && existingPubHasCoords
        ? { lat: Number(existingPubLoc.lat), lng: Number(existingPubLoc.lng) }
        : sanitizedMapEditorData?.neighborhoodCenter;
    cleaned.locationPublishMode = "none";
    cleaned.publicLocation = {
      mode: "none",
      ...(safeNbCenter ? { lat: safeNbCenter.lat, lng: safeNbCenter.lng } : {}),
    };
  } else if (!existingPubLoc || !existingPubHasCoords) {
    const rawLat = Number(
      raw.lat ?? raw.latitude ?? rawCfObj?.latitude ?? rawLocObj?.lat ?? rawLocObj?.latitude
    );
    const rawLng = Number(
      raw.lng ?? raw.longitude ?? rawCfObj?.longitude ?? rawLocObj?.lng ?? rawLocObj?.longitude
    );
    const rawApproxLat = Number(
      raw.approxLat ?? rawCfObj?.approxLatitude ?? rawLocObj?.approxLat
    );
    const rawApproxLng = Number(
      raw.approxLng ?? rawCfObj?.approxLongitude ?? rawLocObj?.approxLng
    );
    const rawApproxRadius = Number(
      raw.approxRadius ?? rawCfObj?.approxRadius ?? rawLocObj?.approxRadius
    );
    const publishable = resolvePublishableLocation({
      lat: Number.isFinite(rawLat) ? rawLat : null,
      lng: Number.isFinite(rawLng) ? rawLng : null,
      approxLat: Number.isFinite(rawApproxLat) ? rawApproxLat : null,
      approxLng: Number.isFinite(rawApproxLng) ? rawApproxLng : null,
      approxRadius: Number.isFinite(rawApproxRadius) ? rawApproxRadius : null,
      mode: resolvedLocMode,
      seed: String(raw.propertyId || raw.id || raw.shareCode || ""),
    });
    const exactStrada =
      resolvedLocMode === "exact"
        ? String(raw.strada || rawCfObj?.strada || rawLocObj?.strada || "").trim().slice(0, 160)
        : "";
    const exactNumar =
      resolvedLocMode === "exact"
        ? String(raw.numar || rawCfObj?.numar || rawLocObj?.numar || "").trim().slice(0, 40)
        : "";
    const exactRadius =
      resolvedLocMode === "exact" ? clampApproximateRadius(rawApproxRadius) : undefined;
    cleaned.locationPublishMode = resolvedLocMode;
    cleaned.publicLocation = {
      mode: resolvedLocMode,
      ...(typeof publishable.lat === "number" ? { lat: publishable.lat } : {}),
      ...(typeof publishable.lng === "number" ? { lng: publishable.lng } : {}),
      ...(publishable.approximateRadiusMeters
        ? { radiusMeters: publishable.approximateRadiusMeters }
        : exactRadius
          ? { radiusMeters: exactRadius }
          : {}),
      ...(exactStrada ? { strada: exactStrada } : {}),
      ...(exactNumar ? { numar: exactNumar } : {}),
    };
  } else if (
    existingPubLoc &&
    resolvedLocMode === "exact" &&
    !existingPubLoc.radiusMeters
  ) {
    const rawApproxRadius = Number(
      raw.approxRadius ?? rawCfObj?.approxRadius ?? rawLocObj?.approxRadius
    );
    cleaned.publicLocation = {
      ...existingPubLoc,
      radiusMeters: clampApproximateRadius(rawApproxRadius),
    };
  }
  // Never leak top-level internal exact coordinates or street identifiers
  delete cleaned.lat;
  delete cleaned.lng;
  delete cleaned.latitude;
  delete cleaned.longitude;
  delete cleaned.approxLat;
  delete cleaned.approxLng;
  delete cleaned.approxRadius;
  delete cleaned.strada;
  delete cleaned.numar;
  delete cleaned.bloc;
  delete cleaned.scara;
  delete cleaned.adresaEtaj;
  delete cleaned.apartament;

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

    if (extCopy.presentationSections && typeof extCopy.presentationSections === "object") {
      const presCopy = { ...extCopy.presentationSections };
      delete presCopy.alteInformatii;
      if (presCopy.bloc && typeof presCopy.bloc === "object" && typeof presCopy.bloc["Dotări"] === "string") {
        presCopy.bloc = {
          ...presCopy.bloc,
          "Dotări": stripLiftFromDotariString(presCopy.bloc["Dotări"]),
        };
      }
      extCopy.presentationSections = presCopy;
    }

    if (sanitizedMapEditorData) {
      extCopy.mapEditorPublicData = sanitizedMapEditorData;
    } else {
      delete extCopy.mapEditorPublicData;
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
