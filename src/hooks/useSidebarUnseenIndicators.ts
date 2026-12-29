import { useEffect, useMemo, useState } from "react";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import type { MatchingNewMatchMeta } from "../core/matching/typ_matching";
import type { MatchingSidebarCounts } from "../services/matchingWorkspaceService";
import type { ContractSubTab, NavSubItem } from "../components/Sidebar";
import type { TransactionSection } from "../services/leadsService";

export interface SidebarUnseenIndicators {
  matchingRent: boolean;
  matchingSale: boolean;
  matchingAny: boolean;
  documentsTemplates: boolean;
  documentsGenerated: boolean;
  documentsAny: boolean;
}

interface StoredSeenState {
  matchingRentKeys: string[];
  matchingSaleKeys: string[];
  matchingRentLastSeenAt: number;
  matchingSaleLastSeenAt: number;
  matchingRentBootstrapped: boolean;
  matchingSaleBootstrapped: boolean;
  templateFingerprints: string[];
  generatedFingerprints: string[];
  templatesBootstrapped: boolean;
  generatedBootstrapped: boolean;
}

interface HydratedSeenState {
  loadedKey: string | null;
  state: StoredSeenState;
}

const EMPTY_SEEN_STATE: StoredSeenState = {
  matchingRentKeys: [],
  matchingSaleKeys: [],
  matchingRentLastSeenAt: 0,
  matchingSaleLastSeenAt: 0,
  matchingRentBootstrapped: false,
  matchingSaleBootstrapped: false,
  templateFingerprints: [],
  generatedFingerprints: [],
  templatesBootstrapped: false,
  generatedBootstrapped: false,
};

function parseTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) && val > 0 ? val : 0;
  if (typeof val === "string") {
    const ms = Date.parse(val);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (typeof val === "object" && val !== null) {
    const obj = val as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === "function") {
      try {
        const ms = obj.toMillis();
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
      } catch {
        return 0;
      }
    }
    const sec = typeof obj.seconds === "number" ? obj.seconds : obj._seconds;
    if (typeof sec === "number" && Number.isFinite(sec) && sec > 0) {
      return sec * 1000;
    }
  }
  return 0;
}

function readLegacyMatchingVisitedTimes(): { rent: number; sale: number } {
  try {
    const raw = localStorage.getItem("lastVisited_tabs");
    if (!raw) return { rent: 0, sale: 0 };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return { rent: 0, sale: 0 };
    let rent = 0;
    let sale = 0;
    for (const [key, val] of Object.entries(parsed)) {
      const ts = parseTimestampMs(val);
      if (ts <= 0) continue;
      if (key.startsWith("Inchiriere:matching:")) {
        if (ts > rent) rent = ts;
      } else if (key.startsWith("Vanzare:matching:")) {
        if (ts > sale) sale = ts;
      }
    }
    return { rent, sale };
  } catch {
    return { rent: 0, sale: 0 };
  }
}

function buildTemplateFingerprint(tpl: ContractTemplate): string {
  const id = (tpl.id || tpl.templateCode || tpl.name || "").trim();
  const ts = Math.max(parseTimestampMs(tpl.updatedAt), parseTimestampMs(tpl.createdAt));
  return `${id}:${ts}`;
}

function buildGeneratedContractFingerprint(contract: GeneratedContract): string {
  const id = (contract.id || contract.contractCode || "").trim();
  const signers = Array.isArray(contract.signers) ? contract.signers : [];
  const signedSigners = signers.filter((s) => s.status === "signed");
  const latestSignerSignedMs = signedSigners.reduce(
    (max, s) => Math.max(max, parseTimestampMs(s.signedAt || s.signedAtUtc)),
    0
  );
  const eventMs = Math.max(
    parseTimestampMs(contract.createdAt),
    parseTimestampMs(contract.updatedAt),
    parseTimestampMs(contract.signedAt || contract.signedAtUtc),
    latestSignerSignedMs
  );
  return `${id}:${contract.status}:${signedSigners.length}:${eventMs}`;
}

function getStorageKey(uid?: string, tenantId?: string): string | null {
  const u = (uid || "").trim();
  const t = (tenantId || "").trim();
  if (!u || !t) return null;
  return `brokr_sidebar_unseen_v1:${u}:${t}`;
}

function loadSeenState(storageKey: string | null): StoredSeenState {
  if (!storageKey) return { ...EMPTY_SEEN_STATE };
  const legacyVisited = readLegacyMatchingVisitedTimes();
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredSeenState>) : {};
    const matchingRentLastSeenAt = Math.max(
      parseTimestampMs(parsed.matchingRentLastSeenAt),
      legacyVisited.rent
    );
    const matchingSaleLastSeenAt = Math.max(
      parseTimestampMs(parsed.matchingSaleLastSeenAt),
      legacyVisited.sale
    );
    return {
      matchingRentKeys: Array.isArray(parsed.matchingRentKeys)
        ? parsed.matchingRentKeys.map(String)
        : [],
      matchingSaleKeys: Array.isArray(parsed.matchingSaleKeys)
        ? parsed.matchingSaleKeys.map(String)
        : [],
      matchingRentLastSeenAt,
      matchingSaleLastSeenAt,
      matchingRentBootstrapped:
        Boolean(parsed.matchingRentBootstrapped) || matchingRentLastSeenAt > 0,
      matchingSaleBootstrapped:
        Boolean(parsed.matchingSaleBootstrapped) || matchingSaleLastSeenAt > 0,
      templateFingerprints: Array.isArray(parsed.templateFingerprints)
        ? parsed.templateFingerprints.map(String)
        : [],
      generatedFingerprints: Array.isArray(parsed.generatedFingerprints)
        ? parsed.generatedFingerprints.map(String)
        : [],
      templatesBootstrapped: Boolean(parsed.templatesBootstrapped),
      generatedBootstrapped: Boolean(parsed.generatedBootstrapped),
    };
  } catch {
    return {
      ...EMPTY_SEEN_STATE,
      matchingRentLastSeenAt: legacyVisited.rent,
      matchingSaleLastSeenAt: legacyVisited.sale,
      matchingRentBootstrapped: legacyVisited.rent > 0,
      matchingSaleBootstrapped: legacyVisited.sale > 0,
    };
  }
}

function persistSeenState(storageKey: string | null, state: StoredSeenState): void {
  if (!storageKey) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function mergeUnique(existing: string[], additions: string[], maxSize = 400): string[] {
  const set = new Set(existing);
  let changed = false;
  for (const item of additions) {
    if (item && !set.has(item)) {
      set.add(item);
      changed = true;
    }
  }
  if (!changed) return existing;
  const arr = Array.from(set);
  return arr.length > maxSize ? arr.slice(arr.length - maxSize) : arr;
}

function resolveMatchingEntries(
  metaList: ReadonlyArray<MatchingNewMatchMeta> | undefined,
  fallbackKeys: ReadonlyArray<string> | undefined
): MatchingNewMatchMeta[] {
  if (Array.isArray(metaList) && metaList.length > 0) {
    return metaList.filter((item) => Boolean(item?.matchKey));
  }
  if (Array.isArray(fallbackKeys) && fallbackKeys.length > 0) {
    return fallbackKeys
      .map((matchKey) => ({ matchKey: String(matchKey || "").trim(), activityAtMs: 0 }))
      .filter((item) => Boolean(item.matchKey));
  }
  return [];
}

function hasUnseenMatchingEntries(
  entries: ReadonlyArray<MatchingNewMatchMeta>,
  seenKeySet: Set<string>,
  lastSeenAt: number,
  bootstrapped: boolean
): boolean {
  if (entries.length === 0) return false;
  if (!bootstrapped && lastSeenAt <= 0) return false;

  return entries.some((entry) => {
    if (!entry.matchKey) return false;
    // Explicit seen key always suppresses re-notification even if lead metadata is edited later.
    if (seenKeySet.has(entry.matchKey)) return false;
    // Any match whose latest activity occurred at or before the user's last visit is not new.
    if (lastSeenAt > 0 && entry.activityAtMs <= lastSeenAt) return false;
    // Legacy matches without a valid timestamp must never falsely re-trigger once bootstrapped.
    if (entry.activityAtMs <= 0) return false;
    return true;
  });
}

export interface UseSidebarUnseenIndicatorsParams {
  uid?: string;
  tenantId?: string;
  activeSidebarItem: NavSubItem;
  activeMatchingSection: TransactionSection;
  activeContractSubTab: ContractSubTab;
  matchingCounts: MatchingSidebarCounts;
  contractTemplates: ContractTemplate[];
  generatedContracts: GeneratedContract[];
}

const RECENT_BOOTSTRAP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function useSidebarUnseenIndicators(
  params: UseSidebarUnseenIndicatorsParams
): SidebarUnseenIndicators {
  const {
    uid,
    tenantId,
    activeSidebarItem,
    activeMatchingSection,
    activeContractSubTab,
    matchingCounts,
    contractTemplates,
    generatedContracts,
  } = params;

  const storageKey = useMemo(() => getStorageKey(uid, tenantId), [uid, tenantId]);
  const [hydrated, setHydrated] = useState<HydratedSeenState>(() => ({
    loadedKey: storageKey,
    state: loadSeenState(storageKey),
  }));

  const isHydratedForCurrentKey = Boolean(storageKey && hydrated.loadedKey === storageKey);
  const seenState = isHydratedForCurrentKey ? hydrated.state : EMPTY_SEEN_STATE;

  // Reload seen state whenever user/tenant changes, and stay synced across open browser tabs.
  useEffect(() => {
    setHydrated({
      loadedKey: storageKey,
      state: loadSeenState(storageKey),
    });

    if (!storageKey) return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === "lastVisited_tabs") {
        setHydrated({
          loadedKey: storageKey,
          state: loadSeenState(storageKey),
        });
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [storageKey]);

  const rentNewEntries = useMemo(
    () => resolveMatchingEntries(matchingCounts.rentNewMatches, matchingCounts.rentNewMatchKeys),
    [matchingCounts.rentNewMatches, matchingCounts.rentNewMatchKeys]
  );

  const saleNewEntries = useMemo(
    () => resolveMatchingEntries(matchingCounts.saleNewMatches, matchingCounts.saleNewMatchKeys),
    [matchingCounts.saleNewMatches, matchingCounts.saleNewMatchKeys]
  );

  const templateFingerprints = useMemo(
    () =>
      contractTemplates.map((tpl) => ({
        fp: buildTemplateFingerprint(tpl),
        ts: Math.max(parseTimestampMs(tpl.updatedAt), parseTimestampMs(tpl.createdAt)),
      })),
    [contractTemplates]
  );

  const generatedFingerprints = useMemo(
    () =>
      generatedContracts.map((contract) => {
        const signers = Array.isArray(contract.signers) ? contract.signers : [];
        const latestSignerSignedMs = signers
          .filter((s) => s.status === "signed")
          .reduce((max, s) => Math.max(max, parseTimestampMs(s.signedAt || s.signedAtUtc)), 0);
        const ts = Math.max(
          parseTimestampMs(contract.createdAt),
          parseTimestampMs(contract.updatedAt),
          parseTimestampMs(contract.signedAt || contract.signedAtUtc),
          latestSignerSignedMs
        );
        return {
          fp: buildGeneratedContractFingerprint(contract),
          ts,
        };
      }),
    [generatedContracts]
  );

  // First-ever browser bootstrap for Matching (both Închirieri & Vânzări):
  // mark historical matches older than 24h (or without valid timestamp) as already seen
  // so old archive matches never falsely show unseen dots on a fresh browser/session.
  useEffect(() => {
    if (!isHydratedForCurrentKey || !storageKey || !matchingCounts.loaded) return;
    const shouldBootstrapRent = !seenState.matchingRentBootstrapped;
    const shouldBootstrapSale = !seenState.matchingSaleBootstrapped;
    if (!shouldBootstrapRent && !shouldBootstrapSale) return;

    const now = Date.now();
    const bootstrapFloorMs = now - RECENT_BOOTSTRAP_WINDOW_MS;

    setHydrated((prev) => {
      if (prev.loadedKey !== storageKey) return prev;
      let next = prev.state;
      let changed = false;

      if (!next.matchingRentBootstrapped) {
        const oldRentKeys = rentNewEntries
          .filter((item) => item.activityAtMs <= 0 || item.activityAtMs <= bootstrapFloorMs)
          .map((item) => item.matchKey);
        next = {
          ...next,
          matchingRentBootstrapped: true,
          matchingRentLastSeenAt: Math.max(next.matchingRentLastSeenAt, bootstrapFloorMs),
          matchingRentKeys: mergeUnique(next.matchingRentKeys, oldRentKeys),
        };
        changed = true;
      }

      if (!next.matchingSaleBootstrapped) {
        const oldSaleKeys = saleNewEntries
          .filter((item) => item.activityAtMs <= 0 || item.activityAtMs <= bootstrapFloorMs)
          .map((item) => item.matchKey);
        next = {
          ...next,
          matchingSaleBootstrapped: true,
          matchingSaleLastSeenAt: Math.max(next.matchingSaleLastSeenAt, bootstrapFloorMs),
          matchingSaleKeys: mergeUnique(next.matchingSaleKeys, oldSaleKeys),
        };
        changed = true;
      }

      if (!changed) return prev;
      persistSeenState(storageKey, next);
      return { loadedKey: storageKey, state: next };
    });
  }, [
    isHydratedForCurrentKey,
    storageKey,
    matchingCounts.loaded,
    seenState.matchingRentBootstrapped,
    seenState.matchingSaleBootstrapped,
    rentNewEntries,
    saleNewEntries,
  ]);

  // First-ever browser bootstrap for Documents: mark historical items older than 24h as seen
  // so legacy archive rows don't show false unseen dots while recent/new items and signatures do.
  useEffect(() => {
    if (!isHydratedForCurrentKey || !storageKey) return;
    const now = Date.now();
    const shouldBootstrapTemplates =
      !seenState.templatesBootstrapped && templateFingerprints.length > 0;
    const shouldBootstrapGenerated =
      !seenState.generatedBootstrapped && generatedFingerprints.length > 0;

    if (!shouldBootstrapTemplates && !shouldBootstrapGenerated) return;

    setHydrated((prev) => {
      if (prev.loadedKey !== storageKey) return prev;
      let next = prev.state;
      let changed = false;

      if (!next.templatesBootstrapped && templateFingerprints.length > 0) {
        const oldFps = templateFingerprints
          .filter((item) => item.ts > 0 && now - item.ts > RECENT_BOOTSTRAP_WINDOW_MS)
          .map((item) => item.fp);
        next = {
          ...next,
          templatesBootstrapped: true,
          templateFingerprints: mergeUnique(next.templateFingerprints, oldFps),
        };
        changed = true;
      }

      if (!next.generatedBootstrapped && generatedFingerprints.length > 0) {
        const oldFps = generatedFingerprints
          .filter((item) => item.ts > 0 && now - item.ts > RECENT_BOOTSTRAP_WINDOW_MS)
          .map((item) => item.fp);
        next = {
          ...next,
          generatedBootstrapped: true,
          generatedFingerprints: mergeUnique(next.generatedFingerprints, oldFps),
        };
        changed = true;
      }

      if (!changed) return prev;
      persistSeenState(storageKey, next);
      return { loadedKey: storageKey, state: next };
    });
  }, [
    isHydratedForCurrentKey,
    storageKey,
    seenState.templatesBootstrapped,
    seenState.generatedBootstrapped,
    templateFingerprints,
    generatedFingerprints,
  ]);

  // Mark active Matching vertical (Închirieri or Vânzări) seen IMMEDIATELY whenever user visits it,
  // recording both the visit timestamp and all currently known match keys (even if counts are still loading).
  useEffect(() => {
    if (!isHydratedForCurrentKey || !storageKey || activeSidebarItem !== "Matching") return;
    const isSale = activeMatchingSection === "Vanzare";
    const entriesToMark = isSale ? saleNewEntries : rentNewEntries;
    const keysToMark = entriesToMark.map((e) => e.matchKey);
    const maxEntryActivityMs = entriesToMark.reduce(
      (max, e) => (e.activityAtMs > max ? e.activityAtMs : max),
      0
    );
    const visitTimestampMs = Math.max(Date.now(), maxEntryActivityMs);

    setHydrated((prev) => {
      if (prev.loadedKey !== storageKey) return prev;
      const cur = prev.state;
      const keysField = isSale ? "matchingSaleKeys" : "matchingRentKeys";
      const seenAtField = isSale ? "matchingSaleLastSeenAt" : "matchingRentLastSeenAt";
      const bootstrappedField = isSale ? "matchingSaleBootstrapped" : "matchingRentBootstrapped";

      const mergedKeys = mergeUnique(cur[keysField], keysToMark);
      const nextSeenAt = Math.max(cur[seenAtField], visitTimestampMs);
      const needsUpdate =
        mergedKeys !== cur[keysField] ||
        nextSeenAt !== cur[seenAtField] ||
        !cur[bootstrappedField];

      if (!needsUpdate) return prev;

      const next: StoredSeenState = {
        ...cur,
        [keysField]: mergedKeys,
        [seenAtField]: nextSeenAt,
        [bootstrappedField]: true,
      };
      persistSeenState(storageKey, next);
      return { loadedKey: storageKey, state: next };
    });
  }, [
    isHydratedForCurrentKey,
    storageKey,
    activeSidebarItem,
    activeMatchingSection,
    rentNewEntries,
    saleNewEntries,
  ]);

  // Mark active Documents section seen whenever user views Documente (Toate, Șabloane, or Generate)
  useEffect(() => {
    if (!isHydratedForCurrentKey || !storageKey || activeSidebarItem !== "Contracte") return;
    const markTemplates =
      activeContractSubTab === "Toate" || activeContractSubTab === "Modele";
    const markGenerated =
      activeContractSubTab === "Toate" || activeContractSubTab === "Documente generate";

    setHydrated((prev) => {
      if (prev.loadedKey !== storageKey) return prev;
      let next = prev.state;
      let changed = false;

      if (markTemplates && templateFingerprints.length > 0) {
        const merged = mergeUnique(
          next.templateFingerprints,
          templateFingerprints.map((t) => t.fp)
        );
        if (merged !== next.templateFingerprints || !next.templatesBootstrapped) {
          next = { ...next, templatesBootstrapped: true, templateFingerprints: merged };
          changed = true;
        }
      }

      if (markGenerated && generatedFingerprints.length > 0) {
        const merged = mergeUnique(
          next.generatedFingerprints,
          generatedFingerprints.map((g) => g.fp)
        );
        if (merged !== next.generatedFingerprints || !next.generatedBootstrapped) {
          next = { ...next, generatedBootstrapped: true, generatedFingerprints: merged };
          changed = true;
        }
      }

      if (!changed) return prev;
      persistSeenState(storageKey, next);
      return { loadedKey: storageKey, state: next };
    });
  }, [
    isHydratedForCurrentKey,
    storageKey,
    activeSidebarItem,
    activeContractSubTab,
    templateFingerprints,
    generatedFingerprints,
  ]);

  return useMemo<SidebarUnseenIndicators>(() => {
    if (!isHydratedForCurrentKey) {
      return {
        matchingRent: false,
        matchingSale: false,
        matchingAny: false,
        documentsTemplates: false,
        documentsGenerated: false,
        documentsAny: false,
      };
    }

    const seenRentSet = new Set(seenState.matchingRentKeys);
    const seenSaleSet = new Set(seenState.matchingSaleKeys);
    const seenTplSet = new Set(seenState.templateFingerprints);
    const seenGenSet = new Set(seenState.generatedFingerprints);

    const matchingRent =
      Boolean(matchingCounts.loaded) &&
      !(activeSidebarItem === "Matching" && activeMatchingSection === "Inchiriere") &&
      hasUnseenMatchingEntries(
        rentNewEntries,
        seenRentSet,
        seenState.matchingRentLastSeenAt,
        seenState.matchingRentBootstrapped
      );

    const matchingSale =
      Boolean(matchingCounts.loaded) &&
      !(activeSidebarItem === "Matching" && activeMatchingSection === "Vanzare") &&
      hasUnseenMatchingEntries(
        saleNewEntries,
        seenSaleSet,
        seenState.matchingSaleLastSeenAt,
        seenState.matchingSaleBootstrapped
      );

    const viewingTemplates =
      activeSidebarItem === "Contracte" &&
      (activeContractSubTab === "Toate" || activeContractSubTab === "Modele");
    const viewingGenerated =
      activeSidebarItem === "Contracte" &&
      (activeContractSubTab === "Toate" || activeContractSubTab === "Documente generate");

    const documentsTemplates =
      !viewingTemplates &&
      seenState.templatesBootstrapped &&
      templateFingerprints.some((t) => !seenTplSet.has(t.fp));

    const documentsGenerated =
      !viewingGenerated &&
      seenState.generatedBootstrapped &&
      generatedFingerprints.some((g) => !seenGenSet.has(g.fp));

    return {
      matchingRent,
      matchingSale,
      matchingAny: matchingRent || matchingSale,
      documentsTemplates,
      documentsGenerated,
      documentsAny: documentsTemplates || documentsGenerated,
    };
  }, [
    isHydratedForCurrentKey,
    seenState,
    activeSidebarItem,
    activeMatchingSection,
    activeContractSubTab,
    matchingCounts.loaded,
    rentNewEntries,
    saleNewEntries,
    templateFingerprints,
    generatedFingerprints,
  ]);
}
