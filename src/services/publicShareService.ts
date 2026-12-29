import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { recordClientFirestoreOps } from "../utils/clientQuotaTelemetry";
import {
  detectShareEntityKind,
  isUnprocessedPublicLead,
  resolveShareCode,
  type ShareEntityKind,
} from "../utils/shareUtils";
import { isDailyLeadId } from "../utils/leadIdUtils";
import {
  extractOrderedPublicImageUrls,
  getImageIdentityKey,
  normalizeStoredImageUrl,
  resolvePublicDisplayDescription,
  resolvePublicDisplayTitle,
  shouldUseModifiedAdContent,
} from "../utils/publicContentUtils";
import { isSummaryLeadRecord } from "../core/crm/svc_lead-projection";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import {
  clampApproximateRadius,
  normalizeLocationPublishMode,
  resolvePublishableLocation,
} from "../utils/locationPrivacyUtils";
import {
  getCityCenterCoords,
  sanitizePublicMapEditorOverlayData,
} from "../core/geo/typ_h3-grid";
import type { Lead } from "./leadsService";
import { importWithRetry } from "../utils/lazyWithRetry";

export const PUBLIC_SHARES_COLLECTION = "public_shares";

const SENSITIVE_LOCATION_KEYS = new Set([
  "strada",
  "numar",
  "bloc",
  "scara",
  "adresaEtaj",
  "apartament",
  "adresa",
  "adresaCompleta",
  "address",
  "street",
  "streetNumber",
  "lat",
  "lng",
  "latitude",
  "longitude",
  "approxLat",
  "approxLng",
  "approxRadius",
  "approxLatitude",
  "approxLongitude",
  "coordonate",
  "coordinates",
  "codPostal",
]);

function clampStr(val: unknown, maxLen: number): string | undefined {
  if (val === null || val === undefined) return undefined;
  const s = String(val).trim();
  if (!s) return undefined;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeExtractedDataForPublicShare(
  rawExtracted: any,
  lead?: Partial<Lead> | null
): Record<string, any> | undefined {
  const hasRaw = rawExtracted && typeof rawExtracted === "object";
  const cloned: Record<string, any> = hasRaw ? JSON.parse(JSON.stringify(rawExtracted)) : {};
  delete cloned.url;
  delete cloned.sourceUrl;
  delete cloned.rawHtml;
  delete cloned.ownerPhone;
  delete cloned.ownerName;

  const cleanMapEditorData = sanitizePublicMapEditorOverlayData(cloned.mapEditorPublicData);
  if (cleanMapEditorData) {
    cloned.mapEditorPublicData = cleanMapEditorData;
  } else {
    delete cloned.mapEditorPublicData;
  }

  if (lead?.criteriiFormular && typeof lead.criteriiFormular === "object") {
    if (!cloned.crmData || typeof cloned.crmData !== "object") {
      cloned.crmData = {};
    }
    cloned.crmData.criteriiFormular = {
      ...JSON.parse(JSON.stringify(lead.criteriiFormular)),
      ...(cloned.crmData.criteriiFormular && typeof cloned.crmData.criteriiFormular === "object"
        ? cloned.crmData.criteriiFormular
        : {}),
    };
  }

  if (cloned.crmData && typeof cloned.crmData === "object") {
    const dg = cloned.crmData.detaliiGenerale;
    if (dg && typeof dg === "object") {
      delete dg.contacteAditionale;
      delete dg.proprietar;
      delete dg.owner;
      delete dg.telefon;
      delete dg.phone;
      delete dg.email;
      if (dg.localizare && typeof dg.localizare === "object") {
        for (const key of Object.keys(dg.localizare)) {
          if (SENSITIVE_LOCATION_KEYS.has(key)) {
            delete dg.localizare[key];
          }
        }
      }
    }
    delete cloned.crmData.contact;
    delete cloned.crmData.proprietar;
    delete cloned.crmData.owner;
    if (cloned.crmData.criteriiFormular && typeof cloned.crmData.criteriiFormular === "object") {
      delete cloned.crmData.criteriiFormular.cetatenie;
      delete cloned.crmData.criteriiFormular.cetatenieList;
      delete cloned.crmData.criteriiFormular.animal;
      delete cloned.crmData.criteriiFormular.animaleList;
      delete cloned.crmData.criteriiFormular.profil;
      delete cloned.crmData.criteriiFormular.copii;
      delete cloned.crmData.criteriiFormular.clientName;
      delete cloned.crmData.criteriiFormular.clientPhone;
      delete cloned.crmData.criteriiFormular.requirements;
      delete cloned.crmData.criteriiFormular.selectedContacts;
      delete cloned.crmData.criteriiFormular.interesatiContacts;
      delete cloned.crmData.criteriiFormular.propuseContacts;
      delete cloned.crmData.criteriiFormular.interesatDeProperties;
      delete cloned.crmData.criteriiFormular.propuseProperties;
      delete cloned.crmData.criteriiFormular.agentPhone;
      delete cloned.crmData.criteriiFormular.agentEmail;
      delete cloned.crmData.criteriiFormular.notes;
      delete cloned.crmData.criteriiFormular.chiriasDoritProfil;
      delete cloned.crmData.criteriiFormular.chiriasDoritCategoriiEvitat;
      delete cloned.crmData.criteriiFormular.chiriasDoritAnimale;
      delete cloned.crmData.criteriiFormular.chiriasDoritFumatori;
      delete cloned.crmData.criteriiFormular.chiriasDoritObservatii;
      delete cloned.crmData.criteriiFormular.locatorProfilCategorie;
      delete cloned.crmData.criteriiFormular.locatorProfilRezidenta;
      delete cloned.crmData.criteriiFormular.locatorProfilImplicare;
      delete cloned.crmData.criteriiFormular.locatorProfilMotivInchiriere;
      delete cloned.crmData.criteriiFormular.locatorProfilFlexibilitateNegociere;
      delete cloned.crmData.criteriiFormular.locatorProfilObservatii;
      delete cloned.crmData.criteriiFormular.cumparatorDoritTipFinantare;
      delete cloned.crmData.criteriiFormular.cumparatorDoritSumaCash;
      delete cloned.crmData.criteriiFormular.cumparatorDoritSumaCredit;
      delete cloned.crmData.criteriiFormular.cumparatorDoritStadiuFinantare;
      delete cloned.crmData.criteriiFormular.cumparatorDoritPlata;
      delete cloned.crmData.criteriiFormular.cumparatorDoritTip;
      delete cloned.crmData.criteriiFormular.cumparatorDoritTermenEliberare;
      delete cloned.crmData.criteriiFormular.cumparatorDoritObservatii;
      delete cloned.crmData.criteriiFormular.acteTipProprietate;
      delete cloned.crmData.criteriiFormular.acteCadastruIntabulare;
      delete cloned.crmData.criteriiFormular.acteCertificatEnergetic;
      delete cloned.crmData.criteriiFormular.acteSarciniIpoteci;
      delete cloned.crmData.criteriiFormular.acteObservatii;
      delete cloned.crmData.criteriiFormular.strada;
      delete cloned.crmData.criteriiFormular.numar;
      delete cloned.crmData.criteriiFormular.bloc;
      delete cloned.crmData.criteriiFormular.scara;
      delete cloned.crmData.criteriiFormular.adresaEtaj;
      delete cloned.crmData.criteriiFormular.apartament;
      delete cloned.crmData.criteriiFormular.latitude;
      delete cloned.crmData.criteriiFormular.longitude;
      delete cloned.crmData.criteriiFormular.approxLatitude;
      delete cloned.crmData.criteriiFormular.approxLongitude;
      delete cloned.crmData.criteriiFormular.approxRadius;
      if (Array.isArray(cloned.crmData.criteriiFormular.blocDotariList)) {
        cloned.crmData.criteriiFormular.blocDotariList =
          cloned.crmData.criteriiFormular.blocDotariList.filter(
            (item: unknown) => String(item ?? "").trim().toLowerCase() !== "lift"
          );
      }
      if (typeof cloned.crmData.criteriiFormular.blocDotari === "string") {
        cloned.crmData.criteriiFormular.blocDotari = cloned.crmData.criteriiFormular.blocDotari
          .split(",")
          .map((s: string) => s.trim())
          .filter((s: string) => s && s.toLowerCase() !== "lift")
          .join(", ");
      }
    }
  }

  if (cloned.presentationSections && typeof cloned.presentationSections === "object") {
    delete cloned.presentationSections.alteInformatii;
    if (
      cloned.presentationSections.bloc &&
      typeof cloned.presentationSections.bloc === "object" &&
      typeof cloned.presentationSections.bloc["Dotări"] === "string"
    ) {
      cloned.presentationSections.bloc = {
        ...cloned.presentationSections.bloc,
        "Dotări": cloned.presentationSections.bloc["Dotări"]
          .split(",")
          .map((s: string) => s.trim())
          .filter((s: string) => s && s.toLowerCase() !== "lift")
          .join(", "),
      };
    }
  }

  // Ensure title, description and price are synchronized on the public snapshot for OpenGraph & shared page rendering
  // without leaking top-level `notes` or owner PII.
  if (lead) {
    const rawLead = lead as Record<string, any>;
    const syncedTitle =
      resolvePublicDisplayTitle(rawLead, "") ||
      (typeof rawLead.title === "string" ? rawLead.title.trim() : "");
    if (syncedTitle) {
      cloned.originalTitle = syncedTitle;
      if (cloned.olxMeta && typeof cloned.olxMeta === "object") {
        cloned.olxMeta = {
          ...cloned.olxMeta,
          originalTitle: syncedTitle,
        };
      }
      if (cloned.crmData && typeof cloned.crmData === "object") {
        cloned.crmData.descriere = {
          ...(cloned.crmData.descriere && typeof cloned.crmData.descriere === "object"
            ? cloned.crmData.descriere
            : {}),
          titlu: syncedTitle,
        };
      }
      if (
        cloned.presentationSections?.introducere &&
        typeof cloned.presentationSections.introducere === "object"
      ) {
        cloned.presentationSections.introducere = {
          ...cloned.presentationSections.introducere,
          titlu: syncedTitle,
        };
      }
      if (typeof cloned.summary === "string" && cloned.summary.trim()) {
        if (/^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+/m.test(cloned.summary)) {
          cloned.summary = cloned.summary.replace(
            /^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m,
            `$1${syncedTitle}`
          );
        }
      }
    }

    const topPrice = typeof rawLead.price === "string" ? rawLead.price.trim() : "";
    if (topPrice && topPrice !== "-" && topPrice.toUpperCase() !== "N/A") {
      if (cloned.crmData && typeof cloned.crmData === "object") {
        cloned.crmData.pret = {
          ...(cloned.crmData.pret && typeof cloned.crmData.pret === "object" ? cloned.crmData.pret : {}),
          detalii: {
            ...(cloned.crmData.pret?.detalii && typeof cloned.crmData.pret.detalii === "object"
              ? cloned.crmData.pret.detalii
              : {}),
            pret: topPrice,
          },
        };
      }
      if (cloned.presentationSections?.tranzactie && typeof cloned.presentationSections.tranzactie === "object") {
        cloned.presentationSections.tranzactie = {
          ...cloned.presentationSections.tranzactie,
          "Preț": topPrice,
        };
      }
      if (cloned.presentationSections?.pret_conditii && typeof cloned.presentationSections.pret_conditii === "object") {
        cloned.presentationSections.pret_conditii = {
          ...cloned.presentationSections.pret_conditii,
          "Preț": topPrice,
        };
      }
    }

    const resolvedPublicDesc = resolvePublicDisplayDescription(rawLead, "");
    const fallbackOrigDesc =
      resolvedPublicDesc ||
      (typeof cloned.originalDescription === "string" && cloned.originalDescription.trim()) ||
      (typeof rawLead.originalDescription === "string" && rawLead.originalDescription.trim()) ||
      (typeof rawLead.description === "string" && rawLead.description.trim()) ||
      (typeof rawLead.rawDescription === "string" && rawLead.rawDescription.trim()) ||
      (!shouldUseModifiedAdContent(rawLead) && typeof rawLead.notes === "string"
        ? rawLead.notes.trim()
        : "");
    if (fallbackOrigDesc) {
      cloned.originalDescription = fallbackOrigDesc;
      if (cloned.crmData && typeof cloned.crmData === "object") {
        cloned.crmData.descriere = {
          ...(cloned.crmData.descriere && typeof cloned.crmData.descriere === "object"
            ? cloned.crmData.descriere
            : {}),
          continut: fallbackOrigDesc,
        };
      }
      if (typeof cloned.markdownMarketing === "string" || cloned.descriptionManuallyEdited === true) {
        cloned.markdownMarketing = fallbackOrigDesc;
      }
      if (
        cloned.presentationSections?.introducere &&
        typeof cloned.presentationSections.introducere === "object"
      ) {
        cloned.presentationSections.introducere = {
          ...cloned.presentationSections.introducere,
          summary: fallbackOrigDesc,
        };
      }
      if (typeof cloned.summary === "string") {
        cloned.summary = fallbackOrigDesc.slice(0, 300);
      }
    }
    // Keep crmData.imagini synchronized with the explicit sanitized gallery so deleted photos
    // or raw data: URLs never linger in public_shares snapshots.
    if (cloned.crmData && typeof cloned.crmData === "object" && cloned.crmData.imagini && typeof cloned.crmData.imagini === "object") {
      const categories = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;
      const hasExplicitImages = Array.isArray(rawLead.images);
      const allowedIds = hasExplicitImages
        ? new Set(
            rawLead.images
              .map((item: unknown) => normalizeStoredImageUrl(item))
              .filter((u: string) => Boolean(u && !u.startsWith("data:") && !u.startsWith("blob:")))
              .map((u: string) => getImageIdentityKey(u))
              .filter(Boolean)
          )
        : null;

      for (const cat of categories) {
        const list = cloned.crmData.imagini[cat];
        if (!Array.isArray(list)) continue;
        cloned.crmData.imagini[cat] = list
          .map((item: any) => {
            const rawUrl = typeof item === "string" ? item : item?.original;
            const norm = normalizeStoredImageUrl(rawUrl);
            if (!norm || norm.startsWith("data:") || norm.startsWith("blob:")) return null;
            if (allowedIds !== null && !allowedIds.has(getImageIdentityKey(norm))) return null;
            return typeof item === "string" ? norm : { ...item, original: norm };
          })
          .filter(Boolean);
      }
    }
  }

  if (Object.keys(cloned).length === 0) return undefined;
  return stripUndefinedDeep(cloned);
}

function toIsoString(raw: any): string {
  if (!raw) return new Date().toISOString();
  if (typeof raw === "string") return raw.slice(0, 64);
  if (typeof raw?.toDate === "function") {
    try {
      return raw.toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (raw instanceof Date) return raw.toISOString();
  if (typeof raw === "number") return new Date(raw).toISOString();
  return new Date().toISOString();
}

export function buildPublicShareDocId(
  shareCode: string,
  entityKind: ShareEntityKind,
  tenantId?: string | null,
  options?: { isGlobalUnprocessed?: boolean }
): string {
  const cleanCode = String(shareCode || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  if (!cleanCode) return "";

  const isGlobal =
    options?.isGlobalUnprocessed !== undefined
      ? options.isGlobalUnprocessed
      : entityKind === "lead" && isDailyLeadId(cleanCode);

  if (isGlobal) {
    return `global__${cleanCode}`.slice(0, 128);
  }

  const cleanTenant = String(tenantId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
  const prefix = cleanTenant || "global";
  return `${prefix}__${cleanCode}`.slice(0, 128);
}

const FINGERPRINT_STORAGE_KEY = "brokr_public_share_fingerprints_v1";
const MAX_STORED_FINGERPRINTS = 1500;
const publishedFingerprintCache = new Map<string, string>();
let fingerprintsHydratedFromStorage = false;

function hydrateFingerprintCacheFromStorage(): void {
  if (fingerprintsHydratedFromStorage) return;
  fingerprintsHydratedFromStorage = true;
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(FINGERPRINT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof k === "string" && typeof v === "string") {
          publishedFingerprintCache.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage read errors (private browsing / quota)
  }
}

function persistFingerprintCacheToStorage(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    while (publishedFingerprintCache.size > MAX_STORED_FINGERPRINTS) {
      const oldestKey = publishedFingerprintCache.keys().next().value;
      if (!oldestKey) break;
      publishedFingerprintCache.delete(oldestKey);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of publishedFingerprintCache.entries()) {
      obj[k] = v;
    }
    window.localStorage.setItem(FINGERPRINT_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage write errors
  }
}

const PREWARM_DEBOUNCE_MS = 15 * 60 * 1000; // 15 min per shareCode in browser session
const lastPrewarmAtByKey = new Map<string, number>();

async function notifyServerPublicShareCacheInvalidation(
  ids: Array<string | undefined>,
  prewarm?: { shareCode?: string; warmImages?: string[] }
): Promise<void> {
  if (typeof window === "undefined" || typeof fetch !== "function" || !auth.currentUser) return;
  const cleanIds = Array.from(
    new Set(ids.map((v) => String(v || "").trim()).filter((v) => v.length > 0))
  );
  if (cleanIds.length === 0) return;
  const warmImages = (prewarm?.warmImages || []).slice(0, 5);
  try {
    const token = await auth.currentUser.getIdToken();
    if (!token) return;
    await fetch("/api/crm/public-cache/invalidate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ids: cleanIds,
        shareCode: prewarm?.shareCode || cleanIds[0],
        warmImages,
      }),
    });
    if (prewarm?.shareCode && warmImages.length > 0) {
      lastPrewarmAtByKey.set(prewarm.shareCode.toUpperCase(), Date.now());
    }
  } catch {
    // Best-effort cache bust
  }
}

async function triggerServerPublicSharePrewarm(
  shareCode: string,
  warmImages: string[]
): Promise<void> {
  if (
    typeof window === "undefined" ||
    typeof fetch !== "function" ||
    !auth.currentUser ||
    !shareCode ||
    warmImages.length === 0
  ) {
    return;
  }
  const key = shareCode.toUpperCase();
  const lastAt = lastPrewarmAtByKey.get(key) || 0;
  if (Date.now() - lastAt < PREWARM_DEBOUNCE_MS) return;
  lastPrewarmAtByKey.set(key, Date.now());
  try {
    const token = await auth.currentUser.getIdToken();
    if (!token) return;
    await fetch("/api/crm/public-cache/prewarm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        shareCode: key,
        images: warmImages.slice(0, 5),
      }),
    });
  } catch {
    // Best-effort pre-warm
  }
}

/**
 * Publishes a strictly sanitized, PII-free public share snapshot to Firestore `public_shares/{shareId}`.
 * This guarantees `/share/L32`, `/share/P12`, `/share/C12` resolve reliably on any host/server
 * without exposing owner PII or requiring server-side Firebase Admin credentials.
 */
export async function publishPublicShareSnapshot(
  lead: Partial<Lead> | null | undefined,
  options?: { tenantId?: string | null; force?: boolean; skipServerInvalidate?: boolean }
): Promise<boolean> {
  if (!lead || !auth.currentUser) return false;
  // Never overwrite an existing full public_shares snapshot with a slim summary projection
  // that intentionally omits `images[]` and `extractedData`.
  if (isSummaryLeadRecord(lead)) return false;

  hydrateFingerprintCacheFromStorage();

  const shareCode = resolveShareCode(lead);
  if (!shareCode || !/^[a-zA-Z0-9_-]{1,64}$/.test(shareCode)) {
    return false;
  }

  const entityKind = detectShareEntityKind(lead);
  const isGlobalUnprocessed = isUnprocessedPublicLead(lead);
  const effectiveTenantId = isGlobalUnprocessed
    ? null
    : String(options?.tenantId || (lead as any)?.tenantId || getActiveCrmTenantId() || "").trim() ||
      null;
  const docId = buildPublicShareDocId(shareCode, entityKind, effectiveTenantId, {
    isGlobalUnprocessed,
  });
  if (!docId || !/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) {
    return false;
  }

  const title =
    clampStr(
      resolvePublicDisplayTitle(lead, "") ||
        lead.title ||
        lead.extractedData?.crmData?.descriere?.titlu ||
        `Proprietate #${shareCode}`,
      500
    ) || `Proprietate #${shareCode}`;
  const isShareableImageUrl = (u: string): boolean =>
    Boolean(u && !u.startsWith("data:") && !u.startsWith("blob:") && u.length <= 2048);

  const sanitizedImages: string[] | undefined = Array.isArray(lead.images)
    ? Array.from(
        new Map(
          lead.images
            .map((item) => normalizeStoredImageUrl(item))
            .filter(isShareableImageUrl)
            .map((u) => [getImageIdentityKey(u) || u, u] as const)
        ).values()
      ).slice(0, 100)
    : undefined;

  const orderedPublicImages = extractOrderedPublicImageUrls(lead)
    .map((u) => normalizeStoredImageUrl(u))
    .filter(isShareableImageUrl);

  const rawCoverCandidate = normalizeStoredImageUrl(lead.coverImage);
  const effectiveCoverImage =
    sanitizedImages !== undefined
      ? sanitizedImages.length === 0
        ? ""
        : isShareableImageUrl(rawCoverCandidate) &&
            sanitizedImages.some((u) => getImageIdentityKey(u) === getImageIdentityKey(rawCoverCandidate))
          ? rawCoverCandidate
          : sanitizedImages[0] || ""
      : isShareableImageUrl(rawCoverCandidate)
        ? rawCoverCandidate
        : orderedPublicImages[0] || "";

  const resolvedDesc = resolvePublicDisplayDescription(lead, "");
  const updatedAt = toIsoString(lead.updatedAt);

  const gallerySignature =
    sanitizedImages !== undefined
      ? sanitizedImages.join(",")
      : orderedPublicImages.join(",");
  const descSignature = `${resolvedDesc.slice(0, 240)}|${resolvedDesc.slice(-120)}|${resolvedDesc.length}`;
  let sectionsSignature = "";
  try {
    const pres = (lead.extractedData as any)?.presentationSections;
    if (pres && typeof pres === "object") {
      sectionsSignature = JSON.stringify(pres).slice(0, 6000);
    }
  } catch {
    sectionsSignature = "";
  }
  const rawLoc = (lead.extractedData as any)?.crmData?.detaliiGenerale?.localizare || {};
  const locationPublishMode = normalizeLocationPublishMode(
    lead.locationPublishMode ??
      lead.criteriiFormular?.locationPublishMode ??
      rawLoc?.publicareLocalizare ??
      rawLoc?.locationPublishMode
  );
  const rawLat = Number(
    lead.lat ?? lead.latitude ?? lead.criteriiFormular?.latitude ?? rawLoc?.lat ?? rawLoc?.latitude
  );
  const rawLng = Number(
    lead.lng ?? lead.longitude ?? lead.criteriiFormular?.longitude ?? rawLoc?.lng ?? rawLoc?.longitude
  );
  const rawApproxLat = Number(
    lead.approxLat ?? lead.criteriiFormular?.approxLatitude ?? rawLoc?.approxLat
  );
  const rawApproxLng = Number(
    lead.approxLng ?? lead.criteriiFormular?.approxLongitude ?? rawLoc?.approxLng
  );
  const rawApproxRadius = Number(
    lead.approxRadius ?? lead.criteriiFormular?.approxRadius ?? rawLoc?.approxRadius
  );
  const publishableLoc = resolvePublishableLocation({
    lat: Number.isFinite(rawLat) ? rawLat : null,
    lng: Number.isFinite(rawLng) ? rawLng : null,
    approxLat: Number.isFinite(rawApproxLat) ? rawApproxLat : null,
    approxLng: Number.isFinite(rawApproxLng) ? rawApproxLng : null,
    approxRadius: Number.isFinite(rawApproxRadius) ? rawApproxRadius : null,
    mode: locationPublishMode,
    seed: lead.propertyId || lead.id || shareCode,
  });

  const sanitizedExtractedData = sanitizeExtractedDataForPublicShare(lead.extractedData, lead);
  let criteriaSignature = "";
  try {
    const publicCf = sanitizedExtractedData?.crmData?.criteriiFormular;
    if (publicCf && typeof publicCf === "object") {
      criteriaSignature = JSON.stringify(publicCf).slice(0, 6000);
    }
  } catch {
    criteriaSignature = "";
  }

  const sanitizedMapEditorData = sanitizePublicMapEditorOverlayData(
    sanitizedExtractedData?.mapEditorPublicData
  );
  const mapEditorSig = sanitizedMapEditorData
    ? `1|${sanitizedMapEditorData.importedAt}|${sanitizedMapEditorData.transport.length}|${sanitizedMapEditorData.cartier.length}`
    : "0";

  const fingerprint = `${docId}|${title}|${effectiveCoverImage}|${gallerySignature}|${descSignature}|${lead.price || ""}|${lead.zone || ""}|${locationPublishMode}|${publishableLoc.lat ?? ""}|${publishableLoc.lng ?? ""}|${publishableLoc.approximateRadiusMeters ?? ""}|${mapEditorSig}|${lead.transactionType || ""}|${lead.categoria || ""}|${lead.mobilare || ""}|${lead.parcare || ""}|${lead.sursaIncalzire || ""}|${lead.modIncalzire || ""}|${lead.agent || ""}|${lead.agentCode || ""}|${lead.status || ""}|${updatedAt}|${sectionsSignature}|${criteriaSignature}`;
  const warmImages = (sanitizedImages ?? orderedPublicImages).slice(0, 5);
  if (!options?.force && publishedFingerprintCache.get(docId) === fingerprint) {
    // Even if snapshot content didn't change (e.g., agent clicked Copy Share Link),
    // ensure the 5 mosaic WebP variants are pre-warmed on the server (debounced 15m).
    if (!options?.skipServerInvalidate && warmImages.length > 0) {
      void triggerServerPublicSharePrewarm(shareCode, warmImages);
    }
    return true;
  }

  let approxH3Cluster: { h3CenterCell: string; h3KRings: number } | undefined;
  if (
    locationPublishMode === "approximate" &&
    typeof publishableLoc.lat === "number" &&
    typeof publishableLoc.lng === "number"
  ) {
    try {
      const { buildPublicH3PrivacyCluster } = await importWithRetry(
        () => import("../core/geo/utl_h3-engine"),
        { reloadOnStale: false }
      );
      const cluster = buildPublicH3PrivacyCluster(
        publishableLoc.lat,
        publishableLoc.lng,
        publishableLoc.approximateRadiusMeters ?? 260
      );
      approxH3Cluster = {
        h3CenterCell: cluster.centerCell,
        h3KRings: cluster.kRings,
      };
    } catch {
      // Non-fatal fallback: client public map can also derive from approx lat/lng
    }
  }

  // For `none` (neighborhood-only) mode, compute a privacy-safe neighborhood centroid
  // (NEVER exact property coordinates!) so the public map can center on the neighborhood.
  let safeNeighborhoodCenter: { lat: number; lng: number } | undefined;
  if (locationPublishMode === "none") {
    if (sanitizedMapEditorData?.neighborhoodCenter) {
      safeNeighborhoodCenter = sanitizedMapEditorData.neighborhoodCenter;
    } else {
      const cityName =
        String(
          lead.propertyCity ||
            (lead as any).city ||
            lead.criteriiFormular?.propertyCity ||
            rawLoc?.oras ||
            ""
        ).trim() || "București";
      const zoneCandidate =
        String(
          (Array.isArray(lead.criteriiFormular?.zoneList) && lead.criteriiFormular.zoneList[0]) ||
            lead.criteriiFormular?.zona ||
            lead.zone ||
            ""
        )
          .split(",")[0]
          ?.trim() || "";
      if (zoneCandidate && auth.currentUser) {
        try {
          const { geocodeOsmAddress } = await import("../utils/osmMapsClient");
          const nbGeo = await geocodeOsmAddress(`${zoneCandidate}, ${cityName}, România`);
          if (nbGeo && Number.isFinite(nbGeo.lat) && Number.isFinite(nbGeo.lng)) {
            safeNeighborhoodCenter = {
              lat: Number(nbGeo.lat.toFixed(6)),
              lng: Number(nbGeo.lng.toFixed(6)),
            };
          }
        } catch {
          // Fallback to city center below
        }
      }
      if (!safeNeighborhoodCenter && (zoneCandidate || cityName)) {
        safeNeighborhoodCenter = getCityCenterCoords(cityName);
      }
    }
  }

  const payload = stripUndefinedDeep({
    shareCode: shareCode.toUpperCase(),
    entityKind,
    tenantId: isGlobalUnprocessed ? undefined : clampStr(effectiveTenantId, 128),
    propertyId: clampStr(lead.propertyId || shareCode, 64),
    sourceDocId: clampStr(lead.id, 128),
    title,
    zone: clampStr(lead.zone, 200),
    locationPublishMode,
    publicLocation:
      locationPublishMode === "none"
        ? {
            mode: "none",
            ...(safeNeighborhoodCenter
              ? { lat: safeNeighborhoodCenter.lat, lng: safeNeighborhoodCenter.lng }
              : {}),
          }
        : {
            mode: locationPublishMode,
            ...(typeof publishableLoc.lat === "number" ? { lat: publishableLoc.lat } : {}),
            ...(typeof publishableLoc.lng === "number" ? { lng: publishableLoc.lng } : {}),
            ...(publishableLoc.approximateRadiusMeters
              ? { radiusMeters: publishableLoc.approximateRadiusMeters }
              : locationPublishMode === "exact"
                ? { radiusMeters: clampApproximateRadius(Number.isFinite(rawApproxRadius) ? rawApproxRadius : null) }
                : {}),
            ...(approxH3Cluster ? approxH3Cluster : {}),
            ...(locationPublishMode === "exact"
              ? {
                  strada: clampStr(lead.strada || lead.criteriiFormular?.strada || rawLoc?.strada, 160),
                  numar: clampStr(lead.numar || lead.criteriiFormular?.numar || rawLoc?.numar, 40),
                }
              : {}),
          },
    price: clampStr(lead.price, 100),
    transactionType: clampStr(lead.transactionType, 64),
    categoria: clampStr(lead.categoria, 100),
    status: clampStr(lead.status, 64),
    leadType: clampStr(lead.leadType, 64),
    mobilare: clampStr(lead.mobilare, 200),
    parcare: clampStr(lead.parcare, 200),
    sursaIncalzire: clampStr(lead.sursaIncalzire, 200),
    modIncalzire: clampStr(lead.modIncalzire, 200),
    coverImage: effectiveCoverImage.slice(0, 2048),
    images: sanitizedImages ?? orderedPublicImages.slice(0, 100),
    extractedData: sanitizedExtractedData,
    author: clampStr(lead.author, 200),
    agent: clampStr(lead.agent, 200),
    agentCode: clampStr(lead.agentCode, 64),
    isPublicSnapshot: true,
    createdAt: toIsoString(lead.createdAt),
    updatedAt,
  });

  try {
    // Write complete sanitized snapshot without `{ merge: true }` so deleted photos
    // and cleared `coverImage` values overwrite stale Firestore fields cleanly.
    await setDoc(doc(db, PUBLIC_SHARES_COLLECTION, docId), payload);
    recordClientFirestoreOps({ writes: 1 });
    publishedFingerprintCache.set(docId, fingerprint);

    // If a legacy `global__<CODE>` shadow snapshot exists for this exact agency-processed record
    // (e.g. written before tenant scoping took effect), mirror-update it so no root/fallback lookup
    // or older instance can ever serve a stale processed title with `<tag>` placeholders.
    const legacyGlobalDocId = buildPublicShareDocId(shareCode, "lead", null, {
      isGlobalUnprocessed: true,
    });
    if (
      !isGlobalUnprocessed &&
      legacyGlobalDocId &&
      legacyGlobalDocId !== docId &&
      (options?.force || publishedFingerprintCache.get(legacyGlobalDocId) !== fingerprint)
    ) {
      try {
        const legacyRef = doc(db, PUBLIC_SHARES_COLLECTION, legacyGlobalDocId);
        const legacySnap = await getDoc(legacyRef);
        recordClientFirestoreOps({ reads: 1 });
        if (legacySnap.exists()) {
          const legacyData = legacySnap.data() as Record<string, any> | undefined;
          const legacySourceId = String(legacyData?.sourceDocId || "").trim();
          const currentSourceId = String(lead.id || "").trim();
          const legacyTenantId = String(legacyData?.tenantId || "").trim();
          const sameRecord =
            (legacySourceId && currentSourceId && legacySourceId === currentSourceId) ||
            (!legacyTenantId && !legacySourceId) ||
            (effectiveTenantId && legacyTenantId === effectiveTenantId);
          if (sameRecord) {
            await setDoc(legacyRef, payload);
            recordClientFirestoreOps({ writes: 1 });
            publishedFingerprintCache.set(legacyGlobalDocId, fingerprint);
          }
        }
      } catch {
        // Non-fatal: canonical tenant-scoped public_shares snapshot already succeeded
      }
    }

    persistFingerprintCacheToStorage();
    if (!options?.skipServerInvalidate) {
      const invalidatePromise = notifyServerPublicShareCacheInvalidation(
        [shareCode, lead.id, lead.propertyId, lead.sourcePropertyId, lead.sharedLeadId],
        { shareCode, warmImages }
      );
      if (options?.force) {
        await invalidatePromise;
      } else {
        void invalidatePromise;
      }
    }
    return true;
  } catch (err) {
    console.warn(`[publicShareService] Failed to publish public share snapshot ${docId}:`, err);
    return false;
  }
}

/**
 * Deletes the public share snapshot for a removed lead/cerere/property and erases
 * strictly that single entity's server-side caches so deleted listings never linger on `/share/:id`.
 */
export async function deletePublicShareSnapshot(
  lead: Partial<Lead> | null | undefined,
  options?: { tenantId?: string | null }
): Promise<void> {
  if (!lead || !auth.currentUser) return;
  hydrateFingerprintCacheFromStorage();

  const shareCode = resolveShareCode(lead);
  const entityKind = detectShareEntityKind(lead);
  const isGlobalUnprocessed = isUnprocessedPublicLead(lead);
  const candidateDocIds = new Set<string>();
  if (shareCode && /^[a-zA-Z0-9_-]{1,64}$/.test(shareCode)) {
    const primary = buildPublicShareDocId(shareCode, entityKind, options?.tenantId, {
      isGlobalUnprocessed,
    });
    if (primary) candidateDocIds.add(primary);
    const globalDoc = buildPublicShareDocId(shareCode, "lead", null, {
      isGlobalUnprocessed: true,
    });
    if (globalDoc) candidateDocIds.add(globalDoc);
  }

  for (const docId of candidateDocIds) {
    publishedFingerprintCache.delete(docId);
    try {
      await deleteDoc(doc(db, PUBLIC_SHARES_COLLECTION, docId));
      recordClientFirestoreOps({ deletes: 1 });
    } catch {
      // Best-effort cleanup (doc may not exist or rules may only allow owner tenant)
    }
  }
  persistFingerprintCacheToStorage();

  await notifyServerPublicShareCacheInvalidation([
    shareCode,
    lead.id,
    lead.propertyId,
    lead.sourcePropertyId,
  ]);
}

let batchSyncInFlight = false;

/**
 * Lazily ensures loaded shared leads (like L32) have a sanitized `public_shares/global__L32`
 * snapshot published in Firestore so public links work immediately without requiring a manual click first.
 */
export async function syncPublicShareSnapshotsBatch(
  leads: Array<Partial<Lead>>,
  options?: { tenantId?: string | null; maxPerRun?: number }
): Promise<void> {
  if (!auth.currentUser || batchSyncInFlight || !Array.isArray(leads) || leads.length === 0) {
    return;
  }
  hydrateFingerprintCacheFromStorage();
  batchSyncInFlight = true;
  try {
    const maxCount = options?.maxPerRun ?? 40;
    let processed = 0;
    for (const lead of leads) {
      if (processed >= maxCount) break;
      if (isSummaryLeadRecord(lead)) continue;
      const code = resolveShareCode(lead);
      if (!code || !/^[a-zA-Z0-9_-]{1,64}$/.test(code)) continue;
      const entityKind = detectShareEntityKind(lead);
      const isGlobalUnprocessed = isUnprocessedPublicLead(lead);
      const docId = buildPublicShareDocId(code, entityKind, options?.tenantId, {
        isGlobalUnprocessed,
      });
      if (!docId || publishedFingerprintCache.has(docId)) continue;
      await publishPublicShareSnapshot(lead, {
        tenantId: options?.tenantId,
        skipServerInvalidate: true,
      });
      processed++;
    }
  } finally {
    batchSyncInFlight = false;
  }
}
