import { useEffect, useMemo, useState } from "react";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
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
  templateFingerprints: string[];
  generatedFingerprints: string[];
  templatesBootstrapped: boolean;
  generatedBootstrapped: boolean;
}

const EMPTY_SEEN_STATE: StoredSeenState = {
  matchingRentKeys: [],
  matchingSaleKeys: [],
  templateFingerprints: [],
  generatedFingerprints: [],
  templatesBootstrapped: false,
  generatedBootstrapped: false,
};

function parseTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof val === "object" && val !== null) {
    const obj = val as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === "function") {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    const sec = typeof obj.seconds === "number" ? obj.seconds : obj._seconds;
    if (typeof sec === "number" && Number.isFinite(sec)) {
      return sec * 1000;
    }
  }
  return 0;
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
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { ...EMPTY_SEEN_STATE };
    const parsed = JSON.parse(raw) as Partial<StoredSeenState>;
    return {
      matchingRentKeys: Array.isArray(parsed.matchingRentKeys)
        ? parsed.matchingRentKeys.map(String)
        : [],
      matchingSaleKeys: Array.isArray(parsed.matchingSaleKeys)
        ? parsed.matchingSaleKeys.map(String)
        : [],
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
    return { ...EMPTY_SEEN_STATE };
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
  const [seenState, setSeenState] = useState<StoredSeenState>(() => loadSeenState(storageKey));

  // Reload seen state when user or tenant changes
  useEffect(() => {
    setSeenState(loadSeenState(storageKey));
  }, [storageKey]);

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

  // First-ever browser bootstrap for Documents: mark historical items older than 24h as seen
  // so legacy archive rows don't show false unseen dots while recent/new items and signatures do.
  useEffect(() => {
    if (!storageKey) return;
    const now = Date.now();
    const shouldBootstrapTemplates =
      !seenState.templatesBootstrapped && templateFingerprints.length > 0;
    const shouldBootstrapGenerated =
      !seenState.generatedBootstrapped && generatedFingerprints.length > 0;

    if (!shouldBootstrapTemplates && !shouldBootstrapGenerated) return;

    setSeenState((prev) => {
      let next = prev;
      let changed = false;

      if (!prev.templatesBootstrapped && templateFingerprints.length > 0) {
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

      if (!prev.generatedBootstrapped && generatedFingerprints.length > 0) {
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

      if (changed) {
        persistSeenState(storageKey, next);
      }
      return next;
    });
  }, [
    storageKey,
    seenState.templatesBootstrapped,
    seenState.generatedBootstrapped,
    templateFingerprints,
    generatedFingerprints,
  ]);

  // Mark active Matching vertical seen whenever user views it
  useEffect(() => {
    if (!storageKey || activeSidebarItem !== "Matching") return;
    const keysToMark =
      activeMatchingSection === "Vanzare"
        ? matchingCounts.saleNewMatchKeys
        : matchingCounts.rentNewMatchKeys;
    if (!keysToMark || keysToMark.length === 0) return;

    setSeenState((prev) => {
      const field =
        activeMatchingSection === "Vanzare" ? "matchingSaleKeys" : "matchingRentKeys";
      const merged = mergeUnique(prev[field], keysToMark);
      if (merged === prev[field]) return prev;
      const next: StoredSeenState = { ...prev, [field]: merged };
      persistSeenState(storageKey, next);
      return next;
    });
  }, [
    storageKey,
    activeSidebarItem,
    activeMatchingSection,
    matchingCounts.rentNewMatchKeys,
    matchingCounts.saleNewMatchKeys,
  ]);

  // Mark active Documents section seen whenever user views Documente (Toate, Șabloane, or Generate)
  useEffect(() => {
    if (!storageKey || activeSidebarItem !== "Contracte") return;
    const markTemplates =
      activeContractSubTab === "Toate" || activeContractSubTab === "Modele";
    const markGenerated =
      activeContractSubTab === "Toate" || activeContractSubTab === "Documente generate";

    setSeenState((prev) => {
      let next = prev;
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

      if (changed) {
        persistSeenState(storageKey, next);
      }
      return next;
    });
  }, [
    storageKey,
    activeSidebarItem,
    activeContractSubTab,
    templateFingerprints,
    generatedFingerprints,
  ]);

  return useMemo<SidebarUnseenIndicators>(() => {
    const seenRentSet = new Set(seenState.matchingRentKeys);
    const seenSaleSet = new Set(seenState.matchingSaleKeys);
    const seenTplSet = new Set(seenState.templateFingerprints);
    const seenGenSet = new Set(seenState.generatedFingerprints);

    const matchingRent =
      !(activeSidebarItem === "Matching" && activeMatchingSection === "Inchiriere") &&
      (matchingCounts.rentNewMatchKeys || []).some((k) => !seenRentSet.has(k));

    const matchingSale =
      !(activeSidebarItem === "Matching" && activeMatchingSection === "Vanzare") &&
      (matchingCounts.saleNewMatchKeys || []).some((k) => !seenSaleSet.has(k));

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
    seenState,
    activeSidebarItem,
    activeMatchingSection,
    activeContractSubTab,
    matchingCounts.rentNewMatchKeys,
    matchingCounts.saleNewMatchKeys,
    templateFingerprints,
    generatedFingerprints,
  ]);
}
