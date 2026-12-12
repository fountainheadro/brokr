import { isPermanentLeadOrPropertyId } from "../../utils/leadIdUtils";

export const CANONICAL_SCHEMA_VERSION = 2;

export type CanonicalLeadOrigin =
  | "global_pool_import"
  | "agency_url_import"
  | "agency_manual"
  | "lead_conversion";

export type CanonicalDetachReason =
  | "field_edit"
  | "media_edit"
  | "stage_progression"
  | "crm_link"
  | "manual_fork";

export type GlobalPoolStatus = "active" | "archived";

export interface DetachDecision {
  detach: boolean;
  reason?: CanonicalDetachReason;
  touchedFields?: string[];
}

/**
 * Top-level fields whose modification on an unedited 1:1 Global Pool pointer
 * MUST trigger Copy-on-Write (fork into a standalone agency-private document).
 */
const DETACH_TRIGGER_TOP_KEYS = new Set<string>([
  "title",
  "description",
  "price",
  "zone",
  "zoneList",
  "ownerName",
  "ownerPhone",
  "transactionType",
  "categoria",
  "buildingType",
  "url",
  "rooms",
  "baths",
  "selectedRooms",
  "selectedBaths",
  "floor",
  "selectedFloors",
  "totalFloors",
  "compartimentare",
  "usefulArea",
  "constructionYear",
  "mobilare",
  "utilare",
  "parcare",
  "tipParcare",
  "numarLocuriParcare",
  "sursaIncalzire",
  "modIncalzire",
  "stareInterior",
  "lift",
  "gradina",
  "balcoaneTeraseLogii",
  "utilitati",
  "serviciiImobil",
  "requirements",
  "criteriiFormular",
  "extractedData",
  "canonicalSpecs",
  "portalExtensions",
  "minBudget",
  "maxBudget",
  "modalitateAchizitie",
  "tipAchizitieAcceptat",
  "cetatenie",
  "animal",
  "terenCategorie",
  "terenClasificare",
  "comercialCategorie",
  "suprafataUtilaMin",
  "suprafataUtilaMax",
  "suprafataConstruitaMin",
  "suprafataConstruitaMax",
  "suprafataCurteMin",
  "suprafataCurteMax",
  "suprafataTerenMin",
  "suprafataTerenMax",
  "frontStradal",
  "anConstructieMin",
  "anConstructieMax",
  "casaSubsol",
  "casaDemisol",
  "casaParter",
  "casaEtajePesteParter",
]);

const MEDIA_TRIGGER_TOP_KEYS = new Set<string>(["images", "coverImage"]);

const CRM_LINK_TRIGGER_KEYS = new Set<string>([
  "notes",
  "memoPrivat",
  "notePrivate",
  "contactId",
  "contactCode",
  "linkedContactIds",
  "convertedCerereId",
  "agent",
  "agentUid",
  "agentCode",
]);

/**
 * Pipeline statuses representing active agency work beyond initial "Disponibile" intake.
 * Note: "Sterse" is an agency-local soft-delete tombstone and does NOT require bloating
 * the deleted pointer with duplicated global images.
 */
const ACTIVE_PIPELINE_STAGE_STATUSES = new Set<string>([
  "Prospectare",
  "Portofoliu",
  "Antecontract",
  "Vizionare",
  "Convertite",
  "Pierdute",
  "Arhivate",
  "Arhiva",
  "In Lucru",
  "În lucru",
  "Calificat",
  "Selectate",
  "In progres",
  "În progres",
  "Finalizat",
]);

function cleanNonEmptyString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function deepCloneSafe<T>(obj: T): T {
  if (obj === null || obj === undefined || typeof obj !== "object") return obj;
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch {
    return Array.isArray(obj) ? ([...obj] as unknown as T) : ({ ...obj } as T);
  }
}

/**
 * Normalizes any external listing URL into a deterministic deduplication key.
 * Strips protocol casing, leading `www.`, hash fragments, tracking query params,
 * and trailing slashes so edited/forked copies and private imports match cleanly.
 */
export function normalizeCanonicalSourceUrl(rawUrl: unknown): string {
  const raw = cleanNonEmptyString(rawUrl);
  if (!raw) return "";
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const port = parsed.port ? `:${parsed.port}` : "";
    const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, "");
    return `https://${host}${port}${pathname}`;
  } catch {
    return withProto
      .split("#")[0]
      .split("?")[0]
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/www\./, "https://")
      .replace(/\/+$/, "");
  }
}

export function extractCanonicalOlxSlug(rawUrl: unknown): string {
  const raw = cleanNonEmptyString(rawUrl);
  if (!raw) return "";
  const match = raw.match(/-ID([A-Za-z0-9]+)\.html/i);
  return match ? match[1].toLowerCase() : "";
}

/**
 * Returns true if the media URL belongs to a tenant-private storage path
 * (`/api/media/object/tenants/{tenantId}/...` or `tenants/{tenantId}/...`),
 * and false for shared/external proxy URLs so agency deletion NEVER removes global media.
 */
export function isTenantPrivateMediaUrl(url: unknown, tenantId?: string | null): boolean {
  const s = cleanNonEmptyString(url);
  if (!s) return false;
  if (tenantId) {
    const safeTenant = tenantId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|/)tenants/${safeTenant}/`, "i").test(s);
  }
  return /(?:^|\/)tenants\/[a-zA-Z0-9_.-]+\//i.test(s);
}

/**
 * Returns true if the URL references shared global or external proxied media
 * that MUST NOT be deleted or mutated when an agency edits or deletes its local copy.
 */
export function isSharedOrExternalMediaUrl(url: unknown): boolean {
  const s = cleanNonEmptyString(url);
  if (!s) return false;
  if (s.includes("/api/proxy-image")) return true;
  if (/^https?:\/\//i.test(s) && !isTenantPrivateMediaUrl(s)) return true;
  return false;
}

/**
 * Resolves the single authoritative title across all 3 legacy shapes:
 * top-level `title`, `extractedData.crmData.descriere.titlu`, `extractedData.originalTitle`,
 * `extractedData.presentationSections.introducere.titlu`, and `criteriiFormular.propertyTitle`.
 */
export function resolveCanonicalTitle(doc: Record<string, any>): string {
  return (
    cleanNonEmptyString(doc?.title) ||
    cleanNonEmptyString(doc?.extractedData?.crmData?.descriere?.titlu) ||
    cleanNonEmptyString(doc?.extractedData?.originalTitle) ||
    cleanNonEmptyString(doc?.extractedData?.presentationSections?.introducere?.titlu) ||
    cleanNonEmptyString(doc?.criteriiFormular?.propertyTitle) ||
    ""
  );
}

/**
 * Resolves the single authoritative marketing/property description across all 3 legacy shapes.
 * Never pulls private internal `notes`, `memoPrivat`, or `notePrivate`.
 */
export function resolveCanonicalDescription(doc: Record<string, any>): string {
  const candidates = [
    doc?.description,
    doc?.extractedData?.crmData?.descriere?.continut,
    doc?.extractedData?.markdownMarketing,
    doc?.extractedData?.originalDescription,
    doc?.extractedData?.presentationSections?.introducere?.summary,
    doc?.criteriiFormular?.requirements,
    doc?.requirements,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c;
    }
  }
  return "";
}

/**
 * Infers the canonical provenance origin of a tenant lead/property/cerere.
 */
export function resolveCanonicalOrigin(doc: Record<string, any>): CanonicalLeadOrigin {
  const explicit = cleanNonEmptyString(doc?.origin);
  if (
    explicit === "global_pool_import" ||
    explicit === "agency_url_import" ||
    explicit === "agency_manual" ||
    explicit === "lead_conversion"
  ) {
    return explicit;
  }
  if (doc?.sourceGlobalId || doc?.sharedLeadId || doc?.source === "agency_market_import") {
    return "global_pool_import";
  }
  if (doc?.sourceLeadId || doc?.convertedFromLeadId) {
    return "lead_conversion";
  }
  if (cleanNonEmptyString(doc?.url)) {
    return "agency_url_import";
  }
  return "agency_manual";
}

/**
 * Returns true if the record is currently an unedited 1:1 pointer to a Global Pool property.
 * Legacy agency documents (without `isDetached`) default to `true` (standalone/detached).
 */
export function isUneditedGlobalPointer(doc: Record<string, any> | null | undefined): boolean {
  if (!doc || typeof doc !== "object") return false;
  return doc.isDetached === false && Boolean(doc.sourceGlobalId || doc.sharedLeadId);
}

/**
 * Evaluates whether applying `patch` onto `currentDoc` must trigger Copy-on-Write
 * (materializing an unedited 1:1 Global Pool pointer into a standalone private agency copy).
 */
export function shouldDetachAgencyRecord(
  currentDoc: Record<string, any> | null | undefined,
  patch: Record<string, any> | null | undefined
): DetachDecision {
  if (!currentDoc || !patch || typeof patch !== "object") {
    return { detach: false };
  }

  // Already detached or not a global pointer -> no fork needed
  if (!isUneditedGlobalPointer(currentDoc)) {
    return { detach: false };
  }

  const patchKeys = Object.keys(patch).filter((k) => patch[k] !== undefined);
  if (patchKeys.length === 0) {
    return { detach: false };
  }

  const touchedMedia: string[] = [];
  const touchedFields: string[] = [];
  const touchedLinks: string[] = [];
  let stageProgressed = false;

  for (const key of patchKeys) {
    if (key === "isDetached" && patch[key] === true) {
      return { detach: true, reason: "manual_fork", touchedFields: ["isDetached"] };
    }

    if (key === "status") {
      const nextStatus = cleanNonEmptyString(patch.status);
      const prevStatus = cleanNonEmptyString(currentDoc.status);
      if (
        nextStatus &&
        nextStatus !== prevStatus &&
        nextStatus !== "Disponibile" &&
        nextStatus !== "Sterse" &&
        ACTIVE_PIPELINE_STAGE_STATUSES.has(nextStatus)
      ) {
        stageProgressed = true;
      }
      continue;
    }

    if (MEDIA_TRIGGER_TOP_KEYS.has(key) || key.startsWith("extractedData.crmData.imagini")) {
      touchedMedia.push(key);
      continue;
    }

    if (
      DETACH_TRIGGER_TOP_KEYS.has(key) ||
      key.startsWith("extractedData.") ||
      key.startsWith("criteriiFormular.") ||
      key.startsWith("canonicalSpecs.")
    ) {
      // Ignore pure no-op identical writes on scalar fields
      if (!key.includes(".") && patch[key] === currentDoc[key]) {
        continue;
      }
      touchedFields.push(key);
      continue;
    }

    if (CRM_LINK_TRIGGER_KEYS.has(key)) {
      const val = patch[key];
      const hasMeaningfulValue =
        Array.isArray(val) ? val.length > 0 : cleanNonEmptyString(val).length > 0;
      if (hasMeaningfulValue && val !== currentDoc[key]) {
        touchedLinks.push(key);
      }
    }
  }

  if (touchedMedia.length > 0) {
    return { detach: true, reason: "media_edit", touchedFields: touchedMedia };
  }
  if (touchedFields.length > 0) {
    return { detach: true, reason: "field_edit", touchedFields };
  }
  if (stageProgressed) {
    return { detach: true, reason: "stage_progression", touchedFields: ["status"] };
  }
  if (touchedLinks.length > 0) {
    return { detach: true, reason: "crm_link", touchedFields: touchedLinks };
  }

  return { detach: false };
}

/**
 * Unifies the 3 overlapping Lead/Property shapes into ONE clean canonical write payload:
 * - Guarantees `title` and `description` are single-source-of-truth (zero 3-way drift).
 * - Strips redundant storage duplicates:
 *   - removes duplicated `extractedData.crmData.criteriiFormular` (stored once at top-level `criteriiFormular`)
 *   - removes duplicated `extractedData.originalDescription` / `extractedData.markdownMarketing` when equal to canonical `description`
 *   - removes duplicated `introducere.titlu` / `introducere.summary` / `tranzactie["Preț"]` inside `presentationSections` while preserving custom sections (`pret_conditii`, `acte`, etc.)
 *   - removes transient runtime flags (`_globalHydrated`)
 * - Computes `normalizedSourceUrl`, `canonicalVersion: 2`, `origin`, and `isDetached`.
 */
export function normalizeCanonicalLeadForWrite<T extends Record<string, any>>(
  rawDoc: T,
  options?: {
    isGlobalPool?: boolean;
    preservePointerMode?: boolean;
  }
): T {
  const doc: Record<string, any> = deepCloneSafe(rawDoc || {});
  delete doc._globalHydrated;

  const isGlobalPool = Boolean(options?.isGlobalPool || doc.isSharedLead === true);
  const normUrl = normalizeCanonicalSourceUrl(doc.url || doc.normalizedSourceUrl);
  if (normUrl) {
    doc.normalizedSourceUrl = normUrl;
  }

  doc.canonicalVersion = CANONICAL_SCHEMA_VERSION;

  const canonicalTitle = resolveCanonicalTitle(doc);
  const canonicalDescription = resolveCanonicalDescription(doc);

  if (canonicalTitle) {
    doc.title = canonicalTitle;
  }
  if (canonicalDescription) {
    doc.description = canonicalDescription;
  }

  // Merge criterios into ONE top-level `criteriiFormular` and strip duplicate copy from `extractedData.crmData`
  const topCriteria =
    doc.criteriiFormular && typeof doc.criteriiFormular === "object" ? doc.criteriiFormular : null;
  const nestedCriteria =
    doc.extractedData?.crmData?.criteriiFormular &&
    typeof doc.extractedData.crmData.criteriiFormular === "object"
      ? doc.extractedData.crmData.criteriiFormular
      : null;
  if (topCriteria || nestedCriteria) {
    const mergedCriteria: Record<string, any> = {
      ...(nestedCriteria || {}),
      ...(topCriteria || {}),
    };
    if (canonicalTitle) {
      mergedCriteria.propertyTitle = canonicalTitle;
    }
    doc.criteriiFormular = mergedCriteria;
  }

  // Deduplicate `extractedData` without losing any factual/custom field
  if (doc.extractedData && typeof doc.extractedData === "object") {
    const ext: Record<string, any> = { ...doc.extractedData };
    if (ext.crmData && typeof ext.crmData === "object") {
      const nextCrm: Record<string, any> = { ...ext.crmData };
      // Single source: top-level `criteriiFormular` holds the accordion form state
      delete nextCrm.criteriiFormular;

      if (canonicalTitle || canonicalDescription) {
        nextCrm.descriere = {
          ...(nextCrm.descriere && typeof nextCrm.descriere === "object" ? nextCrm.descriere : {}),
          ...(canonicalTitle ? { titlu: canonicalTitle } : {}),
          ...(canonicalDescription ? { continut: canonicalDescription } : {}),
        };
      }
      if (doc.price && typeof doc.price === "string" && nextCrm.pret) {
        nextCrm.pret = {
          ...nextCrm.pret,
          detalii: {
            ...(nextCrm.pret?.detalii || {}),
            pret: doc.price,
          },
        };
      }
      if (doc.zone && typeof doc.zone === "string" && nextCrm.detaliiGenerale) {
        nextCrm.detaliiGenerale = {
          ...nextCrm.detaliiGenerale,
          ...(doc.transactionType ? { tranzactie: doc.transactionType } : {}),
          ...(doc.categoria ? { categoria: doc.categoria } : {}),
          localizare: {
            ...(nextCrm.detaliiGenerale?.localizare || {}),
            zona: doc.zone,
          },
        };
      }
      ext.crmData = nextCrm;
    }

    // Strip redundant duplicate text mirrors when they duplicate canonical `description`/`title`
    if (canonicalTitle && cleanNonEmptyString(ext.originalTitle) === canonicalTitle) {
      delete ext.originalTitle;
    }
    if (canonicalDescription) {
      if (cleanNonEmptyString(ext.originalDescription) === canonicalDescription) {
        delete ext.originalDescription;
      }
      if (cleanNonEmptyString(ext.markdownMarketing) === canonicalDescription) {
        delete ext.markdownMarketing;
      }
    }

    // Strip redundant duplicate mirrors in `presentationSections.introducere` while preserving custom sections
    if (ext.presentationSections && typeof ext.presentationSections === "object") {
      const nextSections: Record<string, any> = { ...ext.presentationSections };
      if (nextSections.introducere && typeof nextSections.introducere === "object") {
        const nextIntro = { ...nextSections.introducere };
        if (canonicalTitle && cleanNonEmptyString(nextIntro.titlu) === canonicalTitle) {
          delete nextIntro.titlu;
        }
        if (canonicalDescription && cleanNonEmptyString(nextIntro.summary) === canonicalDescription) {
          delete nextIntro.summary;
        }
        if (Object.keys(nextIntro).length === 0) {
          delete nextSections.introducere;
        } else {
          nextSections.introducere = nextIntro;
        }
      }
      if (Object.keys(nextSections).length === 0) {
        delete ext.presentationSections;
      } else {
        ext.presentationSections = nextSections;
      }
    }

    doc.extractedData = ext;
  }

  if (isGlobalPool) {
    // Global Pool records MUST remain strictly agency-neutral
    delete doc.tenantId;
    delete doc.tenant_id;
    delete doc.agentUid;
    delete doc.memoPrivat;
    delete doc.notePrivate;
    delete doc.contactId;
    delete doc.contactCode;
    delete doc.linkedContactIds;
    delete doc.isDetached;
    delete doc.detachedAt;
    delete doc.detachedReason;
    delete doc.sourceGlobalId;
    delete doc.sharedLeadId;
    doc.notes = "";
    doc.isSharedLead = true;
    doc.globalStatus = doc.globalStatus === "archived" ? "archived" : "active";
    if (doc.propertyId) {
      const strippedPropId = String(doc.propertyId).trim().replace(/^#+/, "");
      if (isPermanentLeadOrPropertyId(strippedPropId)) {
        // Never store agency-scoped RP/SP/RL/SL/RR/SR IDs inside Global Pool
        delete doc.propertyId;
      }
    }
  } else {
    doc.isSharedLead = false;
    doc.origin = resolveCanonicalOrigin(doc);
    if (doc.sharedLeadId && !doc.sourceGlobalId) {
      doc.sourceGlobalId = doc.sharedLeadId;
    }
    if (doc.sourceGlobalId && !doc.sharedLeadId) {
      doc.sharedLeadId = doc.sourceGlobalId;
    }

    if (options?.preservePointerMode && doc.isDetached === false && doc.sourceGlobalId) {
      // Keep pointer ultra-lightweight: strip duplicated global image array & raw spec bloat
      doc.isDetached = false;
      doc.detachedAt = null;
      doc.detachedReason = null;
      delete doc.images;
      if (doc.extractedData && typeof doc.extractedData === "object") {
        doc.extractedData = {
          isGlobalPointer: true,
          ...(doc.extractedData.automationSource
            ? { automationSource: doc.extractedData.automationSource }
            : {}),
          titleManuallyEdited: Boolean(doc.extractedData.titleManuallyEdited),
          descriptionManuallyEdited: Boolean(doc.extractedData.descriptionManuallyEdited),
        };
      }
    } else {
      // Any agency-created, private URL-imported, or forked document is standalone & detached
      if (doc.isDetached !== false) {
        doc.isDetached = true;
      }
    }
  }

  return doc as T;
}

/**
 * Builds a lightweight 1:1 agency pointer record from a Global Pool property (`platform_shared_leads`).
 * Stores ZERO duplicated photo arrays or heavy extraction blobs inside `tenants/{tenantId}/leads`.
 */
export function buildAgencyPointerFromGlobalLead(params: {
  globalLead: Record<string, any>;
  propertyId: string;
  formattedTitle: string;
  formattedDescription: string;
  automationSource?: Record<string, any> | null;
  transactionType: "Închiriere" | "Vânzare";
  agent: string;
  author: string;
  createdByName: string;
  createdByEmail: string;
  nowIso?: string;
}): Record<string, any> {
  const {
    globalLead,
    propertyId,
    formattedTitle,
    formattedDescription,
    automationSource,
    transactionType,
    agent,
    author,
    createdByName,
    createdByEmail,
  } = params;

  const nowIso = params.nowIso || new Date().toISOString();
  const sharedId = String(globalLead.id || "").trim();
  const sourceUrl = cleanNonEmptyString(globalLead.url);
  const normUrl = normalizeCanonicalSourceUrl(sourceUrl || globalLead.normalizedSourceUrl);
  const coverImage =
    cleanNonEmptyString(globalLead.coverImage) ||
    (Array.isArray(globalLead.images) && typeof globalLead.images[0] === "string"
      ? globalLead.images[0]
      : "") ||
    undefined;

  const pointerDoc: Record<string, any> = {
    canonicalVersion: CANONICAL_SCHEMA_VERSION,
    origin: "global_pool_import" as CanonicalLeadOrigin,
    isDetached: false,
    detachedAt: null,
    detachedReason: null,
    sourceGlobalId: sharedId,
    sharedLeadId: sharedId,
    sourcePropertyId: cleanNonEmptyString(globalLead.propertyId) || undefined,
    propertyId,
    entityKind: "property",
    url: sourceUrl,
    normalizedSourceUrl: normUrl || undefined,
    title: formattedTitle || resolveCanonicalTitle(globalLead) || "Proprietate",
    description: formattedDescription || resolveCanonicalDescription(globalLead),
    zone: cleanNonEmptyString(globalLead.zone) || "București",
    price: cleanNonEmptyString(globalLead.price) || "N/A",
    ownerName: cleanNonEmptyString(globalLead.ownerName) || "Proprietar",
    ownerPhone: cleanNonEmptyString(globalLead.ownerPhone) || "Nespecificat",
    transactionType,
    categoria: cleanNonEmptyString(globalLead.categoria) || "Apartament",
    rooms:
      globalLead.rooms ??
      globalLead.extractedData?.crmData?.caracteristici?.detalii?.camere ??
      undefined,
    usefulArea:
      globalLead.usefulArea ??
      globalLead.extractedData?.crmData?.caracteristici?.suprafete?.suprafataUtila ??
      undefined,
    compartimentare:
      globalLead.compartimentare ??
      globalLead.extractedData?.crmData?.caracteristici?.detalii?.compartimentare ??
      undefined,
    floor:
      globalLead.floor ??
      globalLead.extractedData?.crmData?.caracteristici?.detalii?.etaj ??
      undefined,
    status: "Disponibile",
    leadType: cleanNonEmptyString(globalLead.leadType) || "Proprietar",
    coverImage,
    notes: "",
    isSharedLead: false,
    source: "agency_market_import",
    author,
    agent,
    createdByName,
    createdByEmail,
    extractedData: {
      isGlobalPointer: true,
      ...(automationSource ? { automationSource } : {}),
      titleManuallyEdited: false,
      descriptionManuallyEdited: false,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    lastMovedAt: nowIso,
  };

  return normalizeCanonicalLeadForWrite(pointerDoc, {
    isGlobalPool: false,
    preservePointerMode: true,
  });
}

/**
 * Hydrates a canonical lead/property for UI consumption:
 * 1. If `agencyDoc` is an unedited 1:1 Global Pool pointer (`isDetached === false`) and `globalBase`
 *    is provided, merges read-only Global Pool facts & 1600px images underneath the agency's fields.
 * 2. Deterministically syncs compatibility mirrors (`extractedData.crmData.descriere`,
 *    `extractedData.originalTitle`, `extractedData.markdownMarketing`,
 *    `extractedData.crmData.criteriiFormular`, `presentationSections.introducere`) from the single
 *    canonical fields so every legacy UI view reads 100% consistent data with zero 3-way drift!
 */
export function hydrateCanonicalLead<T extends Record<string, any>>(
  rawDoc: T,
  globalBase?: Record<string, any> | null
): T {
  if (!rawDoc || typeof rawDoc !== "object") return rawDoc;

  const agencyDoc = deepCloneSafe(rawDoc);
  const isPointer = isUneditedGlobalPointer(agencyDoc);
  const hasGlobal = Boolean(globalBase && typeof globalBase === "object");

  let merged: Record<string, any> = agencyDoc;

  if (isPointer && hasGlobal && globalBase) {
    const base = deepCloneSafe(globalBase);
    const agencyExt =
      agencyDoc.extractedData && typeof agencyDoc.extractedData === "object"
        ? agencyDoc.extractedData
        : {};
    const baseExt =
      base.extractedData && typeof base.extractedData === "object" ? base.extractedData : {};

    merged = {
      ...base,
      ...agencyDoc,
      // Explicitly preserve agency identity & isolation boundaries
      id: agencyDoc.id,
      tenantId: agencyDoc.tenantId,
      propertyId: agencyDoc.propertyId,
      isSharedLead: false,
      origin: agencyDoc.origin || "global_pool_import",
      isDetached: false,
      sourceGlobalId: agencyDoc.sourceGlobalId || agencyDoc.sharedLeadId || base.id,
      sharedLeadId: agencyDoc.sharedLeadId || agencyDoc.sourceGlobalId || base.id,
      sourcePropertyId: agencyDoc.sourcePropertyId || base.propertyId,
      normalizedSourceUrl:
        agencyDoc.normalizedSourceUrl ||
        normalizeCanonicalSourceUrl(agencyDoc.url || base.url) ||
        undefined,
      status: agencyDoc.status || "Disponibile",
      notes: agencyDoc.notes ?? "",
      agent: agencyDoc.agent,
      author: agencyDoc.author,
      createdAt: agencyDoc.createdAt,
      updatedAt: agencyDoc.updatedAt,
      lastMovedAt: agencyDoc.lastMovedAt,
      // Inherit read-only 1600px media from Global Pool when agency hasn't overridden images
      images:
        Array.isArray(agencyDoc.images) && agencyDoc.images.length > 0
          ? agencyDoc.images
          : Array.isArray(base.images)
            ? base.images
            : [],
      coverImage:
        agencyDoc.coverImage ||
        base.coverImage ||
        (Array.isArray(base.images) ? base.images[0] : undefined),
      // Merge Global Pool extracted specs with agency overrides
      extractedData: {
        ...baseExt,
        ...agencyExt,
        crmData: {
          ...(baseExt.crmData && typeof baseExt.crmData === "object" ? baseExt.crmData : {}),
          ...(agencyExt.crmData && typeof agencyExt.crmData === "object" ? agencyExt.crmData : {}),
        },
      },
      criteriiFormular:
        agencyDoc.criteriiFormular || base.criteriiFormular || baseExt.crmData?.criteriiFormular,
      _globalHydrated: true,
    };
  }

  // Deterministic read-time compatibility projection (eliminates 3-way drift!)
  const canonicalTitle = resolveCanonicalTitle(merged);
  const canonicalDescription = resolveCanonicalDescription(merged);

  if (canonicalTitle) {
    merged.title = canonicalTitle;
  }
  if (canonicalDescription) {
    merged.description = canonicalDescription;
  }

  if (merged.extractedData && typeof merged.extractedData === "object") {
    const ext = merged.extractedData;
    if (canonicalTitle) {
      ext.originalTitle = canonicalTitle;
    }
    if (canonicalDescription) {
      ext.originalDescription = canonicalDescription;
      ext.markdownMarketing = canonicalDescription;
    }
    if (ext.crmData && typeof ext.crmData === "object") {
      ext.crmData.descriere = {
        ...(ext.crmData.descriere && typeof ext.crmData.descriere === "object"
          ? ext.crmData.descriere
          : {}),
        ...(canonicalTitle ? { titlu: canonicalTitle } : {}),
        ...(canonicalDescription ? { continut: canonicalDescription } : {}),
      };
      if (merged.criteriiFormular && typeof merged.criteriiFormular === "object") {
        ext.crmData.criteriiFormular = { ...merged.criteriiFormular };
      }
      if (merged.price) {
        ext.crmData.pret = {
          ...(ext.crmData.pret || {}),
          detalii: {
            ...(ext.crmData.pret?.detalii || {}),
            pret: merged.price,
          },
        };
      }
    }
    if (ext.presentationSections && typeof ext.presentationSections === "object") {
      if (canonicalTitle || canonicalDescription) {
        ext.presentationSections.introducere = {
          ...(ext.presentationSections.introducere || {}),
          ...(canonicalTitle ? { titlu: canonicalTitle } : {}),
          ...(canonicalDescription ? { summary: canonicalDescription } : {}),
        };
      }
    }
  } else if (merged.criteriiFormular && typeof merged.criteriiFormular === "object") {
    if (canonicalTitle && !merged.criteriiFormular.propertyTitle) {
      merged.criteriiFormular.propertyTitle = canonicalTitle;
    }
  }

  if (!merged.isSharedLead) {
    if (merged.origin === undefined) {
      merged.origin = resolveCanonicalOrigin(merged);
    }
    if (merged.isDetached === undefined) {
      merged.isDetached = true;
    }
    if (!merged.normalizedSourceUrl && merged.url) {
      const norm = normalizeCanonicalSourceUrl(merged.url);
      if (norm) merged.normalizedSourceUrl = norm;
    }
  }

  return merged as T;
}

/**
 * Applies a dot-notation or flat patch onto a cloned target object cleanly.
 */
function applyPatchObject(target: Record<string, any>, patch: Record<string, any>): Record<string, any> {
  const next = deepCloneSafe(target);
  for (const [key, val] of Object.entries(patch || {})) {
    if (val === undefined) continue;
    if (key.includes(".")) {
      const parts = key.split(".");
      let curr: Record<string, any> = next;
      for (let i = 0; i < parts.length - 1; i++) {
        const p = parts[i];
        if (!curr[p] || typeof curr[p] !== "object") {
          curr[p] = {};
        } else {
          curr[p] = { ...curr[p] };
        }
        curr = curr[p];
      }
      curr[parts[parts.length - 1]] = deepCloneSafe(val);
    } else {
      next[key] = deepCloneSafe(val);
    }
  }
  return next;
}

/**
 * Materializes an unedited 1:1 Global Pool agency pointer into a standalone, detached
 * agency-private canonical document (Copy-on-Write) when an agent edits >= 1 field,
 * modifies photos, links CRM records, or advances the property beyond `Disponibile`.
 */
export function materializeDetachedAgencyCopy(params: {
  agencyDoc: Record<string, any>;
  globalBase?: Record<string, any> | null;
  patch: Record<string, any>;
  reason: CanonicalDetachReason;
  nowIso?: string;
}): Record<string, any> {
  const { agencyDoc, globalBase, patch, reason } = params;
  const nowIso = params.nowIso || new Date().toISOString();

  // 1. Hydrate full global base underneath agency record so no specs/photos are lost on fork
  const hydrated = hydrateCanonicalLead(agencyDoc, globalBase);

  // 2. Apply the incoming edit patch
  const patched = applyPatchObject(hydrated, patch);

  // 3. Seal as standalone agency-private detached copy while keeping read-only provenance & dedup keys
  patched.isDetached = true;
  patched.detachedAt = nowIso;
  patched.detachedReason = reason;
  patched.isSharedLead = false;
  patched.origin = agencyDoc.origin || "global_pool_import";
  patched.sourceGlobalId =
    agencyDoc.sourceGlobalId || agencyDoc.sharedLeadId || globalBase?.id || undefined;
  patched.sharedLeadId = patched.sourceGlobalId;
  patched.sourcePropertyId = agencyDoc.sourcePropertyId || globalBase?.propertyId || undefined;
  patched.normalizedSourceUrl =
    agencyDoc.normalizedSourceUrl ||
    normalizeCanonicalSourceUrl(patched.url || agencyDoc.url || globalBase?.url) ||
    undefined;
  patched.updatedAt = nowIso;

  if (patched.extractedData && typeof patched.extractedData === "object") {
    delete patched.extractedData.isGlobalPointer;
  }

  return normalizeCanonicalLeadForWrite(patched, {
    isGlobalPool: false,
    preservePointerMode: false,
  });
}

/**
 * Sanitizes any payload written into Global Pool (`platform_shared_leads`) so it can NEVER
 * contain agency-private fields, tenant IDs, private notes, or agency permanent `#RP`/`#SP` codes.
 */
export function sanitizeGlobalPoolRecord<T extends Record<string, any>>(rawDoc: T): T {
  return normalizeCanonicalLeadForWrite(rawDoc, { isGlobalPool: true });
}
