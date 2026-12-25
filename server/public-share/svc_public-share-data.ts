import crypto from "crypto";
import fs from "fs";
import path from "path";
import axios from "axios";
import type { Request } from "express";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { AutomationConfigRepository } from "../../src/core/automation/repo_automation-config";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import {
  FirestoreQuotaExceededError,
  isFirestoreQuotaError,
  PublicPropertyCacheService,
} from "../../src/core/cache/svc_public-property-cache";
import { registerPublicShareWarmer } from "../cache/svc_share-cache-invalidator";
import {
  DEFAULT_MAX_EXTERNAL_BYTES,
  safeFetchExternal,
  validateSafeExternalUrl,
} from "../security/sec_url-validator";
import { detectImageMagicBytes } from "../security/sec_image-validator";
import { sanitizePublicProperty } from "../security/sec_public-sanitizer";
import {
  applyPublicImageProtections,
  createPublicImageToken,
  getPersistedProtectedPublicImage,
  resolveInlinePublicDataUrl,
} from "../security/sec_public-media";
import {
  fetchAndCleanExternalImage,
  getCachedCleanedImage,
} from "../workers/svc_image-worker";
import { MediaPipelineService } from "../media/svc_media-pipeline";
import {
  parseCompactGradeParam,
  serializeCompactGradeParam,
  type PhotoGradeRecipe,
} from "../media/svc_real-estate-enhancer";
import {
  getCleanImageValidationError,
  normalizeCleanImageUrl,
} from "../media/utl_image-url";
import {
  extractOrderedPublicImageUrls,
  getImageIdentityKey,
  normalizeStoredImageUrl,
} from "../../src/utils/publicContentUtils";
import { getCityCenterCoords } from "../../src/core/geo/typ_h3-grid";

export function resolvePublicShareTenantIdFromHost(rawHost?: string | null): string | null {
  const cleanHost = String(rawHost || "").trim();
  if (!cleanHost) return null;
  try {
    const resolved = TenantResolutionService.resolveDomain(
      cleanHost,
      null,
      process.env.NODE_ENV === "production"
    );
    if (resolved.type === "agency_crm" && resolved.tenantId && !resolved.isDevSimulation) {
      return resolved.tenantId;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolvePublicShareTenantId(req: Request): string | null {
  const rawHost =
    (req.headers["x-forwarded-host"] as string) ||
    req.get("host") ||
    req.hostname ||
    "";
  const devOverride =
    (req.headers["x-tenant-override"] as string) ||
    (typeof req.query?.simulate_tenant === "string" ? req.query.simulate_tenant : null) ||
    null;
  if (devOverride && process.env.NODE_ENV !== "production") {
    try {
      const simResolved = TenantResolutionService.resolveDomain(rawHost, devOverride, false);
      if (simResolved.type === "agency_crm" && simResolved.tenantId) {
        return simResolved.tenantId;
      }
    } catch {
      // ignore invalid override
    }
  }
  return resolvePublicShareTenantIdFromHost(rawHost);
}

function buildShareLookupCandidates(rawId: string): string[] {
  const clean = String(rawId || "").trim();
  if (!clean) return [];
  const candidates = new Set<string>([clean, clean.toUpperCase()]);
  const cerereC = clean.match(/^C(\d+)$/i);
  if (cerereC) candidates.add(`R${cerereC[1]}`);
  const cerereR = clean.match(/^R(\d+)$/i);
  if (cerereR) candidates.add(`C${cerereR[1]}`);
  return Array.from(candidates);
}

/**
 * Fetches public property/lead/cerere data by document ID or entity code (`RP*`, `SP*`, `C*`, etc.).
 */
export async function fetchPropertyById(
  id: string,
  options?: { preferredTenantId?: string | null }
): Promise<any> {
  const cleanId = String(id || "").trim();
  if (!cleanId) return null;

  const preferredTenantId = options?.preferredTenantId || null;
  const candidates = buildShareLookupCandidates(cleanId);
  const isGlobalLeadCode = /^\d{4}-\d{2}-\d{2}-\d+$/.test(cleanId);

  const parseFirestoreDoc = (docObj: any, fallbackId: string): Record<string, any> => {
    const parseValue = (fieldObj: any): any => {
      if (!fieldObj || typeof fieldObj !== "object") return fieldObj;
      if ("stringValue" in fieldObj) return fieldObj.stringValue;
      if ("integerValue" in fieldObj) return Number(fieldObj.integerValue);
      if ("doubleValue" in fieldObj) return Number(fieldObj.doubleValue);
      if ("booleanValue" in fieldObj) return fieldObj.booleanValue;
      if ("timestampValue" in fieldObj) return fieldObj.timestampValue;
      if ("nullValue" in fieldObj) return null;
      if ("mapValue" in fieldObj) {
        const resObj: any = {};
        const fields = fieldObj.mapValue.fields || {};
        for (const k of Object.keys(fields)) {
          resObj[k] = parseValue(fields[k]);
        }
        return resObj;
      }
      if ("arrayValue" in fieldObj) {
        const values = fieldObj.arrayValue.values || [];
        return values.map((v: any) => parseValue(v));
      }
      return fieldObj;
    };
    const nameParts = String(docObj?.name || "").split("/");
    const resolvedDocId = nameParts[nameParts.length - 1] || fallbackId;
    const result: any = { id: resolvedDocId };
    const fields = docObj?.fields || {};
    for (const k of Object.keys(fields)) {
      result[k] = parseValue(fields[k]);
    }
    return result;
  };

  if (preferredTenantId || !isGlobalLeadCode) {
    const tenantLocalProp = await CrmTenantStoreService.findPublicPropertyAcrossTenants(
      cleanId,
      preferredTenantId
    );
    if (tenantLocalProp) {
      return tenantLocalProp;
    }
  }

  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  let fbConfig: any = null;
  if (fs.existsSync(configPath)) {
    fbConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  }

  const dbId = fbConfig?.firestoreDatabaseId || "(default)";
  const googleToken = fbConfig ? await PersistentStoreService.getGoogleAccessToken() : null;
  const requestHeaders: Record<string, string> = {};
  let authQuery = "";
  if (googleToken) {
    requestHeaders.Authorization = `Bearer ${googleToken}`;
  } else if (fbConfig?.apiKey) {
    authQuery = `?key=${fbConfig.apiKey}`;
  }

  const queryFirestoreCollectionByPropertyId = async (
    parentRelativePath: string,
    collectionId: string
  ): Promise<any | null> => {
    if (!fbConfig) return null;
    const baseDocs = `https://firestore.googleapis.com/v1/projects/${fbConfig.projectId}/databases/${dbId}/documents`;
    const parentUrl = parentRelativePath ? `${baseDocs}/${parentRelativePath}` : baseDocs;
    const queryUrl = `${parentUrl}:runQuery${authQuery}`;

    for (const candidate of candidates) {
      try {
        const queryBody = {
          structuredQuery: {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath: "propertyId" },
                op: "EQUAL",
                value: { stringValue: candidate },
              },
            },
            limit: 1,
          },
        };
        const queryRes = await axios.post(queryUrl, queryBody, {
          headers: requestHeaders,
          timeout: 6000,
        });
        DailyQuotaTracker.recordFirestoreOps({ reads: 1, source: "server" });
        if (Array.isArray(queryRes.data) && queryRes.data[0]?.document) {
          return parseFirestoreDoc(queryRes.data[0].document, cleanId);
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          throw new FirestoreQuotaExceededError();
        }
      }
    }
    return null;
  };

  const getFirestoreDocDirect = async (relativeDocPath: string): Promise<any | null> => {
    if (!fbConfig) return null;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${fbConfig.projectId}/databases/${dbId}/documents/${relativeDocPath}${authQuery}`;
      const res = await axios.get(url, { headers: requestHeaders, timeout: 6000 });
      DailyQuotaTracker.recordFirestoreOps({ reads: 1, source: "server" });
      if (res.data) {
        return parseFirestoreDoc(res.data, cleanId);
      }
    } catch (err: any) {
      if (isFirestoreQuotaError(err)) {
        throw new FirestoreQuotaExceededError();
      }
      if (err?.response?.status === 404) {
        DailyQuotaTracker.recordFirestoreOps({ reads: 1, source: "server" });
      }
    }
    return null;
  };

  if (fbConfig) {
    const publicShareKeys: string[] = [];
    const addCandidateKeys = (scope: string) => {
      for (const candidate of candidates) {
        const upper = candidate.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
        if (upper) publicShareKeys.push(`${scope}__${upper}`);
      }
    };

    if (preferredTenantId && !isGlobalLeadCode) {
      addCandidateKeys(preferredTenantId);
      addCandidateKeys("global");
    } else if (!isGlobalLeadCode) {
      for (const t of TenantResolutionService.getAllTenants()) {
        addCandidateKeys(t.id);
      }
      addCandidateKeys("global");
    } else {
      addCandidateKeys("global");
      if (preferredTenantId) {
        addCandidateKeys(preferredTenantId);
      } else {
        for (const t of TenantResolutionService.getAllTenants()) {
          addCandidateKeys(t.id);
        }
      }
    }

    const seenShareKeys = new Set<string>();
    let bestPubDoc: any = null;
    let bestPubMs = -1;
    for (const shareKey of publicShareKeys) {
      if (seenShareKeys.has(shareKey)) continue;
      seenShareKeys.add(shareKey);
      const pubDoc = await getFirestoreDocDirect(`public_shares/${encodeURIComponent(shareKey)}`);
      if (!pubDoc) continue;

      const pubMs = Date.parse(String(pubDoc.updatedAt || "")) || 0;
      if (preferredTenantId && shareKey.startsWith(`${preferredTenantId}__`)) {
        bestPubDoc = pubDoc;
        bestPubMs = pubMs;
        break;
      }
      if (!bestPubDoc || pubMs > bestPubMs) {
        bestPubDoc = pubDoc;
        bestPubMs = pubMs;
      }
      if (isGlobalLeadCode && shareKey.startsWith("global__")) {
        break;
      }
    }

    if (bestPubDoc) {
      if (!preferredTenantId && isGlobalLeadCode) {
        const tenantLocalLead = await CrmTenantStoreService.findPublicPropertyAcrossTenants(
          cleanId,
          null
        );
        if (tenantLocalLead) {
          const localMs = Date.parse(String(tenantLocalLead.updatedAt || "")) || 0;
          if (localMs >= bestPubMs) {
            return tenantLocalLead;
          }
        }
      }
      return bestPubDoc;
    }
  }

  if (fbConfig && (isGlobalLeadCode || !preferredTenantId)) {
    const sharedDirect = await getFirestoreDocDirect(
      `platform_shared_leads/${encodeURIComponent(cleanId)}`
    );
    const sharedLead =
      sharedDirect || (await queryFirestoreCollectionByPropertyId("", "platform_shared_leads"));
    if (sharedLead) {
      if (!preferredTenantId && isGlobalLeadCode) {
        const tenantLocalLead = await CrmTenantStoreService.findPublicPropertyAcrossTenants(
          cleanId,
          null
        );
        if (tenantLocalLead) {
          const localMs = Date.parse(String(tenantLocalLead.updatedAt || "")) || 0;
          const sharedMs = Date.parse(String(sharedLead.updatedAt || "")) || 0;
          if (localMs >= sharedMs) {
            return tenantLocalLead;
          }
        }
      }
      return sharedLead;
    }
  }

  if (!preferredTenantId && isGlobalLeadCode) {
    const tenantLocalLead = await CrmTenantStoreService.findPublicPropertyAcrossTenants(
      cleanId,
      null
    );
    if (tenantLocalLead) {
      return tenantLocalLead;
    }
  }

  if (!fbConfig) return null;

  if (googleToken) {
    const allTenants = TenantResolutionService.getAllTenants();
    const orderedTenants = preferredTenantId
      ? [
          ...allTenants.filter((t) => t.id === preferredTenantId),
          ...allTenants.filter((t) => t.id !== preferredTenantId),
        ]
      : allTenants;

    for (const tenant of orderedTenants) {
      const directTenantDoc = await getFirestoreDocDirect(
        `tenants/${encodeURIComponent(tenant.id)}/leads/${encodeURIComponent(cleanId)}`
      );
      if (directTenantDoc) return directTenantDoc;

      const codeTenantDoc = await queryFirestoreCollectionByPropertyId(
        `tenants/${encodeURIComponent(tenant.id)}`,
        "leads"
      );
      if (codeTenantDoc) return codeTenantDoc;
    }
  }

  if (preferredTenantId && !isGlobalLeadCode) {
    const sharedDirect = await getFirestoreDocDirect(
      `platform_shared_leads/${encodeURIComponent(cleanId)}`
    );
    if (sharedDirect) return sharedDirect;

    const sharedByCode = await queryFirestoreCollectionByPropertyId("", "platform_shared_leads");
    if (sharedByCode) return sharedByCode;
  }

  const legacyDirect = await getFirestoreDocDirect(`leads/${encodeURIComponent(cleanId)}`);
  if (legacyDirect) return legacyDirect;

  const legacyByCode = await queryFirestoreCollectionByPropertyId("", "leads");
  if (legacyByCode) return legacyByCode;

  return null;
}

export async function fetchPropertyByIdCached(
  id: string,
  preferredTenantId?: string | null,
  options?: { bypassCache?: boolean }
): Promise<any> {
  return PublicPropertyCacheService.getOrFetch(
    id,
    preferredTenantId,
    () => fetchPropertyById(id, { preferredTenantId }),
    { bypassCache: options?.bypassCache }
  );
}

const SIMILAR_PROPERTIES_CACHE_TTL_MS = 5 * 60 * 1000;
const similarSummariesCache = new Map<string, { expiresAt: number; items: any[] }>();

export async function fetchSimilarPublicPropertiesRaw(
  property: any,
  preferredTenantId?: string
): Promise<
  Array<{
    id: string;
    shareCode: string;
    propertyId?: string;
    title: string;
    zone?: string;
    price?: string;
    transactionType?: string;
    categoria?: string;
    rooms?: string;
    usefulArea?: string;
    coverImage?: string;
  }>
> {
  const scopeTenantId =
    (typeof property?.tenantId === "string" && property.tenantId.trim()) ||
    (typeof preferredTenantId === "string" && preferredTenantId.trim()) ||
    "";
  if (!scopeTenantId) return [];

  const now = Date.now();
  let summaries: any[] | null = null;
  const cached = similarSummariesCache.get(scopeTenantId);
  if (cached && cached.expiresAt > now) {
    summaries = cached.items;
  } else {
    try {
      summaries = await CrmTenantStoreService.listLeadSummaries(scopeTenantId, { limit: 80 });
      if (similarSummariesCache.size > 100) {
        const oldestKey = similarSummariesCache.keys().next().value;
        if (oldestKey) similarSummariesCache.delete(oldestKey);
      }
      similarSummariesCache.set(scopeTenantId, {
        expiresAt: now + SIMILAR_PROPERTIES_CACHE_TTL_MS,
        items: summaries,
      });
    } catch {
      return [];
    }
  }

  if (!Array.isArray(summaries) || summaries.length === 0) return [];

  const norm = (v: unknown) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const currentId = String(property?.id || property?.sourceDocId || "").trim();
  const currentCode = String(property?.propertyId || property?.shareCode || "")
    .trim()
    .toUpperCase();
  const isCurrentRent = norm(property?.transactionType).includes("inchir");
  const currentZone = norm(property?.zone);
  const currentCategory = norm(property?.categoria);
  const currentRooms = String(
    property?.extractedData?.crmData?.caracteristici?.nrCamere ||
      property?.extractedData?.crmData?.criteriiFormular?.camere ||
      ""
  ).trim();
  const currentPriceNum = (() => {
    const digits = String(property?.price || "").replace(/[^\d]/g, "");
    const parsed = digits ? parseInt(digits, 10) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  })();

  const scored = summaries
    .filter((item) => {
      if (!item || item.deletedAt) return false;
      if (item.entityKind !== "property") return false;
      const statusNorm = norm(item.status);
      if (/(arhiv|retras|inchiriat|vandut|pierdut|respins|blocat|sters)/.test(statusNorm)) {
        return false;
      }
      const itemId = String(item.id || "").trim();
      const itemCode = String(item.propertyId || "").trim().toUpperCase();
      if (currentId && itemId === currentId) return false;
      if (currentCode && itemCode && itemCode === currentCode) return false;
      const itemIsRent = norm(item.transactionType).includes("inchir");
      if (itemIsRent !== isCurrentRent) return false;
      return Boolean(item.title && (item.propertyId || item.id));
    })
    .map((item) => {
      let score = 0;
      const itemZone = norm(item.zone);
      if (
        currentZone &&
        itemZone &&
        (itemZone === currentZone ||
          itemZone.includes(currentZone) ||
          currentZone.includes(itemZone))
      ) {
        score += 30;
      }
      if (currentCategory && norm(item.categoria) === currentCategory) {
        score += 15;
      }
      if (currentRooms && String(item.rooms || "").trim() === currentRooms) {
        score += 20;
      }
      if (item.coverThumbUrl) {
        score += 10;
      }
      const itemPriceNum = Number(item.priceNumeric || 0);
      if (currentPriceNum > 0 && itemPriceNum > 0) {
        const diffRatio = Math.abs(itemPriceNum - currentPriceNum) / currentPriceNum;
        if (diffRatio <= 0.25) score += 12;
        else if (diffRatio <= 0.5) score += 6;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  return scored.map(({ item }) => {
    const shareCode = String(item.propertyId || item.id || "").trim();
    const rawCover =
      typeof item.coverThumbUrl === "string" && item.coverThumbUrl.trim()
        ? item.coverThumbUrl.trim()
        : undefined;
    return {
      id: String(item.id || shareCode),
      shareCode,
      propertyId: item.propertyId ? String(item.propertyId) : undefined,
      title: String(item.title || `Proprietate #${shareCode}`),
      zone: item.zone ? String(item.zone) : undefined,
      price: item.price ? String(item.price) : undefined,
      transactionType: item.transactionType ? String(item.transactionType) : undefined,
      categoria: item.categoria ? String(item.categoria) : undefined,
      rooms: item.rooms ? String(item.rooms) : undefined,
      usefulArea:
        typeof item.usefulArea === "number" && item.usefulArea > 0
          ? String(item.usefulArea)
          : undefined,
      coverImage: rawCover,
    };
  });
}

export function buildPublicPropertyPayload(
  property: any,
  id: string,
  req: Request,
  preferredTenantId?: string,
  similarRaw?: Array<{
    id: string;
    shareCode: string;
    propertyId?: string;
    title: string;
    zone?: string;
    price?: string;
    transactionType?: string;
    categoria?: string;
    rooms?: string;
    usefulArea?: string;
    coverImage?: string;
  }>
) {
  const clientIp = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "anon")
    .split(",")[0]
    .trim();
  const viewerSid = crypto
    .createHash("sha256")
    .update(`${clientIp}:${Date.now()}:${crypto.randomUUID()}`)
    .digest("hex")
    .slice(0, 12);
  const ipHash = crypto
    .createHash("sha256")
    .update(clientIp)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  const nowTime = new Date().toISOString().slice(11, 16).replace(":", "");
  const viewerStamp = `${ipHash}-${nowTime}`;
  const propCode =
    String(property.propertyId || id)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 32) || "BROKR";

  const publicTokenTtlMs = 24 * 60 * 60 * 1000;
  const tokenUrlBySource = new Map<string, string>();
  const orderedNormalizedSources: string[] = [];
  const tokenizeImageUrl = (rawUrl: string): string => {
    const normalizedSource = normalizeStoredImageUrl(rawUrl) || rawUrl.trim();
    const dedupKey = getImageIdentityKey(normalizedSource) || normalizedSource;
    const existing = tokenUrlBySource.get(dedupKey);
    if (existing) return existing;
    orderedNormalizedSources.push(normalizedSource);
    const token = createPublicImageToken({
      sourceUrl: normalizedSource,
      propertyId: propCode,
      viewerSid,
      viewerStamp,
      ttlMs: publicTokenTtlMs,
      deterministic: true,
    });
    const tokenized = `/api/public-image?token=${encodeURIComponent(token)}`;
    tokenUrlBySource.set(dedupKey, tokenized);
    return tokenized;
  };

  const sanitized = sanitizePublicProperty(property, { tokenizeImageUrl });
  const tokenizedSimilarProperties = Array.isArray(similarRaw)
    ? similarRaw.map((sim) => {
        const simCode =
          String(sim.propertyId || sim.shareCode || propCode)
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, "")
            .slice(0, 32) || propCode;
        let tokenizedCover: string | undefined;
        if (sim.coverImage && sim.coverImage.trim()) {
          const normCover = normalizeStoredImageUrl(sim.coverImage) || sim.coverImage.trim();
          if (!normCover.startsWith("data:") && !normCover.startsWith("blob:")) {
            const tok = createPublicImageToken({
              sourceUrl: normCover,
              propertyId: simCode,
              viewerSid,
              viewerStamp,
              ttlMs: publicTokenTtlMs,
              deterministic: true,
            });
            tokenizedCover = `/api/public-image?token=${encodeURIComponent(tok)}`;
          }
        }
        return {
          ...sim,
          coverImage: tokenizedCover,
        };
      })
    : [];

  const resolvedTenantId =
    (typeof property?.tenantId === "string" && property.tenantId.trim()) ||
    (typeof preferredTenantId === "string" && preferredTenantId.trim()) ||
    "ten_brokr_default";
  let automationDescriptionLayout: any = undefined;
  try {
    automationDescriptionLayout =
      AutomationConfigRepository.getByTenantId(resolvedTenantId).titleRule?.descriptionLayout;
  } catch {
    try {
      automationDescriptionLayout =
        AutomationConfigRepository.getByTenantId("ten_brokr_default").titleRule?.descriptionLayout;
    } catch {
      automationDescriptionLayout = undefined;
    }
  }

  const payload = {
    ...sanitized,
    similarProperties: tokenizedSimilarProperties,
    ...(automationDescriptionLayout ? { automationDescriptionLayout } : {}),
    publicProtection: {
      viewerStamp,
      expiresAt: Date.now() + publicTokenTtlMs,
    },
  };
  const orderedTokenUrls = extractOrderedPublicImageUrls(sanitized);
  const prefetchUrls = orderedTokenUrls
    .slice(0, 5)
    .filter((u) => u.startsWith("/api/public-image?"))
    .map((u, idx) => {
      const w = idx === 0 ? 1280 : 640;
      const qIdx = u.indexOf("?");
      const params = new URLSearchParams(qIdx >= 0 ? u.slice(qIdx + 1) : "");
      params.set("w", String(w));
      return `/api/public-image?${params.toString()}`;
    });
  return {
    payload,
    propCode,
    mosaicSources: orderedNormalizedSources.slice(0, 5),
    prefetchUrls,
  };
}

const NEIGHBORHOOD_CENTER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const neighborhoodCenterCache = new Map<
  string,
  { expiresAt: number; coords: { lat: number; lng: number } | null }
>();

/**
 * Resolves a privacy-safe neighborhood center (`{ lat, lng }`) for public properties in `mode === "none"`
 * that do not yet have a stored neighborhood centroid. Queries ONLY `${zone}, ${city}, România`
 * (never street or number) with a 24h in-memory cache and falls back cleanly to city center.
 */
export async function resolvePublicNeighborhoodCenterIfMissing(payload: any): Promise<void> {
  if (!payload || typeof payload !== "object") return;
  const pubLoc = payload.publicLocation;
  if (!pubLoc || pubLoc.mode !== "none") return;
  const existingLat = Number(pubLoc.lat);
  const existingLng = Number(pubLoc.lng);
  if (
    Number.isFinite(existingLat) &&
    Number.isFinite(existingLng) &&
    (existingLat !== 0 || existingLng !== 0)
  ) {
    return;
  }

  const cf = payload.criteriiFormular || payload.extractedData?.crmData?.criteriiFormular || {};
  const loc = payload.extractedData?.crmData?.detaliiGenerale?.localizare || {};
  const cityName =
    String(
      payload.propertyCity ||
        payload.city ||
        cf?.propertyCity ||
        loc?.oras ||
        payload.extractedData?.mapEditorPublicData?.cityName ||
        ""
    ).trim() || "București";
  const rawZone =
    String(
      (Array.isArray(cf?.zoneList) && cf.zoneList[0]) ||
        cf?.zona ||
        payload.extractedData?.mapEditorPublicData?.zoneName ||
        payload.zone ||
        ""
    )
      .split(",")[0]
      ?.trim() || "";

  if (!rawZone && !cityName) return;

  const cacheKey = `${rawZone.toLowerCase()}|${cityName.toLowerCase()}`;
  const now = Date.now();
  const cached = neighborhoodCenterCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    if (cached.coords) {
      pubLoc.lat = cached.coords.lat;
      pubLoc.lng = cached.coords.lng;
    }
    return;
  }

  let resolved: { lat: number; lng: number } | null = null;
  if (rawZone) {
    try {
      const q = `${rawZone}, ${cityName}, România`;
      const resp = await axios.get("https://nominatim.openstreetmap.org/search", {
        params: { q, format: "jsonv2", limit: 1, countrycodes: "ro" },
        timeout: 2200,
        headers: {
          "User-Agent": "BrokrCRM/1.0 (neighborhood-center)",
          "Accept-Language": "ro,en",
        },
      });
      const hit = Array.isArray(resp.data) ? resp.data[0] : null;
      const lat = Number(hit?.lat);
      const lng = Number(hit?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        resolved = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    } catch {
      // Fallback to city center below
    }
  }

  if (!resolved) {
    resolved = getCityCenterCoords(cityName);
  }

  if (neighborhoodCenterCache.size >= 500) {
    const oldest = neighborhoodCenterCache.keys().next().value;
    if (oldest) neighborhoodCenterCache.delete(oldest);
  }
  neighborhoodCenterCache.set(cacheKey, {
    expiresAt: now + NEIGHBORHOOD_CENTER_CACHE_TTL_MS,
    coords: resolved,
  });

  if (resolved) {
    pubLoc.lat = resolved.lat;
    pubLoc.lng = resolved.lng;
  }
}

export function createPublicShareImageHelpers(uploadsDir: string) {
  const pendingRawPublicBuffers = new Map<string, Promise<Buffer | null>>();

  async function resolvePublicImageRawBufferUncached(
    sourceUrl: string,
    opts: {
      aggressive?: boolean;
      enhance?: boolean;
      gradeRecipe?: PhotoGradeRecipe | null;
      gradeParam?: string;
    } = {}
  ): Promise<Buffer | null> {
    let localPathCandidate = sourceUrl;
    if (/^https?:\/\//i.test(sourceUrl)) {
      try {
        const parsedAbs = new URL(sourceUrl);
        if (
          parsedAbs.pathname.startsWith("/uploads/") ||
          parsedAbs.pathname.startsWith("/api/storage/media/") ||
          parsedAbs.pathname.startsWith("/api/storage/public-shares/")
        ) {
          localPathCandidate = parsedAbs.pathname;
        }
      } catch {}
    }

    if (sourceUrl.startsWith("data:image/")) {
      const parts = sourceUrl.split(",");
      return parts.length === 2 ? Buffer.from(parts[1], "base64") : null;
    }

    if (localPathCandidate.startsWith("/api/storage/media/")) {
      const rawSuffix = localPathCandidate
        .replace(/^\/api\/storage\/media\//, "")
        .split("?")[0]
        .split("#")[0];
      const decodedParts = rawSuffix
        .split("/")
        .filter(Boolean)
        .map((seg) => {
          try {
            return decodeURIComponent(seg);
          } catch {
            return seg;
          }
        });
      const objectKey =
        decodedParts[0] === "tenants"
          ? decodedParts.join("/")
          : decodedParts.length === 4 && decodedParts[1] === "properties"
            ? `tenants/${decodedParts.join("/")}`
            : decodedParts.join("/");
      const { buffer } = await CloudStorageService.downloadObject({
        objectKey,
        allowPublicListing: true,
      });
      return buffer;
    }

    if (localPathCandidate.startsWith("/api/storage/public-shares/")) {
      const rawSuffix = localPathCandidate
        .replace(/^\/api\/storage\/public-shares\//, "")
        .split("?")[0]
        .split("#")[0];
      const decodedParts = rawSuffix
        .split("/")
        .filter(Boolean)
        .map((seg) => {
          try {
            return decodeURIComponent(seg);
          } catch {
            return seg;
          }
        });
      const rawKey = `public/shares/${decodedParts.join("/")}`;
      const found = await CloudStorageService.getRawObject(rawKey);
      return found?.buffer && found.buffer.length > 0 ? found.buffer : null;
    }

    if (localPathCandidate.startsWith("/uploads/")) {
      const rawRel = localPathCandidate
        .replace(/^\/uploads\//, "")
        .split("?")[0]
        .split("#")[0];
      let decodedRel = rawRel;
      try {
        decodedRel = decodeURIComponent(rawRel);
      } catch {}
      const relName = path.basename(decodedRel);
      const localPath = path.resolve(uploadsDir, relName);
      if (localPath.startsWith(uploadsDir + path.sep) && fs.existsSync(localPath)) {
        return fs.readFileSync(localPath);
      }
      return null;
    }

    if (/^https?:\/\//i.test(sourceUrl)) {
      const cleanUrl = normalizeCleanImageUrl(sourceUrl);
      await validateSafeExternalUrl(cleanUrl);
      const validationError = getCleanImageValidationError(cleanUrl);
      if (validationError) {
        const err: any = new Error(validationError);
        err.statusCode = 400;
        throw err;
      }
      try {
        const entry = await fetchAndCleanExternalImage(cleanUrl, {
          aggressive: opts.aggressive,
          enhance: opts.enhance,
          gradeRecipe: opts.gradeRecipe,
          gradeParam: opts.gradeParam,
          maxAttempts: 3,
          timeoutMs: 8000,
        });
        return entry.data;
      } catch (primaryErr) {
        try {
          const plainResp = await axios.get(cleanUrl, {
            responseType: "arraybuffer",
            timeout: 7000,
            maxRedirects: 5,
            maxContentLength: 20 * 1024 * 1024,
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; BrokrMedia/1.0)",
              Accept: "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8",
            },
          });
          const plainBuf = Buffer.from(plainResp.data);
          if (plainBuf.length > 0 && detectImageMagicBytes(plainBuf)) {
            return plainBuf;
          }
          throw primaryErr;
        } catch {
          throw primaryErr;
        }
      }
    }

    return null;
  }

  async function resolvePublicImageRawBuffer(rawSourceUrl: string): Promise<Buffer | null> {
    let sourceUrl = rawSourceUrl.trim().replace(/&amp;/g, "&");
    if (sourceUrl.startsWith("inline:")) {
      const resolvedDataUrl = resolveInlinePublicDataUrl(sourceUrl);
      if (!resolvedDataUrl) return null;
      sourceUrl = resolvedDataUrl;
    }

    let preserveAggressive = false;
    let preserveEnhance = false;
    let preserveGradeRecipe: PhotoGradeRecipe | null = null;
    let preserveGradeParam = "";
    for (let depth = 0; depth < 3 && sourceUrl.includes("/api/proxy-image"); depth++) {
      try {
        const parsed = new URL(sourceUrl, "https://placeholder.local");
        if (
          parsed.searchParams.get("aggressive") === "1" ||
          parsed.searchParams.get("aggressive") === "true"
        ) {
          preserveAggressive = true;
        }
        if (
          parsed.searchParams.get("enhance") === "1" ||
          parsed.searchParams.get("enhance") === "true"
        ) {
          preserveEnhance = true;
        }
        const rawGrade = parsed.searchParams.get("grade");
        const parsedGrade = parseCompactGradeParam(rawGrade);
        if (parsedGrade) {
          preserveGradeRecipe = parsedGrade;
          preserveGradeParam = serializeCompactGradeParam(parsedGrade);
          preserveEnhance = true;
        }
        const inner = parsed.searchParams.get("url");
        if (inner) {
          sourceUrl = inner.trim().replace(/&amp;/g, "&");
        } else {
          break;
        }
      } catch {
        break;
      }
    }

    if (sourceUrl.startsWith("//")) {
      sourceUrl = `https:${sourceUrl}`;
    }

    if (sourceUrl.startsWith("data:image/")) {
      const parts = sourceUrl.split(",");
      return parts.length === 2 ? Buffer.from(parts[1], "base64") : null;
    }

    const inflightKey = `${sourceUrl}${preserveAggressive ? "::agg" : ""}${preserveEnhance ? "::enh" : ""}${preserveGradeParam ? `::g=${preserveGradeParam}` : ""}`;
    const inflight = pendingRawPublicBuffers.get(inflightKey);
    if (inflight) return inflight;

    const work = resolvePublicImageRawBufferUncached(sourceUrl, {
      aggressive: preserveAggressive,
      enhance: preserveEnhance,
      gradeRecipe: preserveGradeRecipe,
      gradeParam: preserveGradeParam,
    }).finally(() => {
      pendingRawPublicBuffers.delete(inflightKey);
    });
    pendingRawPublicBuffers.set(inflightKey, work);
    return work;
  }

  function warmPublicShareMosaicImages(propCode: string, sources: string[]): void {
    if (!sources || sources.length === 0) return;
    sources.slice(0, 5).forEach((sourceUrl, idx) => {
      const targetWidth = idx === 0 ? 1280 : 640;
      (async () => {
        const alreadyCached = await getPersistedProtectedPublicImage({
          cacheKey: sourceUrl,
          propertyCode: propCode || "BROKR",
          maxWidth: targetWidth,
          preferWebp: true,
        });
        if (alreadyCached) return;
        const rawBuffer = await resolvePublicImageRawBuffer(sourceUrl);
        if (!rawBuffer || rawBuffer.length === 0) return;
        await applyPublicImageProtections(rawBuffer, {
          cacheKey: sourceUrl,
          propertyCode: propCode || "BROKR",
          viewerStamp: "PUBLIC",
          maxWidth: targetWidth,
          preferWebp: true,
          skipPersistedLookup: true,
        });
      })().catch(() => {});
    });
  }

  registerPublicShareWarmer(warmPublicShareMosaicImages);

  function normalizeOgCandidateUrl(rawInput: string): string {
    let rawUrl = String(rawInput || "")
      .trim()
      .replace(/&amp;/gi, "&");
    if (!rawUrl) return "";

    for (let depth = 0; depth < 2; depth++) {
      if (rawUrl.includes("/api/proxy-image")) {
        try {
          const u = new URL(rawUrl, "https://placeholder.local");
          const extracted = u.searchParams.get("url");
          if (extracted) {
            rawUrl = extracted.trim().replace(/&amp;/gi, "&");
            continue;
          }
        } catch {}
      }
      break;
    }

    if (rawUrl.startsWith("//")) {
      rawUrl = "https:" + rawUrl;
    }
    return rawUrl;
  }

  async function fetchRawOgCandidateBuffer(
    rawInput: string
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const rawUrl = normalizeOgCandidateUrl(rawInput);
    if (!rawUrl) return null;

    if (rawUrl.startsWith("data:image/")) {
      try {
        const commaIdx = rawUrl.indexOf(",");
        if (commaIdx !== -1) {
          const meta = rawUrl.slice(0, commaIdx);
          const payload = rawUrl.slice(commaIdx + 1);
          const buf = Buffer.from(payload, "base64");
          if (buf.length > 0) {
            const mimeMatch = meta.match(/:(.*?);/);
            return { buffer: buf, contentType: mimeMatch ? mimeMatch[1] : "image/jpeg" };
          }
        }
      } catch {}
      return null;
    }

    const storageMatch = rawUrl.match(/\/api\/storage\/media\/([^?#]+)/);
    if (storageMatch && storageMatch[1]) {
      try {
        const decodedParts = storageMatch[1]
          .split("/")
          .filter(Boolean)
          .map((seg) => {
            try {
              return decodeURIComponent(seg);
            } catch {
              return seg;
            }
          });
        const objectKey =
          decodedParts[0] === "tenants"
            ? decodedParts.join("/")
            : decodedParts.length === 4 && decodedParts[1] === "properties"
              ? `tenants/${decodedParts.join("/")}`
              : decodedParts.join("/");
        const { buffer, metadata } = await CloudStorageService.downloadObject({
          objectKey,
          allowPublicListing: true,
        });
        if (buffer && buffer.length > 0) {
          return { buffer, contentType: metadata.mimeType || "image/jpeg" };
        }
      } catch {}
    }

    const uploadsMatch = rawUrl.match(/\/uploads\/([^?#]+)/);
    if (uploadsMatch && uploadsMatch[1]) {
      try {
        const relPath = decodeURIComponent(uploadsMatch[1]);
        const localPath = path.resolve(uploadsDir, relPath);
        if (
          localPath.startsWith(uploadsDir + path.sep) &&
          fs.existsSync(localPath) &&
          fs.statSync(localPath).isFile()
        ) {
          const buf = fs.readFileSync(localPath);
          if (buf.length > 0) {
            const ct = relPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
            return { buffer: buf, contentType: ct };
          }
        }
      } catch {}
    }

    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      const cleanUrl = normalizeCleanImageUrl(rawUrl);
      const alreadyClean = getCachedCleanedImage(cleanUrl);
      if (alreadyClean?.data && alreadyClean.data.length > 0) {
        return { buffer: alreadyClean.data, contentType: alreadyClean.mimeType || "image/jpeg" };
      }

      try {
        const entry = await fetchAndCleanExternalImage(cleanUrl, {
          skipClean: true,
          maxAttempts: 2,
          timeoutMs: 4500,
        });
        if (entry?.data && entry.data.length > 0) {
          return { buffer: entry.data, contentType: entry.mimeType || "image/jpeg" };
        }
      } catch {
        try {
          const plainRes = await safeFetchExternal(cleanUrl, {
            responseType: "arraybuffer",
            timeout: 4500,
            maxContentLength: DEFAULT_MAX_EXTERNAL_BYTES,
            headers: {
              "User-Agent":
                "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
              Accept: "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8",
            },
          });
          if (plainRes.status >= 200 && plainRes.status < 300 && plainRes.data) {
            const buf = Buffer.isBuffer(plainRes.data)
              ? plainRes.data
              : Buffer.from(plainRes.data);
            const magic = detectImageMagicBytes(buf);
            if (magic && buf.length > 0) {
              return { buffer: buf, contentType: magic.mime };
            }
          }
        } catch {}
      }
    }

    return null;
  }

  async function getOrBuildOgImageBuffer(params: {
    id: string;
    preferredTenantId: string | null;
    versionKey: string;
    property?: any;
  }): Promise<{ buffer: Buffer; fromStorage: boolean; objectKey: string } | null> {
    const { id, preferredTenantId, versionKey } = params;
    try {
      return await MediaPipelineService.getOrBuildPersistedOgImage({
        shareCode: id,
        versionKey,
        preferredTenantId,
        loadCandidateBuffers: async () => {
          const property =
            params.property !== undefined
              ? params.property
              : await fetchPropertyByIdCached(id, preferredTenantId);
          const candidateUrls = extractOrderedPublicImageUrls(property);
          const buffers: Buffer[] = [];
          for (const rawUrl of candidateUrls.slice(0, 5)) {
            const fetched = await fetchRawOgCandidateBuffer(rawUrl);
            if (fetched?.buffer && fetched.buffer.length > 0) {
              buffers.push(fetched.buffer);
              break;
            }
          }
          return buffers;
        },
      });
    } catch (err: any) {
      console.warn(`[OG Image] Error building preview image for ${id}:`, err?.message);
      return null;
    }
  }

  return {
    resolvePublicImageRawBuffer,
    warmPublicShareMosaicImages,
    getOrBuildOgImageBuffer,
  };
}
