import type { Lead } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import {
  isCerereRecord,
  isClientLeadRecord,
} from "./leadClassificationUtils";
import {
  getContactDisplayName,
  getContactPhone,
  getStaffDisplayCode,
  getPropertyDisplayCode,
  type SelectedContactItem,
  type SelectedStaffItem,
  type SelectedPropertyItem,
} from "./entityDisplayHelpers";
import {
  areContactCodesEquivalent,
  areStaffCodesEquivalent,
  normalizeSequentialEntityCode,
  normalizeStaffCode,
  resolveContactDisplayCode,
} from "./entityIdFormat";
import { isPlaceholderText } from "./criteriaValueParsers";

export function resolveSelectedEntities(
  lead: Lead,
  savedPresentation: Record<string, Record<string, string> | undefined>,
  allContacts: Contact[],
  allStaff: StaffMember[],
  allProperties: Lead[]
) {
  const cf =
    lead.criteriiFormular ||
    ((lead.extractedData?.crmData as any)?.criteriiFormular as Lead["criteriiFormular"]);

  const resolveContactByIdOrCode = (key: string): SelectedContactItem | null => {
    const trimmed = key.trim();
    if (!trimmed) return null;
    const foundIdx = allContacts.findIndex(
      (c) => c.id === trimmed || areContactCodesEquivalent(c.contactId, trimmed)
    );
    if (foundIdx >= 0) {
      const found = allContacts[foundIdx];
      return {
        id: found.id || "",
        code: resolveContactDisplayCode(found.contactId, foundIdx),
        name: getContactDisplayName(found),
        phone: getContactPhone(found),
      };
    }
    return { id: "", code: resolveContactDisplayCode(trimmed) || trimmed, name: trimmed };
  };

  let selectedContacts: SelectedContactItem[] = [];
  if (Array.isArray(cf?.selectedContacts) && cf.selectedContacts.length > 0) {
    selectedContacts = cf.selectedContacts.map((item) => ({
      id: item.id || "",
      code: resolveContactDisplayCode(item.code) || item.code || "",
      name: item.name || item.code || "Contact",
      phone: item.phone || "",
    }));
  } else if (Array.isArray(lead.contactIds) && lead.contactIds.length > 0) {
    selectedContacts = lead.contactIds
      .map(resolveContactByIdOrCode)
      .filter((x): x is SelectedContactItem => Boolean(x));
  } else if (lead.contactId) {
    const matched = resolveContactByIdOrCode(lead.contactId);
    if (matched) {
      if (matched.name === matched.code && lead.ownerName && !isPlaceholderText(lead.ownerName)) {
        matched.name = lead.ownerName.trim();
        matched.phone =
          lead.ownerPhone && !isPlaceholderText(lead.ownerPhone) ? lead.ownerPhone.trim() : "";
      }
      selectedContacts = [matched];
    }
  } else if (lead.ownerName && !isPlaceholderText(lead.ownerName)) {
    selectedContacts = [
      {
        id: "",
        code: "",
        name: lead.ownerName.trim(),
        phone:
          lead.ownerPhone && !isPlaceholderText(lead.ownerPhone) ? lead.ownerPhone.trim() : "",
      },
    ];
  }

  let selectedAgent: SelectedStaffItem | null = null;
  const rawAgentId = (cf?.agentId || lead.agentId || "").trim();
  const rawAgentCodeRaw = (cf?.agentCode || lead.agentCode || "").trim();
  const rawAgentCode = normalizeStaffCode(rawAgentCodeRaw) || rawAgentCodeRaw;
  const rawAgentName = (cf?.agentName || lead.agent || "").trim();
  if (rawAgentId || rawAgentCode || (rawAgentName && !isPlaceholderText(rawAgentName))) {
    const matchedStaffIdx = allStaff.findIndex(
      (m, idx) =>
        (rawAgentId && m.id === rawAgentId) ||
        (rawAgentCode && areStaffCodesEquivalent(getStaffDisplayCode(m, idx), rawAgentCode)) ||
        (rawAgentName && (m.name || "").trim().toLowerCase() === rawAgentName.toLowerCase())
    );
    if (matchedStaffIdx >= 0) {
      const m = allStaff[matchedStaffIdx];
      selectedAgent = {
        id: m.id || "",
        code: getStaffDisplayCode(m, matchedStaffIdx),
        name: (m.name || rawAgentName || "Agent").trim(),
        role: m.role || cf?.agentRole,
        phone: m.phone || cf?.agentPhone,
        email: m.email || cf?.agentEmail || lead.agentEmail,
      };
    } else {
      selectedAgent = {
        id: rawAgentId,
        code: rawAgentCode,
        name: rawAgentName || rawAgentCode,
        role: cf?.agentRole,
        phone: cf?.agentPhone,
        email: cf?.agentEmail || lead.agentEmail,
      };
    }
  } else if (savedPresentation?.agent?.["ID și nume agent"]) {
    const rawPres = savedPresentation.agent["ID și nume agent"].trim();
    if (!isPlaceholderText(rawPres)) {
      const codeMatch = rawPres.match(/^#?([A-Za-z0-9_-]+)\s+(.+)$/);
      selectedAgent = codeMatch
        ? {
            id: "",
            code: normalizeStaffCode(codeMatch[1]) || codeMatch[1],
            name: codeMatch[2].trim(),
          }
        : { id: "", code: "", name: rawPres };
    }
  }

  const mapContactRefList = (
    cfList: SelectedContactItem[] | undefined,
    idList: string[] | undefined
  ): SelectedContactItem[] =>
    Array.isArray(cfList) && cfList.length > 0
      ? cfList.map((c) => ({
          id: c.id || "",
          code: resolveContactDisplayCode(c.code) || c.code || "",
          name: c.name || c.code || "Contact",
          phone: c.phone || "",
        }))
      : Array.isArray(idList)
        ? idList.map(resolveContactByIdOrCode).filter((x): x is SelectedContactItem => Boolean(x))
        : [];

  const resolvePropertyByIdOrCode = (key: string): SelectedPropertyItem | null => {
    const trimmed = key.trim();
    if (!trimmed) return null;
    const foundIdx = allProperties.findIndex((p) => p.id === trimmed || p.propertyId === trimmed);
    if (foundIdx >= 0) {
      const p = allProperties[foundIdx];
      const code = getPropertyDisplayCode(p, foundIdx);
      return {
        id: p.id || "",
        code,
        title: (p.title || `Proprietate #${code}`).trim(),
        zone: p.zone,
        price: p.price,
      };
    }
    return { id: "", code: normalizeSequentialEntityCode(trimmed) || trimmed, title: trimmed };
  };

  const mapPropertyRefList = (
    cfList: SelectedPropertyItem[] | undefined,
    idList: string[] | undefined
  ): SelectedPropertyItem[] =>
    Array.isArray(cfList) && cfList.length > 0
      ? cfList.map((p) => ({
          id: p.id || "",
          code: p.code || "",
          title: p.title || p.code || "Proprietate",
          zone: p.zone,
          price: p.price,
        }))
      : Array.isArray(idList)
        ? idList.map(resolvePropertyByIdOrCode).filter((x): x is SelectedPropertyItem => Boolean(x))
        : [];

  return {
    selectedContacts,
    selectedAgent,
    interesatiContacts: mapContactRefList(cf?.interesatiContacts, lead.interesatiContactIds),
    propuseContacts: mapContactRefList(cf?.propuseContacts, lead.propuseContactIds),
    interesatDeProperties: mapPropertyRefList(
      cf?.interesatDeProperties?.length
        ? cf.interesatDeProperties
        : ((lead as any)?.interesatDeProperties as SelectedPropertyItem[] | undefined),
      lead.interesatDePropertyIds
    ),
    propuseProperties: mapPropertyRefList(cf?.propuseProperties, lead.propusePropertyIds),
  };
}

export function deriveDomainExtraCriteriaFields(lead: Lead) {
  const crm = lead.extractedData?.crmData;
  const cf =
    lead.criteriiFormular || ((crm as any)?.criteriiFormular as Lead["criteriiFormular"]);
  const rawNotesCandidate = cf?.notes !== undefined ? cf.notes : lead.notes;
  const trimmedNotesCandidate = String(rawNotesCandidate || "").trim();
  const knownDescriptionNorm = String(
    crm?.descriere?.continut ||
      (lead.extractedData as any)?.markdownMarketing ||
      (lead.extractedData as any)?.originalDescription ||
      ""
  ).trim();
  const looksLikeLegacyAutoDescription =
    !trimmedNotesCandidate ||
    isPlaceholderText(trimmedNotesCandidate) ||
    trimmedNotesCandidate.startsWith("📌 ID") ||
    trimmedNotesCandidate.startsWith("Detalii proprietate:") ||
    (knownDescriptionNorm.length > 0 && trimmedNotesCandidate === knownDescriptionNorm);

  const legacyProfilTokens: string[] = [];
  const pushLegacyToken = (raw?: string | string[] | null) => {
    if (!raw) return;
    if (Array.isArray(raw)) {
      raw.forEach((item) => pushLegacyToken(item));
      return;
    }
    String(raw)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !isPlaceholderText(s))
      .forEach((s) => {
        if (!legacyProfilTokens.some((existing) => existing.toLowerCase() === s.toLowerCase())) {
          legacyProfilTokens.push(s);
        }
      });
  };
  if (!Array.isArray(cf?.chiriasDoritProfil)) {
    pushLegacyToken(cf?.profil);
    pushLegacyToken(cf?.cetatenieList);
    pushLegacyToken(cf?.cetatenie);
  }

  const savedPretCondSec = (lead.extractedData as any)?.presentationSections?.pret_conditii;
  const savedActeSec = (lead.extractedData as any)?.presentationSections?.acte;
  const savedIntermediereSec = (lead.extractedData as any)?.presentationSections?.intermediere;
  const cumparatorDoritPlata = Array.isArray(cf?.cumparatorDoritPlata)
    ? cf.cumparatorDoritPlata.map((v) => String(v).trim()).filter(Boolean)
    : [];

  return {
    notes: looksLikeLegacyAutoDescription ? "" : trimmedNotesCandidate,
    intermediereTip: String(
      cf?.intermediereTip || savedIntermediereSec?.["Tip intermediere"] || ""
    ).trim(),
    intermediereComision: String(
      cf?.intermediereComision || savedIntermediereSec?.["Comision intermediere"] || ""
    ).trim(),
    intermediereContract: String(
      cf?.intermediereContract || savedIntermediereSec?.["Contract reprezentare"] || ""
    ).trim(),
    intermediereContractFileUrl: String(cf?.intermediereContractFileUrl ?? "").trim(),
    intermediereContractFileKey: String(cf?.intermediereContractFileKey ?? "").trim(),
    intermediereContractFileName: String(cf?.intermediereContractFileName ?? "").trim(),
    intermediereContractIds: Array.isArray(cf?.intermediereContractIds)
      ? cf.intermediereContractIds
          .filter((item) => item && (item.contractCode || item.id))
          .map((item) => ({
            id: String(item.id || item.contractCode || "").trim(),
            contractCode: String(item.contractCode || item.id || "").trim(),
            templateName: item.templateName ? String(item.templateName).trim() : "",
            documentType: item.documentType ? String(item.documentType).trim() : "",
            status: item.status ? String(item.status).trim() : "",
          }))
      : [],
    intermediereObservatii: String(
      cf?.intermediereObservatii || savedIntermediereSec?.["Observații intermediere"] || ""
    ).trim(),
    chiriasDoritProfil: Array.isArray(cf?.chiriasDoritProfil)
      ? cf.chiriasDoritProfil.map((v) => String(v).trim()).filter(Boolean)
      : legacyProfilTokens,
    chiriasDoritCategoriiEvitat: Array.isArray(cf?.chiriasDoritCategoriiEvitat)
      ? cf.chiriasDoritCategoriiEvitat.map((v) => String(v).trim()).filter(Boolean)
      : [],
    chiriasDoritAnimale: String(cf?.chiriasDoritAnimale ?? cf?.animal ?? "").trim(),
    chiriasDoritFumatori: (() => {
      const raw = String(cf?.chiriasDoritFumatori ?? "").trim();
      const lower = raw.toLowerCase();
      if (isClientLeadRecord(lead) || isCerereRecord(lead)) {
        if (lower === "da" || lower === "acceptați" || lower === "acceptati") return "Da";
        if (lower === "nu" || lower === "neacceptați" || lower === "neacceptati") return "Nu";
        return raw;
      }
      if (lower === "da") return "Acceptați";
      if (lower === "nu") return "Neacceptați";
      return raw;
    })(),
    chiriasDoritDurataMinima: String(
      cf?.chiriasDoritDurataMinima ??
        cf?.contractDurata ??
        savedPretCondSec?.["Durată minimă contract"] ??
        savedActeSec?.["Condiții contractuale"] ??
        savedActeSec?.["Contract"] ??
        ""
    ).trim(),
    chiriasDoritObservatii: String(cf?.chiriasDoritObservatii ?? "").trim(),
    locatorProfilCategorie: String(cf?.locatorProfilCategorie ?? "").trim(),
    locatorProfilImplicare: String(cf?.locatorProfilImplicare ?? "").trim(),
    locatorProfilFlexibilitateNegociere: String(
      cf?.locatorProfilFlexibilitateNegociere ?? ""
    ).trim(),
    locatorProfilObservatii: String(cf?.locatorProfilObservatii ?? "").trim(),
    cumparatorDoritTipFinantare: (() => {
      const raw = cf?.cumparatorDoritTipFinantare;
      const list = Array.isArray(raw)
        ? raw.map((v) => String(v).trim()).filter(Boolean)
        : typeof raw === "string" && raw.trim()
          ? raw
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean)
          : cumparatorDoritPlata;
      const out: string[] = [];
      for (const item of list) {
        const lower = item.toLowerCase();
        if (lower.startsWith("mixt")) {
          if (!out.includes("Cash")) out.push("Cash");
          if (!out.includes("Credit ipotecar")) out.push("Credit ipotecar");
        } else if (!out.includes(item)) {
          out.push(item);
        }
      }
      return out;
    })(),
    cumparatorDoritSumaCash: String(cf?.cumparatorDoritSumaCash ?? "").trim(),
    cumparatorDoritSumaCredit: String(cf?.cumparatorDoritSumaCredit ?? "").trim(),
    cumparatorDoritStadiuFinantare: String(cf?.cumparatorDoritStadiuFinantare ?? "").trim(),
    cumparatorDoritPlata,
    cumparatorDoritTip: String(cf?.cumparatorDoritTip ?? "").trim(),
    cumparatorDoritTermenEliberare: String(cf?.cumparatorDoritTermenEliberare ?? "").trim(),
    cumparatorDoritObservatii: String(cf?.cumparatorDoritObservatii ?? "").trim(),
    acteTipProprietate: String(cf?.acteTipProprietate ?? "").trim(),
    acteCadastruIntabulare: String(cf?.acteCadastruIntabulare ?? "").trim(),
    acteCertificatEnergetic: String(cf?.acteCertificatEnergetic ?? "").trim(),
    acteSarciniIpoteci: String(cf?.acteSarciniIpoteci ?? "").trim(),
    acteObservatii: String(cf?.acteObservatii ?? "").trim(),
  };
}
