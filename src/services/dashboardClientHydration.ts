import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { normalizeCrmDocument } from "../core/crm/svc_crm-normalizer";
import {
  LEAD_SUMMARY_COLLECTION,
  summaryToLeadRecord,
  type LeadSummary,
} from "../core/crm/svc_lead-projection";
import { assembleAgentDashboardPayload } from "../core/dashboard/utl_agent-dashboard-assembler";
import type {
  AgencyNewsCategory,
  AgencyNewsItem,
  AgentDashboardPayload,
  PlatformNewsArticle,
  PlatformNewsCategory,
} from "../core/news/typ_news";
import type { Lead } from "./leadsService";
import {
  evaluateMatchingWorkspaceFromLeads,
  readMatchingConfigFromClientFirestore,
  readTenantMatchingDecisionsFromClientFirestore,
} from "./matchingClientFallback";

const VALID_AGENCY_CATEGORIES: readonly AgencyNewsCategory[] = [
  "Anunț administrativ",
  "Noutăți",
  "Obiective",
  "Comunicare internă",
];

const VALID_PLATFORM_CATEGORIES: readonly PlatformNewsCategory[] = [
  "Actualizare",
  "Funcționalitate",
  "Anunț",
  "Mentenanță",
];

async function safeReadTenantCollection(
  tenantId: string,
  collectionName: string,
  maxDocs: number
): Promise<Array<Record<string, any>>> {
  try {
    const snap = await getDocs(
      query(collection(db, "tenants", tenantId, collectionName), limit(maxDocs))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, any>),
    }));
  } catch {
    return [];
  }
}

function normalizeClientAgencyNews(
  id: string,
  tenantId: string,
  raw: Record<string, any>,
  readIds: Set<string>
): AgencyNewsItem {
  const now = new Date().toISOString();
  const category = VALID_AGENCY_CATEGORIES.includes(raw.category)
    ? (raw.category as AgencyNewsCategory)
    : "Anunț administrativ";
  return {
    id: String(raw.id || id),
    tenantId: String(raw.tenantId || tenantId),
    title: String(raw.title || "").trim(),
    content: String(raw.content || "").trim(),
    category,
    pinned: Boolean(raw.pinned),
    authorUid: String(raw.authorUid || ""),
    authorName: String(raw.authorName || "Administrație agenție"),
    authorRole: String(raw.authorRole || "administrator"),
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
    isRead: readIds.has(String(raw.id || id)),
  };
}

function sortAgencyNews(items: AgencyNewsItem[]): AgencyNewsItem[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aMs = Date.parse(a.createdAt || "") || 0;
    const bMs = Date.parse(b.createdAt || "") || 0;
    return bMs - aMs;
  });
}

export async function readAgencyNewsFromClientFirestore(
  tenantId: string,
  maxItems = 20
): Promise<AgencyNewsItem[]> {
  const currentUser = auth.currentUser;
  const cleanTenant = String(tenantId || "").trim();
  if (!currentUser || !cleanTenant) return [];

  const [rawNewsDocs, readDoc] = await Promise.all([
    safeReadTenantCollection(cleanTenant, "agency_news", 50),
    getDoc(doc(db, "tenants", cleanTenant, "agency_news_reads", currentUser.uid))
      .then((snap) => (snap.exists() ? (snap.data() as Record<string, any>) : null))
      .catch(() => null),
  ]);

  const readIds = new Set<string>(
    Array.isArray(readDoc?.readNewsIds)
      ? readDoc.readNewsIds.filter((x: unknown): x is string => typeof x === "string")
      : []
  );

  const items = rawNewsDocs
    .map((d) => normalizeClientAgencyNews(String(d.id || ""), cleanTenant, d, readIds))
    .filter((it) => Boolean(it.id && it.title));

  return sortAgencyNews(items).slice(0, maxItems);
}

export async function readPublishedPlatformNewsFromClientFirestore(
  maxItems = 3
): Promise<PlatformNewsArticle[]> {
  if (!auth.currentUser) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "platform_news"), where("status", "==", "published"), limit(30))
    );
    const now = new Date().toISOString();
    const items: PlatformNewsArticle[] = snap.docs.map((d) => {
      const raw = d.data() as Record<string, any>;
      const category = VALID_PLATFORM_CATEGORIES.includes(raw.category)
        ? (raw.category as PlatformNewsCategory)
        : "Anunț";
      return {
        id: String(raw.id || d.id),
        title: String(raw.title || "").trim(),
        summary: String(raw.summary || "").trim(),
        content: String(raw.content || "").trim(),
        category,
        status: "published",
        isPublic: Boolean(raw.isPublic),
        publishedAt: typeof raw.publishedAt === "string" && raw.publishedAt ? raw.publishedAt : null,
        authorUid: String(raw.authorUid || ""),
        authorName: String(raw.authorName || "Echipa brokr"),
        createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
        updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
      };
    });
    return items
      .sort((a, b) => {
        const aMs = Date.parse(a.publishedAt || a.createdAt || "") || 0;
        const bMs = Date.parse(b.publishedAt || b.createdAt || "") || 0;
        return bMs - aMs;
      })
      .slice(0, maxItems);
  } catch {
    return [];
  }
}

export async function createAgencyNewsInClientFirestore(
  tenantId: string,
  input: {
    title: string;
    content: string;
    category: AgencyNewsCategory;
    pinned?: boolean;
  }
): Promise<AgencyNewsItem> {
  const currentUser = auth.currentUser;
  const cleanTenant = String(tenantId || "").trim();
  if (!currentUser || !cleanTenant) {
    throw new Error("Autentificare necesară pentru publicarea anunțului.");
  }

  const now = new Date().toISOString();
  const rand = Math.random().toString(36).slice(2, 10);
  const id = `anews_${Date.now().toString(36)}_${rand}`;
  const category = VALID_AGENCY_CATEGORIES.includes(input.category)
    ? input.category
    : "Anunț administrativ";

  const payload = {
    id,
    tenantId: cleanTenant,
    title: input.title.trim().slice(0, 220),
    content: input.content.trim().slice(0, 25000),
    category,
    pinned: Boolean(input.pinned),
    authorUid: currentUser.uid.slice(0, 128),
    authorName: String(currentUser.displayName || currentUser.email || "Administrator").slice(0, 200),
    authorRole: "administrator",
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, "tenants", cleanTenant, "agency_news", id), payload);
  return { ...payload, isRead: true };
}

export async function updateAgencyNewsInClientFirestore(
  tenantId: string,
  newsId: string,
  patch: Partial<{
    title: string;
    content: string;
    category: AgencyNewsCategory;
    pinned: boolean;
  }>
): Promise<AgencyNewsItem> {
  const currentUser = auth.currentUser;
  const cleanTenant = String(tenantId || "").trim();
  if (!currentUser || !cleanTenant) {
    throw new Error("Autentificare necesară pentru actualizarea anunțului.");
  }

  const ref = doc(db, "tenants", cleanTenant, "agency_news", newsId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Știrea agenției nu a fost găsită.");
  }
  const existing = snap.data() as Record<string, any>;
  const now = new Date().toISOString();
  const category =
    patch.category && VALID_AGENCY_CATEGORIES.includes(patch.category)
      ? patch.category
      : VALID_AGENCY_CATEGORIES.includes(existing.category)
        ? (existing.category as AgencyNewsCategory)
        : "Anunț administrativ";

  const payload = {
    id: newsId,
    tenantId: cleanTenant,
    title: (patch.title !== undefined ? patch.title.trim() : String(existing.title || "")).slice(0, 220),
    content: (patch.content !== undefined ? patch.content.trim() : String(existing.content || "")).slice(0, 25000),
    category,
    pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : Boolean(existing.pinned),
    authorUid: String(existing.authorUid || currentUser.uid).slice(0, 128),
    authorName: String(existing.authorName || currentUser.displayName || "Administrator").slice(0, 200),
    authorRole: String(existing.authorRole || "administrator").slice(0, 64),
    createdAt: String(existing.createdAt || now),
    updatedAt: now,
  };

  await setDoc(ref, payload);
  return payload;
}

export async function deleteAgencyNewsInClientFirestore(
  tenantId: string,
  newsId: string
): Promise<void> {
  const cleanTenant = String(tenantId || "").trim();
  if (!auth.currentUser || !cleanTenant) {
    throw new Error("Autentificare necesară pentru ștergerea anunțului.");
  }
  await deleteDoc(doc(db, "tenants", cleanTenant, "agency_news", newsId));
}

export async function markAgencyNewsReadInClientFirestore(
  tenantId: string,
  newsId: string
): Promise<void> {
  const currentUser = auth.currentUser;
  const cleanTenant = String(tenantId || "").trim();
  if (!currentUser || !cleanTenant) {
    throw new Error("Autentificare necesară pentru confirmarea citirii.");
  }

  const ref = doc(db, "tenants", cleanTenant, "agency_news_reads", currentUser.uid);
  const snap = await getDoc(ref).catch(() => null);
  const existingIds =
    snap?.exists() && Array.isArray(snap.data()?.readNewsIds)
      ? (snap.data()!.readNewsIds as unknown[]).filter((x): x is string => typeof x === "string")
      : [];
  const nextSet = new Set<string>(existingIds);
  nextSet.add(newsId);

  await setDoc(ref, {
    userId: currentUser.uid,
    tenantId: cleanTenant,
    readNewsIds: Array.from(nextSet).slice(-500),
    updatedAt: new Date().toISOString(),
  });
}

export function isDashboardCrmDataEmpty(payload: AgentDashboardPayload | null): boolean {
  if (!payload) return true;
  const totalLeads = payload.charts?.leads?.total?.total ?? 0;
  const totalCereri = payload.charts?.cereri?.total?.total ?? 0;
  const totalProps = payload.charts?.properties?.total?.total ?? 0;
  const totalActs = payload.upcomingActivities?.length ?? 0;
  return totalLeads === 0 && totalCereri === 0 && totalProps === 0 && totalActs === 0;
}

/**
 * Client-side authenticated Cloud Firestore fallback used when the server REST
 * aggregation returns empty records (e.g. user-scoped REST 403 or transient mismatch).
 * Reads exclusively from `/tenants/{tenantId}/*` and `/platform_news` using the authenticated Firebase SDK.
 */
export async function hydrateAgentDashboardFromClientFirestore(params: {
  tenantId: string;
  basePayload?: AgentDashboardPayload | null;
}): Promise<AgentDashboardPayload | null> {
  const currentUser = auth.currentUser;
  const tenantId = String(params.tenantId || "").trim();
  if (!currentUser || !tenantId) return null;

  const base = params.basePayload || null;
  const enabledVerticals = base?.enabledVerticals || {
    rent: true,
    sale: true,
    matching: true,
    calendar: true,
  };

  const [
    rawLeadsDocs,
    rawSummaryDocs,
    rawStaffDocs,
    rawLegacyPersonalDocs,
    rawActivitiesDocs,
    rawViewingsDocs,
    memberDoc,
    clientAgencyNews,
    clientPlatformNews,
  ] = await Promise.all([
    safeReadTenantCollection(tenantId, "leads", 600),
    safeReadTenantCollection(tenantId, LEAD_SUMMARY_COLLECTION, 600),
    safeReadTenantCollection(tenantId, "staff", 200),
    safeReadTenantCollection(tenantId, "personal", 200),
    enabledVerticals.calendar
      ? safeReadTenantCollection(tenantId, "activities", 250)
      : Promise.resolve([]),
    enabledVerticals.calendar
      ? safeReadTenantCollection(tenantId, "viewings", 150)
      : Promise.resolve([]),
    getDoc(doc(db, "tenants", tenantId, "users", currentUser.uid))
      .then((snap) => (snap.exists() ? ({ id: snap.id, ...snap.data() } as Record<string, any>) : null))
      .catch(() => null),
    base?.agencyNews && base.agencyNews.length > 0
      ? Promise.resolve(base.agencyNews)
      : readAgencyNewsFromClientFirestore(tenantId, 20),
    base?.platformNews && base.platformNews.length > 0
      ? Promise.resolve(base.platformNews)
      : readPublishedPlatformNewsFromClientFirestore(3),
  ]);

  const rawLeadsSource =
    rawLeadsDocs.length > 0
      ? rawLeadsDocs.map((d) => normalizeCrmDocument(d, "leads"))
      : rawSummaryDocs.map((d) =>
          normalizeCrmDocument(summaryToLeadRecord(d as LeadSummary & Record<string, any>), "leads")
        );

  const staffSeen = new Set<string>();
  const mergedStaff: Array<Record<string, any>> = [];
  for (const s of [...rawStaffDocs, ...rawLegacyPersonalDocs]) {
    const id = String(s.id || "");
    if (id && staffSeen.has(id)) continue;
    if (id) staffSeen.add(id);
    mergedStaff.push(normalizeCrmDocument(s, "staff"));
  }

  const baseHasMatching = Boolean(
    base?.matching &&
      ((base.matching.rent?.length ?? 0) > 0 || (base.matching.sale?.length ?? 0) > 0)
  );

  let rentMatchingPayload = null;
  let saleMatchingPayload = null;
  if (enabledVerticals.matching && !baseHasMatching && rawLeadsSource.length > 0) {
    const leadsTyped = rawLeadsSource as unknown as Lead[];
    const [rentCfg, saleCfg, rentDecs, saleDecs] = await Promise.all([
      enabledVerticals.rent ? readMatchingConfigFromClientFirestore("rent") : Promise.resolve(null),
      enabledVerticals.sale ? readMatchingConfigFromClientFirestore("sale") : Promise.resolve(null),
      enabledVerticals.rent
        ? readTenantMatchingDecisionsFromClientFirestore(tenantId, "rent")
        : Promise.resolve([]),
      enabledVerticals.sale
        ? readTenantMatchingDecisionsFromClientFirestore(tenantId, "sale")
        : Promise.resolve([]),
    ]);
    if (enabledVerticals.rent && rentCfg) {
      rentMatchingPayload = evaluateMatchingWorkspaceFromLeads({
        scope: "rent",
        config: rentCfg,
        allLeads: leadsTyped,
        decisions: rentDecs,
      });
    }
    if (enabledVerticals.sale && saleCfg) {
      saleMatchingPayload = evaluateMatchingWorkspaceFromLeads({
        scope: "sale",
        config: saleCfg,
        allLeads: leadsTyped,
        decisions: saleDecs,
      });
    }
  }

  const assembled = assembleAgentDashboardPayload({
    userId: currentUser.uid,
    authUid: currentUser.uid,
    membershipId: memberDoc ? String(memberDoc.id || "") : undefined,
    userEmail: String(memberDoc?.email || currentUser.email || ""),
    authEmail: currentUser.email || "",
    userName:
      [memberDoc?.firstName, memberDoc?.lastName].filter(Boolean).join(" ").trim() ||
      String(memberDoc?.name || currentUser.displayName || base?.agentName || ""),
    authName: currentUser.displayName || "",
    enabledVerticals,
    rawLeads: rawLeadsSource,
    rawStaff: mergedStaff,
    rawMembers: memberDoc ? [memberDoc] : [],
    rawActivities: rawActivitiesDocs.map((a) => normalizeCrmDocument(a, "activities")),
    rawViewings: rawViewingsDocs.map((v) => normalizeCrmDocument(v, "viewings")),
    platformNews: clientPlatformNews,
    agencyNews: clientAgencyNews,
    rentMatchingPayload,
    saleMatchingPayload,
  });

  if (base) {
    return {
      ...assembled,
      agentName: assembled.agentName || base.agentName,
      platformNews: base.platformNews.length > 0 ? base.platformNews : clientPlatformNews,
      agencyNews: base.agencyNews.length > 0 ? base.agencyNews : clientAgencyNews,
      matching: baseHasMatching ? base.matching : assembled.matching,
    };
  }

  return assembled;
}
