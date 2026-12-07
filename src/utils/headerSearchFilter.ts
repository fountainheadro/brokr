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
import { resolveContactDisplayCode, resolveStaffDisplayCode } from "./entityIdFormat";

const STAGE_ORDER: Record<string, number> = {
  Disponibile: 1,
  Prospectare: 2,
  Portofoliu: 3,
  Convertite: 4,
  Pierdute: 5,
  Arhivate: 6,
};

export interface HeaderSearchResults {
  matchedProperties: Lead[];
  matchedLeads: Lead[];
  matchedCereri: Lead[];
  matchedContacts: Contact[];
  matchedPersonal: StaffMember[];
  matchedDocuments: DocumentItem[];
  matchedActivities: Activity[];
  totalResults: number;
}

export function filterHeaderSearchResults(params: {
  query: string;
  allLeads: Lead[];
  allContacts: Contact[];
  allPersonal: StaffMember[];
  allDocuments: DocumentItem[];
  allActivities: Activity[];
}): HeaderSearchResults {
  const { query, allLeads, allContacts, allPersonal, allDocuments, allActivities } = params;
  const q = query.toLowerCase().trim();
  if (!q) {
    return {
      matchedProperties: [],
      matchedLeads: [],
      matchedCereri: [],
      matchedContacts: [],
      matchedPersonal: [],
      matchedDocuments: [],
      matchedActivities: [],
      totalResults: 0,
    };
  }

  const matchedLeads = allLeads
    .filter((l) => isClientLeadRecord(l) && matchesLeadSearchQuery(l, query))
    .slice(0, 5);

  const matchedCereri = allLeads
    .filter(
      (l) =>
        isCerereRecord(l) &&
        getLeadRole(l) !== "Proprietar" &&
        matchesLeadSearchQuery(l, query)
    )
    .slice(0, 5);

  const matchedProperties = allLeads
    .filter((l) => isPropertyRecord(l) && matchesLeadSearchQuery(l, query))
    .sort((a, b) => (STAGE_ORDER[getPropertyStage(a)] || 99) - (STAGE_ORDER[getPropertyStage(b)] || 99))
    .slice(0, 5);

  const matchedContacts = allContacts
    .filter((c, idx) => {
      const fullName = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
      const displayContactId = resolveContactDisplayCode(c.contactId, idx);
      return (
        fullName.includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.type || "").toLowerCase().includes(q) ||
        (c.propertyId || "").toLowerCase().includes(q) ||
        displayContactId.toLowerCase().includes(q) ||
        (c.contactId || "").toLowerCase().includes(q)
      );
    })
    .slice(0, 5);

  const matchedPersonal = allPersonal
    .filter((p, idx) => {
      const displayStaffId = resolveStaffDisplayCode(p.staffId, p.personalId, idx);
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.role || "").toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q) ||
        (p.email || "").toLowerCase().includes(q) ||
        (p.zone || "").toLowerCase().includes(q) ||
        displayStaffId.toLowerCase().includes(q) ||
        (p.staffId || "").toLowerCase().includes(q) ||
        (p.personalId || "").toLowerCase().includes(q)
      );
    })
    .slice(0, 5);

  const matchedDocuments = allDocuments
    .filter(
      (d) =>
        (d.title || "").toLowerCase().includes(q) ||
        (d.type || "").toLowerCase().includes(q) ||
        (d.propertyId || "").toLowerCase().includes(q) ||
        (d.clientId || "").toLowerCase().includes(q) ||
        (d.documentId || "").toLowerCase().includes(q)
    )
    .slice(0, 4);

  const matchedActivities = allActivities
    .filter((a) => {
      const displayId = a.activityId || (a as any).tourId || "";
      return (
        (a.clientName || "").toLowerCase().includes(q) ||
        (a.propertyId || "").toLowerCase().includes(q) ||
        (a.date || "").toLowerCase().includes(q) ||
        (a.staffName || "").toLowerCase().includes(q) ||
        (a.type || "").toLowerCase().includes(q) ||
        displayId.toLowerCase().includes(q)
      );
    })
    .slice(0, 4);

  return {
    matchedProperties,
    matchedLeads,
    matchedCereri,
    matchedContacts,
    matchedPersonal,
    matchedDocuments,
    matchedActivities,
    totalResults:
      matchedProperties.length +
      matchedLeads.length +
      matchedCereri.length +
      matchedContacts.length +
      matchedPersonal.length +
      matchedDocuments.length +
      matchedActivities.length,
  };
}
