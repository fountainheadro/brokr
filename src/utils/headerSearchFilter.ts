import {
  type Lead,
  isClientLeadRecord,
  isCerereRecord,
  isPropertyRecord,
  getLeadRole,
  getPropertyStage,
} from "../services/leadsService";
import { matchesLeadSearchQuery } from "../core/crm/svc_lead-projection";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { DocumentItem } from "../services/documentService";
import type { Activity } from "../services/activityService";
import type { ContractTemplate, GeneratedContract } from "../types/contracts";
import {
  matchesActivitySearch,
  matchesContactSearch,
  matchesContractTemplateSearch,
  matchesDocumentItemSearch,
  matchesGeneratedContractSearch,
  matchesStaffSearch,
} from "./crmSearchMatcher";

const STAGE_ORDER: Record<string, number> = {
  Disponibile: 1,
  Prospectare: 2,
  Portofoliu: 3,
  Antecontract: 4,
  Convertite: 5,
  Pierdute: 6,
  Arhivate: 7,
};

export interface HeaderSearchResults {
  matchedProperties: Lead[];
  matchedLeads: Lead[];
  matchedCereri: Lead[];
  matchedContacts: Contact[];
  matchedPersonal: StaffMember[];
  matchedGeneratedContracts: GeneratedContract[];
  matchedContractTemplates: ContractTemplate[];
  matchedDocuments: DocumentItem[];
  matchedActivities: Activity[];
  totalResults: number;
}

export function filterHeaderSearchResults(params: {
  query: string;
  allLeads: Lead[];
  allContacts: Contact[];
  allPersonal: StaffMember[];
  allGeneratedContracts?: GeneratedContract[];
  allContractTemplates?: ContractTemplate[];
  allDocuments: DocumentItem[];
  allActivities: Activity[];
}): HeaderSearchResults {
  const {
    query,
    allLeads,
    allContacts,
    allPersonal,
    allGeneratedContracts = [],
    allContractTemplates = [],
    allDocuments,
    allActivities,
  } = params;
  const q = query.trim();
  if (!q) {
    return {
      matchedProperties: [],
      matchedLeads: [],
      matchedCereri: [],
      matchedContacts: [],
      matchedPersonal: [],
      matchedGeneratedContracts: [],
      matchedContractTemplates: [],
      matchedDocuments: [],
      matchedActivities: [],
      totalResults: 0,
    };
  }

  const matchedLeads = allLeads
    .filter((l) => isClientLeadRecord(l) && matchesLeadSearchQuery(l, q))
    .slice(0, 5);

  const matchedCereri = allLeads
    .filter(
      (l) =>
        isCerereRecord(l) &&
        getLeadRole(l) !== "Proprietar" &&
        matchesLeadSearchQuery(l, q)
    )
    .slice(0, 5);

  const matchedProperties = allLeads
    .filter((l) => isPropertyRecord(l) && matchesLeadSearchQuery(l, q))
    .sort((a, b) => (STAGE_ORDER[getPropertyStage(a)] || 99) - (STAGE_ORDER[getPropertyStage(b)] || 99))
    .slice(0, 5);

  const matchedContacts = allContacts
    .filter((c, idx) => matchesContactSearch(c, q, idx))
    .slice(0, 5);

  const matchedPersonal = allPersonal
    .filter((p, idx) => matchesStaffSearch(p, q, idx))
    .slice(0, 5);

  const matchedGeneratedContracts = allGeneratedContracts
    .filter((c) => matchesGeneratedContractSearch(c, q))
    .slice(0, 5);

  const matchedContractTemplates = allContractTemplates
    .filter((t) => matchesContractTemplateSearch(t, q))
    .slice(0, 4);

  const matchedDocuments = allDocuments
    .filter((d) => matchesDocumentItemSearch(d, q))
    .slice(0, 4);

  const matchedActivities = allActivities
    .filter((a) => matchesActivitySearch(a, q))
    .slice(0, 4);

  return {
    matchedProperties,
    matchedLeads,
    matchedCereri,
    matchedContacts,
    matchedPersonal,
    matchedGeneratedContracts,
    matchedContractTemplates,
    matchedDocuments,
    matchedActivities,
    totalResults:
      matchedProperties.length +
      matchedLeads.length +
      matchedCereri.length +
      matchedContacts.length +
      matchedPersonal.length +
      matchedGeneratedContracts.length +
      matchedContractTemplates.length +
      matchedDocuments.length +
      matchedActivities.length,
  };
}
