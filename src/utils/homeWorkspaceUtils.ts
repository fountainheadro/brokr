import type { Transition } from "motion/react";
import {
  type Lead,
  type LeadPipelineStatus,
  type CererePipelineStatus,
  LEAD_PIPELINE_STATUSES,
  CERERE_PIPELINE_STATUSES,
  type PropertyStageTab,
  type TransactionSection,
  getRecordTransactionSection,
  isPropertyRecord,
  isDeletedPropertyRecord,
  isDeletedLeadRecord,
  isDeletedCerereRecord,
  isClientLeadRecord,
  isCerereRecord,
  getPropertyStage,
  getLeadPipelineStatus,
  getCererePipelineStatus,
} from "../services/leadsService";
import { matchesLeadSearchQuery } from "../core/crm/svc_lead-projection";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import type { Notification as AppNotification } from "../services/notificationsService";
import {
  type OlxLeadFilters,
  type LeadListSortOption,
  hasActiveOlxFilters,
  matchesOlxLeadFilter,
} from "./olxFilterUtils";
import {
  type LeadAgentOption,
  matchesMultiLeadAgentFilter,
} from "./leadAgentFilterUtils";

export const INITIAL_WORKSPACE_PAGE_SIZE = 9;

export const PROPERTY_STAGE_TABS: Array<{ id: PropertyStageTab; label: string }> = [
  { id: "Disponibile", label: "Disponibile" },
  { id: "Prospectare", label: "Prospectare" },
  { id: "Portofoliu", label: "Portofoliu" },
  { id: "Antecontract", label: "Antecontract" },
  { id: "Convertite", label: "Convertite" },
  { id: "Pierdute", label: "Pierdute" },
  { id: "Sterse", label: "Șterse" },
];

export const pageSlideTransition: Transition = {
  type: "tween",
  duration: 0.34,
  ease: [0.32, 0.72, 0, 1],
};

export type SortOption = LeadListSortOption;
export type PropertyFilterSection = "Lead-uri" | "Cereri" | "Proprietati";

export interface WorkspaceCounts {
  inchirieriLeads: number;
  inchirieriCereri: number;
  inchirieriProprietati: number;
  vanzariLeads: number;
  vanzariCereri: number;
  vanzariProprietati: number;
  clienti: number;
  personal: number;
}

export interface WorkspaceTabItem<T extends string> {
  id: T;
  label: string;
  count: number;
  hasIndicator: boolean;
}

export const parsePrice = (priceStr: string): number => {
  if (!priceStr) return 0;
  const cleaned = priceStr.replace(/[^0-9]/g, "");
  return parseInt(cleaned, 10) || 0;
};

export const getTimestampMs = (val: any): number => {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (val && val.seconds !== undefined) {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1000000);
  }
  if (val instanceof Date) return val.getTime();
  const dateObj = new Date(val);
  if (!isNaN(dateObj.getTime())) return dateObj.getTime();
  return 0;
};

export const formatDateGroup = (timestamp: any): string => {
  if (!timestamp) return "Fără dată";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const formatted = date.toLocaleDateString("ro-RO", { day: "numeric", month: "long" });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

export const getPriceRange = (price: number): string => {
  if (price === 0) return "Fără preț";
  if (price <= 500) return "1-500€";
  if (price <= 1000) return "501-1000€";
  if (price <= 2000) return "1001-2000€";
  return "2000+";
};

export function mergePaginatedItems<T extends { id?: string }>(live: T[], older: T[]): T[] {
  if (older.length === 0) return live;
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of live) {
    if (item.id) seen.add(item.id);
    merged.push(item);
  }
  for (const item of older) {
    if (item.id && seen.has(item.id)) continue;
    if (item.id) seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

export function appendUniqueItems<T extends { id?: string }>(prev: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((item) => item.id).filter(Boolean));
  const next = [...prev];
  for (const item of incoming) {
    if (item.id && seen.has(item.id)) continue;
    if (item.id) seen.add(item.id);
    next.push(item);
  }
  return next;
}

export function buildFallbackTemplateFromDraft(
  draft: GeneratedContract,
  templates: ContractTemplate[]
): ContractTemplate {
  return (
    templates.find(
      (t) => t.id === draft.templateId || t.templateCode === draft.templateCode
    ) || {
      id: draft.templateId,
      templateCode: draft.templateCode,
      name: draft.templateName,
      documentType: draft.documentType,
      fileName: `${draft.templateName}.docx`,
      blocks: draft.renderedBlocks || [],
      detectedVariables: [],
      signatureFields: draft.signatureFields || [],
      pageCount: draft.pageCount || 1,
    }
  );
}

export function computeWorkspaceCounts(
  leads: Lead[],
  contactsCount: number,
  personalCount: number
): WorkspaceCounts {
  let inchirieriLeads = 0;
  let inchirieriCereri = 0;
  let inchirieriProprietati = 0;
  let vanzariLeads = 0;
  let vanzariCereri = 0;
  let vanzariProprietati = 0;

  for (const record of leads) {
    const tx = getRecordTransactionSection(record);
    if (isClientLeadRecord(record)) {
      if (tx === "Inchiriere") inchirieriLeads++;
      else vanzariLeads++;
    } else if (isCerereRecord(record)) {
      if (tx === "Inchiriere") inchirieriCereri++;
      else vanzariCereri++;
    } else if (isPropertyRecord(record)) {
      if (tx === "Inchiriere") inchirieriProprietati++;
      else vanzariProprietati++;
    }
  }

  return {
    inchirieriLeads,
    inchirieriCereri,
    inchirieriProprietati,
    vanzariLeads,
    vanzariCereri,
    vanzariProprietati,
    clienti: contactsCount,
    personal: personalCount,
  };
}

export function computeLeadStatusTabItems(params: {
  leads: Lead[];
  deletedRecords?: Lead[];
  agentSelection: string[];
  leadAgentOptions: LeadAgentOption[];
  activeTransactionSection: TransactionSection;
  activeLeadStatusTab: LeadPipelineStatus;
  lastVisitedTimes: Record<string, number>;
  serverCounts?: Record<string, number> | null;
}): WorkspaceTabItem<LeadPipelineStatus>[] {
  const {
    leads,
    deletedRecords = [],
    agentSelection,
    leadAgentOptions,
    activeTransactionSection,
    activeLeadStatusTab,
    lastVisitedTimes,
    serverCounts,
  } = params;

  const countsByStatus: Record<string, number> = {};
  const hasNewByStatus: Record<string, boolean> = {};

  for (const lead of leads) {
    if (!isClientLeadRecord(lead)) continue;
    if (!matchesMultiLeadAgentFilter(lead, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

    const statusId = getLeadPipelineStatus(lead);
    countsByStatus[statusId] = (countsByStatus[statusId] || 0) + 1;

    if (statusId !== activeLeadStatusTab && !hasNewByStatus[statusId]) {
      const visitKey = `${activeTransactionSection}:lead:${statusId}`;
      const itemTime =
        getTimestampMs(lead.lastMovedAt) ||
        getTimestampMs(lead.updatedAt) ||
        getTimestampMs(lead.createdAt);
      if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
        hasNewByStatus[statusId] = true;
      }
    }
  }

  for (const deletedLead of deletedRecords) {
    if (!isDeletedLeadRecord(deletedLead)) continue;
    if (!matchesMultiLeadAgentFilter(deletedLead, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(deletedLead) !== activeTransactionSection) continue;
    countsByStatus.Sterse = (countsByStatus.Sterse || 0) + 1;
  }

  return LEAD_PIPELINE_STATUSES.map((tab) => ({
    id: tab.id,
    label: tab.label,
    count: serverCounts ? (serverCounts[tab.id] ?? 0) : (countsByStatus[tab.id] || 0),
    hasIndicator: Boolean(hasNewByStatus[tab.id]),
  }));
}

export function computeCerereStatusTabItems(params: {
  leads: Lead[];
  deletedRecords?: Lead[];
  agentSelection: string[];
  leadAgentOptions: LeadAgentOption[];
  activeTransactionSection: TransactionSection;
  activeCerereStatusTab: CererePipelineStatus;
  lastVisitedTimes: Record<string, number>;
  serverCounts?: Record<string, number> | null;
}): WorkspaceTabItem<CererePipelineStatus>[] {
  const {
    leads,
    deletedRecords = [],
    agentSelection,
    leadAgentOptions,
    activeTransactionSection,
    activeCerereStatusTab,
    lastVisitedTimes,
    serverCounts,
  } = params;

  const countsByStatus: Record<string, number> = {};
  const hasNewByStatus: Record<string, boolean> = {};

  for (const lead of leads) {
    if (!isCerereRecord(lead)) continue;
    if (!matchesMultiLeadAgentFilter(lead, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

    const statusId = getCererePipelineStatus(lead);
    countsByStatus[statusId] = (countsByStatus[statusId] || 0) + 1;

    if (statusId !== activeCerereStatusTab && !hasNewByStatus[statusId]) {
      const visitKey = `${activeTransactionSection}:cerere:${statusId}`;
      const itemTime =
        getTimestampMs(lead.lastMovedAt) ||
        getTimestampMs(lead.updatedAt) ||
        getTimestampMs(lead.createdAt);
      if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
        hasNewByStatus[statusId] = true;
      }
    }
  }

  for (const deletedCerere of deletedRecords) {
    if (!isDeletedCerereRecord(deletedCerere)) continue;
    if (!matchesMultiLeadAgentFilter(deletedCerere, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(deletedCerere) !== activeTransactionSection) continue;
    countsByStatus.Sterse = (countsByStatus.Sterse || 0) + 1;
  }

  return CERERE_PIPELINE_STATUSES.map((tab) => ({
    id: tab.id,
    label: tab.label,
    count: serverCounts ? (serverCounts[tab.id] ?? 0) : (countsByStatus[tab.id] || 0),
    hasIndicator: Boolean(hasNewByStatus[tab.id]),
  }));
}

export function computePropertyStageTabItems(params: {
  leads: Lead[];
  deletedProperties?: Lead[];
  agentSelection: string[];
  leadAgentOptions: LeadAgentOption[];
  activeTransactionSection: TransactionSection;
  activePropertyStageTab: PropertyStageTab;
  lastVisitedTimes: Record<string, number>;
  serverCounts?: Record<string, number> | null;
}): WorkspaceTabItem<PropertyStageTab>[] {
  const {
    leads,
    deletedProperties = [],
    agentSelection,
    leadAgentOptions,
    activeTransactionSection,
    activePropertyStageTab,
    lastVisitedTimes,
    serverCounts,
  } = params;

  const countsByStage: Record<string, number> = {};
  const hasNewByStage: Record<string, boolean> = {};

  for (const lead of leads) {
    if (!isPropertyRecord(lead)) continue;
    if (!matchesMultiLeadAgentFilter(lead, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(lead) !== activeTransactionSection) continue;

    const stageId = getPropertyStage(lead);
    countsByStage[stageId] = (countsByStage[stageId] || 0) + 1;

    if (stageId !== activePropertyStageTab && !hasNewByStage[stageId]) {
      const visitKey = `${activeTransactionSection}:prop:${stageId}`;
      const itemTime =
        getTimestampMs(lead.lastMovedAt) ||
        getTimestampMs(lead.updatedAt) ||
        getTimestampMs(lead.createdAt);
      if (itemTime > (lastVisitedTimes[visitKey] || 0)) {
        hasNewByStage[stageId] = true;
      }
    }
  }

  for (const deletedLead of deletedProperties) {
    if (!isDeletedPropertyRecord(deletedLead)) continue;
    if (!matchesMultiLeadAgentFilter(deletedLead, agentSelection, leadAgentOptions)) continue;
    if (getRecordTransactionSection(deletedLead) !== activeTransactionSection) continue;
    countsByStage.Sterse = (countsByStage.Sterse || 0) + 1;
  }

  return PROPERTY_STAGE_TABS.map((tab) => ({
    id: tab.id,
    label: tab.label,
    count: serverCounts ? (serverCounts[tab.id] ?? 0) : (countsByStage[tab.id] || 0),
    hasIndicator: Boolean(hasNewByStage[tab.id]),
  }));
}

export function groupAndSortWorkspaceLeads(params: {
  leads: Lead[];
  deletedProperties?: Lead[];
  deletedRecords?: Lead[];
  remoteSearchLeads: Lead[];
  section: PropertyFilterSection;
  activeTransactionSection: TransactionSection;
  activeLeadStatusTab: LeadPipelineStatus;
  activeCerereStatusTab: CererePipelineStatus;
  activePropertyStageTab: PropertyStageTab;
  sortOption: SortOption;
  searchQuery: string;
  activeFilters: OlxLeadFilters;
  leadAgentOptions: LeadAgentOption[];
}): Record<string, Lead[]> {
  const {
    leads,
    deletedProperties = [],
    deletedRecords,
    remoteSearchLeads,
    section,
    activeTransactionSection,
    activeLeadStatusTab,
    activeCerereStatusTab,
    activePropertyStageTab,
    sortOption,
    searchQuery,
    activeFilters,
    leadAgentOptions,
  } = params;

  const effectiveDeletedPool = deletedRecords ?? deletedProperties;
  const isDeletedView =
    (section === "Proprietati" && activePropertyStageTab === "Sterse") ||
    (section === "Lead-uri" && activeLeadStatusTab === "Sterse") ||
    (section === "Cereri" && activeCerereStatusTab === "Sterse");

  const isSearching = searchQuery.trim().length >= 2;
  const searchPool = isDeletedView
    ? effectiveDeletedPool
    : isSearching && remoteSearchLeads.length > 0
      ? mergePaginatedItems(leads, remoteSearchLeads)
      : leads;

  const filtered = searchPool
    .filter((lead) => {
      if (getRecordTransactionSection(lead) !== activeTransactionSection) return false;
      if (section === "Lead-uri") {
        if (activeLeadStatusTab === "Sterse") {
          return isDeletedLeadRecord(lead);
        }
        if (!isClientLeadRecord(lead)) return false;
        return getLeadPipelineStatus(lead) === activeLeadStatusTab;
      }
      if (section === "Cereri") {
        if (activeCerereStatusTab === "Sterse") {
          return isDeletedCerereRecord(lead);
        }
        if (!isCerereRecord(lead)) return false;
        return getCererePipelineStatus(lead) === activeCerereStatusTab;
      }
      if (activePropertyStageTab === "Sterse") {
        return isDeletedPropertyRecord(lead);
      }
      if (!isPropertyRecord(lead)) return false;
      return getPropertyStage(lead) === activePropertyStageTab;
    })
    .filter((lead) => {
      if (!searchQuery.trim()) return true;
      return matchesLeadSearchQuery(lead, searchQuery);
    })
    .filter((lead) => {
      if (hasActiveOlxFilters(activeFilters)) {
        return matchesOlxLeadFilter(lead, activeFilters, leadAgentOptions);
      }
      return true;
    });

  const sorted = [...filtered].sort((a, b) => {
    if (sortOption === "newest") {
      const timeA = isDeletedView
        ? getTimestampMs(a.deletedAt) || getTimestampMs(a.updatedAt) || getTimestampMs(a.createdAt)
        : a.updatedAt?.toMillis?.() || getTimestampMs(a.updatedAt);
      const timeB = isDeletedView
        ? getTimestampMs(b.deletedAt) || getTimestampMs(b.updatedAt) || getTimestampMs(b.createdAt)
        : b.updatedAt?.toMillis?.() || getTimestampMs(b.updatedAt);
      return timeB - timeA;
    }
    if (sortOption === "oldest") {
      const timeA = isDeletedView
        ? getTimestampMs(a.deletedAt) || getTimestampMs(a.updatedAt) || getTimestampMs(a.createdAt)
        : a.updatedAt?.toMillis?.() || getTimestampMs(a.updatedAt);
      const timeB = isDeletedView
        ? getTimestampMs(b.deletedAt) || getTimestampMs(b.updatedAt) || getTimestampMs(b.createdAt)
        : b.updatedAt?.toMillis?.() || getTimestampMs(b.updatedAt);
      return timeA - timeB;
    }
    if (sortOption === "expensive") {
      return parsePrice(b.price) - parsePrice(a.price);
    }
    if (sortOption === "cheap") {
      return parsePrice(a.price) - parsePrice(b.price);
    }
    return 0;
  });

  const groups: Record<string, Lead[]> = {};
  sorted.forEach((lead) => {
    const groupKey =
      sortOption === "newest" || sortOption === "oldest"
        ? formatDateGroup(isDeletedView ? lead.deletedAt || lead.updatedAt : lead.updatedAt)
        : getPriceRange(parsePrice(lead.price));

    if (!groups[groupKey]) {
      groups[groupKey] = [];
    }
    groups[groupKey].push(lead);
  });

  return groups;
}

export function findAutoArchiveCandidates(leads: Lead[], now: Date = new Date()): Lead[] {
  const thirtyOneDaysAgo = new Date(now);
  thirtyOneDaysAgo.setDate(thirtyOneDaysAgo.getDate() - 31);

  return leads.filter((lead) => {
    if (!isPropertyRecord(lead)) return false;
    if (
      lead.status === "Arhiva" ||
      lead.status === "Arhivate" ||
      lead.status === "Convertite" ||
      lead.status === "Pierdute" ||
      lead.status === "Sterse"
    ) {
      return false;
    }

    if (!lead.createdAt && !lead.updatedAt) return false;

    let effectiveDate: Date | null = null;
    if (lead.createdAt) {
      if (lead.createdAt.toDate) effectiveDate = lead.createdAt.toDate();
      else if (typeof lead.createdAt.toMillis === "function") {
        effectiveDate = new Date(lead.createdAt.toMillis());
      } else if (lead.createdAt instanceof Date) effectiveDate = lead.createdAt;
      else if (typeof lead.createdAt === "string" || typeof lead.createdAt === "number") {
        effectiveDate = new Date(lead.createdAt);
      }
    }

    if (!effectiveDate && lead.updatedAt) {
      if (lead.updatedAt.toDate) effectiveDate = lead.updatedAt.toDate();
      else if (typeof lead.updatedAt.toMillis === "function") {
        effectiveDate = new Date(lead.updatedAt.toMillis());
      } else if (lead.updatedAt instanceof Date) effectiveDate = lead.updatedAt;
      else if (typeof lead.updatedAt === "string" || typeof lead.updatedAt === "number") {
        effectiveDate = new Date(lead.updatedAt);
      }
    }

    if (!effectiveDate || isNaN(effectiveDate.getTime())) return false;
    return effectiveDate < thirtyOneDaysAgo;
  });
}

export function findMatchingLeadForNotification(
  notification: AppNotification,
  leads: Lead[]
): Lead | undefined {
  let targetLead = leads.find(
    (l) =>
      (notification.entityId && l.id === notification.entityId) ||
      (notification.propertyId && l.propertyId === notification.propertyId)
  );

  if (!targetLead) {
    const idMatch = `${notification.title} ${notification.message}`.match(
      /#((?:RL|RR|RP|SL|SR|SP|LR|LB|RB|PR|PS|[PRL])[0-9]+)/i
    );
    if (idMatch && idMatch[1]) {
      const extractedId = idMatch[1].toUpperCase();
      targetLead = leads.find((l) => l.propertyId?.toUpperCase() === extractedId);
    }
  }

  if (!targetLead && notification.title) {
    targetLead = leads.find(
      (l) =>
        l.title &&
        (notification.title.includes(l.title) || notification.message?.includes(l.title))
    );
  }

  return targetLead;
}
