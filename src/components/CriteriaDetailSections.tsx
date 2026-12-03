import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  User,
  UserCheck,
  Users,
  Send,
  Home,
  Building2,
  Compass,
  Bus,
  Pencil,
  Check,
  X,
  Loader2,
  Lock,
  MapPin,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  BuildingCategoryType,
  BUILDING_CATEGORY_OPTIONS,
  NUMAR_CAMERE_OPTIONS,
  NUMAR_BAI_OPTIONS,
  MOBILARE_UTILARE_OPTIONS,
  TIP_PARCARE_OPTIONS,
  NUMAR_LOCURI_PARCARE_OPTIONS,
  LIFT_OPTIONS,
  RAMPE_DIZABILITATI_OPTIONS,
  BLOC_SPATII_OPTIONS,
  BLOC_DOTARI_OPTIONS,
  BLOC_SERVICII_OPTIONS,
  PropertyCriteriaFormState,
  createInitialPropertyCriteriaState,
  MultiSelectDropdown,
  TagMultiSelect,
  type SelectedContactItem,
  type SelectedStaffItem,
  type SelectedPropertyItem,
} from "./PropertyCriteriaAccordionForm";
import {
  ContactTagsPicker,
  StaffSingleSelectPicker,
  PropertyTagsPicker,
  ReadOnlyEntityTags,
  getContactDisplayName,
  getContactPhone,
  getStaffDisplayCode,
  getPropertyDisplayCode,
} from "./EntityTagPickers";
import { ZONA_OPTIONS, COMPARTIMENTARE_OPTIONS, ETAJ_OPTIONS } from "../constants";
import { automationSettingsService } from "../services/automationSettingsService";
import {
  applySyncedTitleAndDescriptionToPatch,
  isNegativePropertyValue,
} from "../utils/titleAutomationEngine";
import { Lead, leadsService } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { InlineDetailField } from "./InlineDetailField";
import type { DescriptionPatternConfig } from "../core/automation/typ_title-automation";
import {
  ROMANIAN_CITIES,
  detectSelectedCity,
  getCityGeoProfile,
} from "../data/geoData";

export type CriteriaSectionKey =
  | "persoana"
  | "agent"
  | "interesati"
  | "propuse"
  | "imobil"
  | "bloc"
  | "imprejurimi"
  | "transport";

/** Full-width 4px-4px dashed horizontal divider matching the accordion/card border color (#e5e7eb) */
const SectionDashedDivider: React.FC<{ fullBleedClass?: string }> = ({
  fullBleedClass = "-mx-5 w-[calc(100%+2.5rem)]",
}) => (
  <div
    role="separator"
    aria-hidden="true"
    className={`${fullBleedClass} h-px bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]`}
  />
);

const normalizeBuildingType = (raw?: string | null): BuildingCategoryType => {
  const val = String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (val.includes("casa") || val.includes("vila")) return "Casa/Vila";
  if (val.includes("teren") && !val.includes("invest")) return "Teren";
  if (
    val.includes("comercial") ||
    val.includes("birou") ||
    val.includes("industrial") ||
    val.includes("hotel") ||
    val.includes("pensiune") ||
    val.includes("special") ||
    val.includes("spatiu")
  ) {
    return "Spatiu Comercial";
  }
  return "Apartament";
};

const isPlaceholderText = (raw: unknown): boolean => {
  if (raw === null || raw === undefined) return true;
  const s = String(raw).trim().toLowerCase();
  if (!s) return true;
  return (
    s === "-" ||
    s === "n/a" ||
    s === "nespecificat" ||
    s === "nespecificata" ||
    s === "nespecificată"
  );
};

const splitCleanTagList = (rawList: unknown, rawText?: unknown): string[] => {
  if (Array.isArray(rawList) && rawList.length > 0) {
    return rawList
      .map((item) => String(item || "").trim())
      .filter((item) => !isPlaceholderText(item));
  }
  if (typeof rawText === "string" && !isPlaceholderText(rawText)) {
    return rawText
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter((s) => !isPlaceholderText(s));
  }
  return [];
};

const parseRangePair = (raw?: unknown): [string, string] => {
  if (raw === null || raw === undefined) return ["", ""];
  const s = String(raw)
    .replace(/\b(?:mp|m2|€|eur|euro|lei|ron)\b/gi, "")
    .replace(/€/g, "")
    .trim();
  if (!s || s === "-" || s.toUpperCase() === "N/A") return ["", ""];

  const minOnly = s.match(/^min\.?\s*([\d.,]+)/i);
  if (minOnly) return [minOnly[1].trim(), ""];

  const maxOnly = s.match(/^max\.?\s*([\d.,]+)/i);
  if (maxOnly) return ["", maxOnly[1].trim()];

  const rangeMatch = s.match(/^([\d.,]+)\s*[-–]\s*([\d.,]+)/);
  if (rangeMatch) return [rangeMatch[1].trim(), rangeMatch[2].trim()];

  const singleMatch = s.match(/([\d.,]+)/);
  if (singleMatch) return [singleMatch[1].trim(), ""];

  return ["", ""];
};

const parseRoomsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = NUMAR_CAMERE_OPTIONS.find(
      (opt) => opt.toLowerCase() === part.toLowerCase()
    );
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const lower = part.toLowerCase();
    if (lower.includes("garsonier") || lower.includes("studio") || /^1\b/.test(lower)) {
      if (!out.includes("1 cameră / Garsonieră")) out.push("1 cameră / Garsonieră");
    } else if (/^2\b/.test(lower)) {
      if (!out.includes("2 camere")) out.push("2 camere");
    } else if (/^3\b/.test(lower)) {
      if (!out.includes("3 camere")) out.push("3 camere");
    } else if (/^4\b/.test(lower)) {
      if (!out.includes("4 camere")) out.push("4 camere");
    } else {
      const m = lower.match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        const mapped =
          n <= 1
            ? "1 cameră / Garsonieră"
            : n === 2
              ? "2 camere"
              : n === 3
                ? "3 camere"
                : n === 4
                  ? "4 camere"
                  : "5+ camere";
        if (!out.includes(mapped)) out.push(mapped);
      }
    }
  }
  return out;
};

const parseBathsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = NUMAR_BAI_OPTIONS.find(
      (opt) => opt.toLowerCase() === part.toLowerCase()
    );
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const m = part.match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      const mapped =
        n <= 1 ? "1 baie" : n === 2 ? "2 băi" : n === 3 ? "3 băi" : "4+ băi";
      if (!out.includes(mapped)) out.push(mapped);
    }
  }
  return out;
};

const parseFloorsToOptions = (raw?: unknown): string[] => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s || s === "-") return [];
  const parts = s
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const exact = ETAJ_OPTIONS.find((opt) => opt.toLowerCase() === part.toLowerCase());
    if (exact) {
      if (!out.includes(exact)) out.push(exact);
      continue;
    }
    const lower = part.toLowerCase();
    if (lower.includes("parter")) {
      if (!out.includes("Parter")) out.push("Parter");
    } else if (lower.includes("demisol")) {
      if (!out.includes("Demisol")) out.push("Demisol");
    } else if (lower.includes("mansard")) {
      if (!out.includes("Mansarda")) out.push("Mansarda");
    } else {
      const m = part.match(/(\d+)/);
      if (m) {
        const candidate = `Etaj ${m[1]}`;
        const matched = ETAJ_OPTIONS.find((opt) => opt.toLowerCase() === candidate.toLowerCase());
        if (matched && !out.includes(matched)) out.push(matched);
      }
    }
  }
  return out;
};

const matchOptionInsensitive = (
  raw: unknown,
  allowed: readonly string[]
): string => {
  if (!raw) return "";
  const val = String(raw).trim();
  if (!val) return "";
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const target = norm(val);
  const exact = allowed.find((opt) => norm(opt) === target);
  if (exact) return exact;
  const partial = allowed.find(
    (opt) => target.includes(norm(opt)) || norm(opt).includes(target)
  );
  return partial || "";
};

const formatRange = (minVal: string, maxVal: string, suffix = ""): string => {
  const a = minVal.trim();
  const b = maxVal.trim();
  if (a && b) return `${a} - ${b}${suffix}`;
  if (a) return `min. ${a}${suffix}`;
  if (b) return `max. ${b}${suffix}`;
  return "";
};

export function getCriteriaSectionTitles(params: {
  mode: "lead" | "property";
  role: "Chirias" | "Cumparator";
  buildingType: BuildingCategoryType;
}): {
  persoanaTitle: string;
  agentTitle: string;
  interesatiTitle: string;
  propuseTitle: string;
  imobilTitle: string;
  blocTitle: string;
  imprejurimiTitle: string;
  transportTitle: string;
} {
  const { mode, role, buildingType } = params;
  const persoanaTitle =
    mode === "property"
      ? role === "Chirias"
        ? "Informații Proprietar"
        : "Informații Vânzător"
      : role === "Chirias"
        ? "Informații Chiriaș"
        : "Informații Cumpărător";

  const imobilTitle =
    buildingType === "Casa/Vila"
      ? "Informații Casă / Vilă"
      : buildingType === "Teren"
        ? "Informații Teren"
        : buildingType === "Spatiu Comercial"
          ? "Informații Spațiu Comercial"
          : "Informații Apartament";

  return {
    persoanaTitle,
    agentTitle: "Agent",
    interesatiTitle: mode === "property" ? "Interesați" : "Interesat de",
    propuseTitle: "Propuse",
    imobilTitle,
    blocTitle: "Informații Bloc",
    imprejurimiTitle: "Informații Împrejurimi",
    transportTitle: "Informații Transport",
  };
}

export function derivePropertyCriteriaStateFromLead(
  lead: Lead,
  lookups?: {
    contacts?: Contact[];
    staffMembers?: StaffMember[];
    properties?: Lead[];
  }
): PropertyCriteriaFormState {
  const base = createInitialPropertyCriteriaState();
  const cf = lead.criteriiFormular;
  const crm = lead.extractedData?.crmData;
  const detalii = crm?.caracteristici?.detalii as any;
  const suprafete = crm?.caracteristici?.suprafete as any;
  const alteDetalii = crm?.caracteristici?.alteDetalii as any;
  const dotariCrm = (crm as any)?.dotari || (crm?.utilitati as any)?.dotari || {};
  const savedPresentation = ((lead.extractedData as any)?.presentationSections || {}) as Record<
    string,
    Record<string, string> | undefined
  >;

  const allContacts = lookups?.contacts || [];
  const allStaff = lookups?.staffMembers || [];
  const allProperties = lookups?.properties || [];

  const buildingType: BuildingCategoryType = normalizeBuildingType(
    cf?.buildingType ||
      lead.buildingType ||
      crm?.detaliiGenerale?.categoria ||
      lead.categoria
  );

  // 1. Selected Contacts (Informații Vânzător / Proprietar / Chiriaș / Cumpărător)
  const resolveContactByIdOrCode = (key: string): SelectedContactItem | null => {
    const trimmed = key.trim();
    if (!trimmed) return null;
    const foundIdx = allContacts.findIndex(
      (c) => c.id === trimmed || c.contactId === trimmed
    );
    if (foundIdx >= 0) {
      const found = allContacts[foundIdx];
      return {
        id: found.id || "",
        code: (found.contactId || `C${foundIdx + 1}`).trim(),
        name: getContactDisplayName(found),
        phone: getContactPhone(found),
      };
    }
    return { id: "", code: trimmed, name: trimmed };
  };

  let selectedContacts: SelectedContactItem[] = [];
  if (Array.isArray(cf?.selectedContacts) && cf.selectedContacts.length > 0) {
    selectedContacts = cf.selectedContacts.map((item) => ({
      id: item.id || "",
      code: item.code || "",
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
      if (
        matched.name === matched.code &&
        lead.ownerName &&
        !isPlaceholderText(lead.ownerName)
      ) {
        matched.name = lead.ownerName.trim();
        matched.phone =
          lead.ownerPhone && !isPlaceholderText(lead.ownerPhone)
            ? lead.ownerPhone.trim()
            : "";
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
          lead.ownerPhone && !isPlaceholderText(lead.ownerPhone)
            ? lead.ownerPhone.trim()
            : "",
      },
    ];
  }

  // 2. Selected Agent (single staff member)
  let selectedAgent: SelectedStaffItem | null = null;
  const rawAgentId = (cf?.agentId || lead.agentId || "").trim();
  const rawAgentCode = (cf?.agentCode || lead.agentCode || "").trim();
  const rawAgentName = (cf?.agentName || lead.agent || "").trim();
  if (rawAgentId || rawAgentCode || (rawAgentName && !isPlaceholderText(rawAgentName))) {
    const matchedStaffIdx = allStaff.findIndex(
      (m, idx) =>
        (rawAgentId && m.id === rawAgentId) ||
        (rawAgentCode && getStaffDisplayCode(m, idx) === rawAgentCode) ||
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
        ? { id: "", code: codeMatch[1], name: codeMatch[2].trim() }
        : { id: "", code: "", name: rawPres };
    }
  }

  // 3 & 4. Interesați / Propuse (Contacts for property, Properties for lead)
  const interesatiContacts: SelectedContactItem[] =
    Array.isArray(cf?.interesatiContacts) && cf.interesatiContacts.length > 0
      ? cf.interesatiContacts.map((c) => ({
          id: c.id || "",
          code: c.code || "",
          name: c.name || c.code || "Contact",
          phone: c.phone || "",
        }))
      : Array.isArray(lead.interesatiContactIds)
        ? lead.interesatiContactIds
            .map(resolveContactByIdOrCode)
            .filter((x): x is SelectedContactItem => Boolean(x))
        : [];

  const propuseContacts: SelectedContactItem[] =
    Array.isArray(cf?.propuseContacts) && cf.propuseContacts.length > 0
      ? cf.propuseContacts.map((c) => ({
          id: c.id || "",
          code: c.code || "",
          name: c.name || c.code || "Contact",
          phone: c.phone || "",
        }))
      : Array.isArray(lead.propuseContactIds)
        ? lead.propuseContactIds
            .map(resolveContactByIdOrCode)
            .filter((x): x is SelectedContactItem => Boolean(x))
        : [];

  const resolvePropertyByIdOrCode = (key: string): SelectedPropertyItem | null => {
    const trimmed = key.trim();
    if (!trimmed) return null;
    const foundIdx = allProperties.findIndex(
      (p) => p.id === trimmed || p.propertyId === trimmed
    );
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
    return { id: "", code: trimmed, title: trimmed };
  };

  const interesatDeProperties: SelectedPropertyItem[] =
    Array.isArray(cf?.interesatDeProperties) && cf.interesatDeProperties.length > 0
      ? cf.interesatDeProperties.map((p) => ({
          id: p.id || "",
          code: p.code || "",
          title: p.title || p.code || "Proprietate",
          zone: p.zone,
          price: p.price,
        }))
      : Array.isArray(lead.interesatDePropertyIds)
        ? lead.interesatDePropertyIds
            .map(resolvePropertyByIdOrCode)
            .filter((x): x is SelectedPropertyItem => Boolean(x))
        : [];

  const propuseProperties: SelectedPropertyItem[] =
    Array.isArray(cf?.propuseProperties) && cf.propuseProperties.length > 0
      ? cf.propuseProperties.map((p) => ({
          id: p.id || "",
          code: p.code || "",
          title: p.title || p.code || "Proprietate",
          zone: p.zone,
          price: p.price,
        }))
      : Array.isArray(lead.propusePropertyIds)
        ? lead.propusePropertyIds
            .map(resolvePropertyByIdOrCode)
            .filter((x): x is SelectedPropertyItem => Boolean(x))
        : [];

  // 5. Informații Apartament
  const crmZona: unknown = crm?.detaliiGenerale?.localizare?.zona;
  const rawZoneList: string[] =
    Array.isArray(cf?.zoneList) && cf.zoneList.length > 0
      ? cf.zoneList
      : Array.isArray(lead.zoneList) && lead.zoneList.length > 0
        ? lead.zoneList
        : Array.isArray(crmZona)
          ? crmZona.map((z) => String(z).trim()).filter((z) => !isPlaceholderText(z))
          : typeof crmZona === "string" && !isPlaceholderText(crmZona)
            ? crmZona
                .split(",")
                .map((z) => z.trim())
                .filter((z) => !isPlaceholderText(z))
            : lead.zone && !isPlaceholderText(lead.zone)
              ? lead.zone
                  .split(",")
                  .map((z) => z.trim())
                  .filter((z) => !isPlaceholderText(z))
              : [];

  const selectedRooms =
    Array.isArray(cf?.selectedRooms) && cf.selectedRooms.length > 0
      ? cf.selectedRooms
      : Array.isArray(lead.selectedRooms) && lead.selectedRooms.length > 0
        ? lead.selectedRooms
        : parseRoomsToOptions(
            savedPresentation?.configuratie?.["Camere"] ||
              savedPresentation?.configuratie?.["Număr camere"] ||
              lead.rooms ||
              detalii?.camere
          );

  const selectedBaths =
    Array.isArray(cf?.selectedBaths) && cf.selectedBaths.length > 0
      ? cf.selectedBaths
      : Array.isArray(lead.selectedBaths) && lead.selectedBaths.length > 0
        ? lead.selectedBaths
        : parseBathsToOptions(
            savedPresentation?.configuratie?.["Băi"] ||
              savedPresentation?.configuratie?.["Număr băi"] ||
              lead.baths ||
              detalii?.bai
          );

  const selectedFloors =
    Array.isArray(cf?.selectedFloors) && cf.selectedFloors.length > 0
      ? cf.selectedFloors
      : Array.isArray(lead.selectedFloors) && lead.selectedFloors.length > 0
        ? lead.selectedFloors
        : parseFloorsToOptions(
            savedPresentation?.configuratie?.["Etaj"] ||
              savedPresentation?.configuratie?.["Etaj apartament"] ||
              lead.floor ||
              detalii?.etaj
          );

  const totalFloorsRaw =
    cf?.totalFloors ??
    lead.totalFloors ??
    savedPresentation?.configuratie?.["Etaje bloc"] ??
    savedPresentation?.configuratie?.["Etaje total bloc"] ??
    detalii?.totalEtaje ??
    alteDetalii?.niveluriConstructie ??
    "";
  const totalFloors = isPlaceholderText(totalFloorsRaw) ? "" : String(totalFloorsRaw).trim();

  const rawMobilare =
    cf?.mobilare ||
    lead.mobilare ||
    savedPresentation?.configuratie?.["Mobilare"] ||
    (Array.isArray(dotariCrm?.mobilat) ? dotariCrm.mobilat[0] : dotariCrm?.mobilat) ||
    "";
  let mobilare = matchOptionInsensitive(rawMobilare, MOBILARE_UTILARE_OPTIONS);
  if (!mobilare && rawMobilare && !isPlaceholderText(rawMobilare)) {
    const low = String(rawMobilare).toLowerCase();
    if (low.includes("complet") || low.includes("lux") || low.includes("modern"))
      mobilare = "Completă";
    else if (low.includes("partial") || low.includes("parțial")) mobilare = "Parțială";
    else if (low.includes("nemobilat") || low.includes("fara") || low.includes("fără"))
      mobilare = "Fără";
  }

  const rawUtilare =
    cf?.utilare ||
    lead.utilare ||
    savedPresentation?.configuratie?.["Utilare"] ||
    dotariCrm?.utilare ||
    "";
  const utilare = matchOptionInsensitive(rawUtilare, MOBILARE_UTILARE_OPTIONS);

  const tipParcare = matchOptionInsensitive(
    cf?.tipParcare ||
      lead.tipParcare ||
      savedPresentation?.configuratie?.["Tip parcare"] ||
      dotariCrm?.tipParcare,
    TIP_PARCARE_OPTIONS
  );

  let numarLocuriParcare = matchOptionInsensitive(
    cf?.numarLocuriParcare ||
      lead.numarLocuriParcare ||
      savedPresentation?.configuratie?.["Locuri parcare"] ||
      savedPresentation?.configuratie?.["Număr locuri parcare"] ||
      dotariCrm?.numarLocuriParcare,
    NUMAR_LOCURI_PARCARE_OPTIONS
  );
  if (!numarLocuriParcare) {
    const rawParc = lead.parcare || detalii?.parcari;
    if (rawParc !== undefined && rawParc !== null && !isPlaceholderText(rawParc)) {
      const m = String(rawParc).match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        numarLocuriParcare =
          n === 0 ? "Fără" : n === 1 ? "1 loc" : `${Math.min(5, n)} locuri`;
      } else {
        numarLocuriParcare = matchOptionInsensitive(rawParc, NUMAR_LOCURI_PARCARE_OPTIONS);
      }
    }
  }

  const [fallbackAnMin, fallbackAnMax] = parseRangePair(
    lead.constructionYear || detalii?.anConstructie || alteDetalii?.anConstructie
  );
  const anConstructieMin = String(
    cf?.anConstructieMin ??
      lead.anConstructieMin ??
      (isPlaceholderText(savedPresentation?.configuratie?.["Anul construcției minim"])
        ? undefined
        : savedPresentation?.configuratie?.["Anul construcției minim"]) ??
      fallbackAnMin ??
      ""
  ).trim();
  const anConstructieMax = String(
    cf?.anConstructieMax ??
      lead.anConstructieMax ??
      (isPlaceholderText(savedPresentation?.configuratie?.["Anul construcției maxim"])
        ? undefined
        : savedPresentation?.configuratie?.["Anul construcției maxim"]) ??
      fallbackAnMax ??
      ""
  ).trim();

  const [fallbackUtilaMin, fallbackUtilaMax] = parseRangePair(
    suprafete?.utila ?? (lead.usefulArea ? String(lead.usefulArea) : "")
  );
  const stripMp = (v: unknown) =>
    isPlaceholderText(v) ? "" : String(v).replace(/\s*mp$/i, "").trim();
  const suprafataUtilaMin = String(
    cf?.suprafataUtilaMin ??
      lead.suprafataUtilaMin ??
      (stripMp(savedPresentation?.configuratie?.["Suprafață utilă minimă (mp)"]) || undefined) ??
      fallbackUtilaMin ??
      ""
  ).trim();
  const suprafataUtilaMax = String(
    cf?.suprafataUtilaMax ??
      lead.suprafataUtilaMax ??
      (stripMp(savedPresentation?.configuratie?.["Suprafață utilă maximă (mp)"]) || undefined) ??
      fallbackUtilaMax ??
      ""
  ).trim();

  const [fallbackConstrMin, fallbackConstrMax] = parseRangePair(suprafete?.construita);
  const suprafataConstruitaMin = String(
    cf?.suprafataConstruitaMin ??
      lead.suprafataConstruitaMin ??
      (stripMp(savedPresentation?.configuratie?.["Suprafață construită minimă (mp)"]) || undefined) ??
      fallbackConstrMin ??
      ""
  ).trim();
  const suprafataConstruitaMax = String(
    cf?.suprafataConstruitaMax ??
      lead.suprafataConstruitaMax ??
      (stripMp(savedPresentation?.configuratie?.["Suprafață construită maximă (mp)"]) || undefined) ??
      fallbackConstrMax ??
      ""
  ).trim();

  // 6. Informații Bloc
  const lift = matchOptionInsensitive(
    cf?.lift || lead.lift || savedPresentation?.bloc?.["Lift"] || alteDetalii?.lift,
    LIFT_OPTIONS
  );
  const rampeDizabilitati = matchOptionInsensitive(
    cf?.rampeDizabilitati ||
      lead.rampeDizabilitati ||
      savedPresentation?.bloc?.["Rampe persoane dizabilități"] ||
      alteDetalii?.rampeDizabilitati,
    RAMPE_DIZABILITATI_OPTIONS
  );
  const blocAccesRaw = cf?.blocAcces ?? savedPresentation?.bloc?.["Acces"] ?? "";
  const blocAcces = isPlaceholderText(blocAccesRaw) ? "" : String(blocAccesRaw).trim();

  const blocSpatiiList = splitCleanTagList(
    cf?.blocSpatiiList,
    cf?.blocSpatii ?? savedPresentation?.bloc?.["Spații"]
  );
  const blocDotariList = splitCleanTagList(
    cf?.blocDotariList,
    cf?.blocDotari ?? savedPresentation?.bloc?.["Dotări"]
  );
  const blocServiciiList = splitCleanTagList(
    cf?.blocServiciiList,
    cf?.blocServicii ?? savedPresentation?.bloc?.["Servicii"]
  );

  // 7. Informații Împrejurimi
  const cleanImprejurimi = (val: unknown) =>
    isPlaceholderText(val) ? "" : String(val).trim();

  const imprejurimiEducatie = cleanImprejurimi(
    cf?.imprejurimiEducatie ?? savedPresentation?.imprejurimi?.["Educație"]
  );
  const imprejurimiComert = cleanImprejurimi(
    cf?.imprejurimiComert ?? savedPresentation?.imprejurimi?.["Comerț"]
  );
  const imprejurimiBenzinarii = cleanImprejurimi(
    cf?.imprejurimiBenzinarii ?? savedPresentation?.imprejurimi?.["Benzinării"]
  );
  const imprejurimiSanatate = cleanImprejurimi(
    cf?.imprejurimiSanatate ?? savedPresentation?.imprejurimi?.["Sănătate"]
  );
  const imprejurimiRelaxare = cleanImprejurimi(
    cf?.imprejurimiRelaxare ?? savedPresentation?.imprejurimi?.["Relaxare"]
  );
  const imprejurimiDivertisment = cleanImprejurimi(
    cf?.imprejurimiDivertisment ?? savedPresentation?.imprejurimi?.["Divertisment"]
  );
  const imprejurimiObiective = cleanImprejurimi(
    cf?.imprejurimiObiective ?? savedPresentation?.imprejurimi?.["Obiective"]
  );

  // 8. Informații Transport
  const transportTramvaie = splitCleanTagList(
    cf?.transportTramvaie,
    savedPresentation?.transport?.["Tramvaie"] ?? savedPresentation?.transport?.["Tramvai"]
  );
  const transportAutobuze = splitCleanTagList(
    cf?.transportAutobuze,
    savedPresentation?.transport?.["Autobuze"] ?? savedPresentation?.transport?.["Autobuz"]
  );
  const transportTroleibuze = splitCleanTagList(
    cf?.transportTroleibuze,
    savedPresentation?.transport?.["Troleibuze"] ?? savedPresentation?.transport?.["Troleibuz"]
  );
  const transportMetrou = splitCleanTagList(
    cf?.transportMetrou,
    savedPresentation?.transport?.["Metrou"]
  );

  return {
    ...base,
    clientName:
      selectedContacts.length > 0
        ? selectedContacts.map((c) => c.name).join(", ")
        : lead.ownerName && !isPlaceholderText(lead.ownerName)
          ? lead.ownerName
          : "",
    clientPhone:
      selectedContacts.length > 0
        ? selectedContacts.map((c) => c.phone).filter(Boolean).join(", ")
        : lead.ownerPhone && !isPlaceholderText(lead.ownerPhone)
          ? lead.ownerPhone
          : "",
    selectedContacts,
    selectedAgent,
    interesatiContacts,
    propuseContacts,
    interesatDeProperties,
    propuseProperties,
    buildingType,
    compartimentare: matchOptionInsensitive(
      cf?.compartimentare ||
        lead.compartimentare ||
        savedPresentation?.configuratie?.["Compartimentare"] ||
        detalii?.compartimentare,
      COMPARTIMENTARE_OPTIONS
    ),
    selectedRooms,
    selectedBaths,
    selectedFloors,
    totalFloors,
    mobilare,
    utilare,
    tipParcare,
    numarLocuriParcare,
    propertyCountry: "România",
    propertyCity: detectSelectedCity({
      propertyCity: cf?.propertyCity || savedPresentation?.configuratie?.["Oraș"],
      localizareOras: (crm?.detaliiGenerale?.localizare as any)?.oras,
      zoneList: rawZoneList,
      fallbackZone: lead.zone,
    }),
    zoneList: rawZoneList,
    anConstructieMin,
    anConstructieMax,
    suprafataUtilaMin,
    suprafataUtilaMax,
    suprafataConstruitaMin,
    suprafataConstruitaMax,
    lift,
    rampeDizabilitati,
    blocAcces,
    blocSpatii: blocSpatiiList.join(", "),
    blocSpatiiList,
    blocDotari: blocDotariList.join(", "),
    blocDotariList,
    blocServicii: blocServiciiList.join(", "),
    blocServiciiList,
    imprejurimiEducatie,
    imprejurimiComert,
    imprejurimiBenzinarii,
    imprejurimiSanatate,
    imprejurimiRelaxare,
    imprejurimiDivertisment,
    imprejurimiObiective,
    transportTramvaie,
    transportAutobuze,
    transportTroleibuze,
    transportMetrou,
  };
}

function buildLeadUpdatePatch(params: {
  lead: Lead;
  state: PropertyCriteriaFormState;
  mode: "lead" | "property";
}): Partial<Lead> {
  const { lead, state, mode } = params;
  const isProperty = mode === "property";

  const categoryDisplay =
    state.buildingType === "Casa/Vila"
      ? "Casă / Vilă"
      : state.buildingType === "Spatiu Comercial"
        ? "Spațiu Comercial"
        : state.buildingType;

  const zoneStr = state.zoneList.join(", ") || lead.zone || "București";
  const realZoneStr = state.zoneList.join(", ");
  const roomsStr = state.selectedRooms.join(", ");
  const bathsStr = state.selectedBaths.join(", ");
  const floorStr = state.selectedFloors.join(", ");
  const isNegativeParcare =
    isNegativePropertyValue(state.tipParcare) ||
    isNegativePropertyValue(state.numarLocuriParcare);
  const parcareSummary = isNegativeParcare
    ? state.tipParcare || "Fără"
    : [state.tipParcare, state.numarLocuriParcare].filter(Boolean).join(" • ");

  const anMin = state.anConstructieMin.trim();
  const anMax = state.anConstructieMax.trim();
  const utilaMin = state.suprafataUtilaMin.trim();
  const utilaMax = state.suprafataUtilaMax.trim();
  const constrMin = state.suprafataConstruitaMin.trim();
  const constrMax = state.suprafataConstruitaMax.trim();

  const anConstructieValue = formatRange(anMin, anMax);
  const utilaRange = formatRange(utilaMin, utilaMax, " mp");
  const constrRange = formatRange(constrMin, constrMax, " mp");
  const parsedUsefulArea = parseFloat(utilaMin || utilaMax);

  const blocSpatiiStr = state.blocSpatiiList.join(", ");
  const blocDotariStr = state.blocDotariList.join(", ");
  const blocServiciiStr = state.blocServiciiList.join(", ");

  const agentDisplay = state.selectedAgent
    ? [state.selectedAgent.code ? `#${state.selectedAgent.code}` : "", state.selectedAgent.name]
        .filter(Boolean)
        .join(" ")
    : "";

  const ownerName =
    state.selectedContacts.length > 0
      ? state.selectedContacts.map((c) => c.name).join(", ")
      : "";
  const ownerPhone =
    state.selectedContacts.length > 0
      ? state.selectedContacts.map((c) => c.phone).filter(Boolean).join(", ")
      : "";

  const existingCf = lead.criteriiFormular;
  const criteriiFormular = {
    minBudget: existingCf?.minBudget ?? "",
    maxBudget: existingCf?.maxBudget ?? "",
    modalitateAchizitie: existingCf?.modalitateAchizitie ?? "",
    cetatenie: existingCf?.cetatenie ?? "",
    animal: existingCf?.animal ?? "",
    terenCategorie: existingCf?.terenCategorie ?? "Construcții",
    terenClasificare: existingCf?.terenClasificare ?? "Intravilan",
    comercialCategorie: existingCf?.comercialCategorie ?? "Comercial",
    casaSubsol: existingCf?.casaSubsol ?? false,
    casaDemisol: existingCf?.casaDemisol ?? false,
    casaParter: existingCf?.casaParter ?? true,
    casaEtajePesteParter: existingCf?.casaEtajePesteParter ?? "",
    propertyTitle: existingCf?.propertyTitle ?? "",
    requirements: existingCf?.requirements ?? "",
    suprafataCurteMin: existingCf?.suprafataCurteMin ?? "",
    suprafataCurteMax: existingCf?.suprafataCurteMax ?? "",
    suprafataTerenMin: existingCf?.suprafataTerenMin ?? "",
    suprafataTerenMax: existingCf?.suprafataTerenMax ?? "",
    frontStradal: existingCf?.frontStradal ?? "",
    stareInterior: existingCf?.stareInterior ?? "",
    sistemIncalzire: existingCf?.sistemIncalzire ?? "",
    metodaIncalzire: existingCf?.metodaIncalzire ?? "",
    gradina: existingCf?.gradina ?? "",
    balcoaneTeraseLogii: existingCf?.balcoaneTeraseLogii ?? [],
    utilitati: existingCf?.utilitati ?? [],
    serviciiImobil: existingCf?.serviciiImobil ?? [],
    ...(existingCf || {}),
    buildingType: state.buildingType,
    compartimentare: state.compartimentare,
    selectedRooms: [...state.selectedRooms],
    selectedBaths: [...state.selectedBaths],
    selectedFloors: [...state.selectedFloors],
    totalFloors: state.totalFloors.trim(),
    mobilare: state.mobilare,
    utilare: state.utilare,
    tipParcare: state.tipParcare,
    numarLocuriParcare: state.numarLocuriParcare,
    zoneList: [...state.zoneList],
    anConstructieMin: anMin,
    anConstructieMax: anMax,
    suprafataUtilaMin: utilaMin,
    suprafataUtilaMax: utilaMax,
    suprafataConstruitaMin: constrMin,
    suprafataConstruitaMax: constrMax,
    lift: state.lift,
    rampeDizabilitati: state.rampeDizabilitati,
    selectedContacts: [...state.selectedContacts],
    agentId: state.selectedAgent?.id || "",
    agentCode: state.selectedAgent?.code || "",
    agentName: state.selectedAgent?.name || "",
    agentRole: state.selectedAgent?.role || "",
    agentPhone: state.selectedAgent?.phone || "",
    agentEmail: state.selectedAgent?.email || "",
    interesatiContacts: [...state.interesatiContacts],
    propuseContacts: [...state.propuseContacts],
    interesatDeProperties: [...state.interesatDeProperties],
    propuseProperties: [...state.propuseProperties],
    blocAcces: state.blocAcces.trim(),
    blocSpatii: blocSpatiiStr,
    blocSpatiiList: [...state.blocSpatiiList],
    blocDotari: blocDotariStr,
    blocDotariList: [...state.blocDotariList],
    blocServicii: blocServiciiStr,
    blocServiciiList: [...state.blocServiciiList],
    imprejurimiEducatie: state.imprejurimiEducatie.trim(),
    imprejurimiComert: state.imprejurimiComert.trim(),
    imprejurimiBenzinarii: state.imprejurimiBenzinarii.trim(),
    imprejurimiSanatate: state.imprejurimiSanatate.trim(),
    imprejurimiRelaxare: state.imprejurimiRelaxare.trim(),
    imprejurimiDivertisment: state.imprejurimiDivertisment.trim(),
    imprejurimiObiective: state.imprejurimiObiective.trim(),
    propertyCountry: "România",
    propertyCity: state.propertyCity,
    transportTramvaie: [...state.transportTramvaie],
    transportAutobuze: [...state.transportAutobuze],
    transportTroleibuze: [...state.transportTroleibuze],
    transportMetrou: [...state.transportMetrou],
  };

  const existingExtracted = (lead.extractedData || {}) as any;
  const existingCrm = (existingExtracted.crmData || {}) as any;
  const existingPresentation = (existingExtracted.presentationSections || {}) as Record<
    string,
    Record<string, string>
  >;

  const nextPresentationSections = {
    ...existingPresentation,
    agent: {
      ...(existingPresentation.agent || {}),
      "ID și nume agent": agentDisplay,
    },
    configuratie: {
      ...(existingPresentation.configuratie || {}),
      "Categorie": categoryDisplay,
      "Compartimentare": state.compartimentare || "",
      "Camere": roomsStr || "",
      "Număr camere": roomsStr || "",
      "Băi": bathsStr || "",
      "Număr băi": bathsStr || "",
      "Etaj": floorStr || "",
      "Etaj apartament": floorStr || "",
      "Etaje bloc": state.totalFloors.trim() || "",
      "Etaje total bloc": state.totalFloors.trim() || "",
      "Mobilare": state.mobilare || "",
      "Utilare": state.utilare || "",
      "Tip parcare": state.tipParcare || "",
      "Locuri parcare": state.numarLocuriParcare || "",
      "Număr locuri parcare": state.numarLocuriParcare || "",
      "Țară": "România",
      "Oraș": state.propertyCity || "",
      "Zone preferate": realZoneStr || "",
      "Zonă": realZoneStr || "",
      "Anul construcției minim": anMin || "",
      "Anul construcției maxim": anMax || "",
      "Anul construcției": anConstructieValue || "",
      "An construcție": anConstructieValue || "",
      "Suprafață utilă minimă (mp)": utilaMin ? `${utilaMin} mp` : "",
      "Suprafață utilă maximă (mp)": utilaMax ? `${utilaMax} mp` : "",
      "Suprafață utilă": utilaRange || "",
      "Suprafață construită minimă (mp)": constrMin ? `${constrMin} mp` : "",
      "Suprafață construită maximă (mp)": constrMax ? `${constrMax} mp` : "",
      "Suprafață construită": constrRange || "",
    },
    bloc: {
      ...(existingPresentation.bloc || {}),
      "Lift": state.lift || "",
      "Rampe persoane dizabilități": state.rampeDizabilitati || "",
      "Acces": state.blocAcces.trim() || "",
      "Spații": blocSpatiiStr || "",
      "Dotări": blocDotariStr || "",
      "Servicii": blocServiciiStr || "",
    },
    imprejurimi: {
      ...(existingPresentation.imprejurimi || {}),
      "Educație": state.imprejurimiEducatie.trim() || "",
      "Comerț": state.imprejurimiComert.trim() || "",
      "Benzinării": state.imprejurimiBenzinarii.trim() || "",
      "Sănătate": state.imprejurimiSanatate.trim() || "",
      "Relaxare": state.imprejurimiRelaxare.trim() || "",
      "Divertisment": state.imprejurimiDivertisment.trim() || "",
      "Obiective": state.imprejurimiObiective.trim() || "",
    },
    parcare: {
      ...(existingPresentation.parcare || {}),
      "Parcare": parcareSummary || "",
    },
    transport: {
      ...(existingPresentation.transport || {}),
      "Tramvaie": state.transportTramvaie.join(", "),
      "Tramvai": state.transportTramvaie.join(", "),
      "Autobuze": state.transportAutobuze.join(", "),
      "Autobuz": state.transportAutobuze.join(", "),
      "Troleibuze": state.transportTroleibuze.join(", "),
      "Troleibuz": state.transportTroleibuze.join(", "),
      "Metrou": state.transportMetrou.join(", "),
    },
  };

  const nextExtractedData = {
    ...existingExtracted,
    crmData: {
      ...existingCrm,
      detaliiGenerale: {
        ...(existingCrm.detaliiGenerale || {}),
        categoria: state.buildingType,
        localizare: {
          ...(existingCrm.detaliiGenerale?.localizare || {}),
          tara: "România",
          ...(state.propertyCity ? { oras: state.propertyCity } : { oras: "" }),
          zona: [...state.zoneList],
        },
      },
      caracteristici: {
        ...(existingCrm.caracteristici || {}),
        detalii: {
          ...(existingCrm.caracteristici?.detalii || {}),
          camere: roomsStr,
          bai: bathsStr,
          etaj: floorStr,
          totalEtaje: state.totalFloors.trim(),
          compartimentare: state.compartimentare,
          anConstructie: anConstructieValue,
        },
        suprafete: {
          ...(existingCrm.caracteristici?.suprafete || {}),
          utila: formatRange(utilaMin, utilaMax),
          construita: formatRange(constrMin, constrMax),
        },
        alteDetalii: {
          ...(existingCrm.caracteristici?.alteDetalii || {}),
          anConstructie: anConstructieValue,
          lift: state.lift,
          rampeDizabilitati: state.rampeDizabilitati,
        },
      },
      dotari: {
        ...(existingCrm.dotari || {}),
        mobilat: state.mobilare ? [state.mobilare] : [],
        utilare: state.utilare || "",
        parcare: parcareSummary,
        tipParcare: state.tipParcare || "",
        numarLocuriParcare: state.numarLocuriParcare || "",
      },
      criteriiFormular: { ...criteriiFormular },
    },
    presentationSections: nextPresentationSections,
  };

  return {
    ownerName,
    ownerPhone,
    contactId: state.selectedContacts[0]?.code || state.selectedContacts[0]?.id || "",
    contactIds: state.selectedContacts.map((c) => c.code || c.id).filter(Boolean),
    agent: state.selectedAgent?.name || "",
    agentId: state.selectedAgent?.id || "",
    agentCode: state.selectedAgent?.code || "",
    agentEmail: state.selectedAgent?.email || "",
    ...(isProperty
      ? {
          interesatiContactIds: state.interesatiContacts
            .map((c) => c.code || c.id)
            .filter(Boolean),
          propuseContactIds: state.propuseContacts
            .map((c) => c.code || c.id)
            .filter(Boolean),
        }
      : {
          interesatDePropertyIds: state.interesatDeProperties
            .map((p) => p.code || p.id)
            .filter(Boolean),
          propusePropertyIds: state.propuseProperties
            .map((p) => p.code || p.id)
            .filter(Boolean),
        }),
    zone: zoneStr,
    zoneList: [...state.zoneList],
    categoria: state.buildingType,
    buildingType: state.buildingType,
    compartimentare: state.compartimentare,
    rooms: roomsStr,
    baths: bathsStr,
    selectedRooms: [...state.selectedRooms],
    selectedBaths: [...state.selectedBaths],
    floor: floorStr,
    selectedFloors: [...state.selectedFloors],
    totalFloors: state.totalFloors.trim(),
    mobilare: state.mobilare,
    utilare: state.utilare,
    tipParcare: state.tipParcare,
    numarLocuriParcare: state.numarLocuriParcare,
    parcare: parcareSummary,
    anConstructieMin: anMin,
    anConstructieMax: anMax,
    constructionYear: anConstructieValue,
    suprafataUtilaMin: utilaMin,
    suprafataUtilaMax: utilaMax,
    ...(Number.isFinite(parsedUsefulArea) && parsedUsefulArea > 0
      ? { usefulArea: parsedUsefulArea }
      : {}),
    suprafataConstruitaMin: constrMin,
    suprafataConstruitaMax: constrMax,
    lift: state.lift,
    rampeDizabilitati: state.rampeDizabilitati,
    criteriiFormular,
    extractedData: nextExtractedData,
  };
}

interface SectionActionButtonsProps {
  isEditing: boolean;
  isSaving: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}

const SectionActionButtons: React.FC<SectionActionButtonsProps> = ({
  isEditing,
  isSaving,
  onStartEdit,
  onCancel,
  onSave,
}) => {
  if (!isEditing) {
    return (
      <button
        type="button"
        onClick={onStartEdit}
        className="h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 hover:text-[#051D35] text-[11px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs shrink-0"
      >
        <Pencil size={11} className="text-[#BE9662]" />
        <span>Modifică</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        disabled={isSaving}
        onClick={onCancel}
        className="h-8 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <X size={11} />
        <span>Anulează</span>
      </button>
      <button
        type="button"
        disabled={isSaving}
        onClick={onSave}
        className="h-8 px-3 rounded-md bg-[#051D35] hover:bg-[#0a2b4a] text-white text-[11px] font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
      >
        {isSaving ? (
          <Loader2 size={12} className="animate-spin text-[#BE9662]" />
        ) : (
          <Check size={12} className="text-[#BE9662]" />
        )}
        <span>{isSaving ? "Se salvează..." : "Salvează"}</span>
      </button>
    </div>
  );
};

const ReadOnlyTagsField: React.FC<{
  label: string;
  items: string[];
  emptyText?: string;
}> = ({ label, items, emptyText = "-" }) => (
  <div className="min-w-0 font-sans">
    <div className="text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none">
      {label}
    </div>
    <div className="min-h-9 py-1.5 flex flex-wrap items-center gap-1.5">
      {items.length === 0 ? (
        <span className="text-[12px] text-gray-400 font-normal">{emptyText}</span>
      ) : (
        items.map((item) => (
          <span
            key={item}
            className="inline-flex items-center px-2 py-0.5 rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal"
          >
            {item}
          </span>
        ))
      )}
    </div>
  </div>
);

export interface CriteriaDetailSectionsProps {
  lead: Lead;
  role: "Chirias" | "Cumparator";
  mode: "lead" | "property";
  onUpdateLead: (updatedData: Partial<Lead>) => void;
  onBuildingTypeDisplayChange?: (buildingType: BuildingCategoryType) => void;
  onSectionCompletionChange?: (completion: Record<string, number>) => void;
  descriptionLayout?: DescriptionPatternConfig | null;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  properties?: Lead[];
}

export const CriteriaDetailSections: React.FC<CriteriaDetailSectionsProps> = ({
  lead,
  role,
  mode,
  onUpdateLead,
  onBuildingTypeDisplayChange,
  onSectionCompletionChange,
  contacts = [],
  staffMembers = [],
  properties = [],
}) => {
  const { tenant } = useTenantContext();

  const persistedState = useMemo(
    () =>
      derivePropertyCriteriaStateFromLead(lead, {
        contacts,
        staffMembers,
        properties,
      }),
    [lead, contacts, staffMembers, properties]
  );

  const [draft, setDraft] = useState<PropertyCriteriaFormState>(persistedState);
  const [editingSection, setEditingSection] = useState<CriteriaSectionKey | null>(null);
  const [savingSection, setSavingSection] = useState<CriteriaSectionKey | null>(null);
  const [openMultiDropdown, setOpenMultiDropdown] = useState<
    "rooms" | "baths" | "floors" | null
  >(null);

  useEffect(() => {
    setEditingSection(null);
    setSavingSection(null);
    setOpenMultiDropdown(null);
    setDraft(
      derivePropertyCriteriaStateFromLead(lead, {
        contacts,
        staffMembers,
        properties,
      })
    );
  }, [lead.id]);

  useEffect(() => {
    if (!editingSection) {
      setDraft(persistedState);
    }
  }, [editingSection, persistedState]);

  const activeState = editingSection ? draft : persistedState;
  const isPropertyMode = mode === "property";

  useEffect(() => {
    onBuildingTypeDisplayChange?.(activeState.buildingType);
  }, [activeState.buildingType, onBuildingTypeDisplayChange]);

  const sectionCompletion = useMemo<Record<string, number>>(() => {
    const isFilled = (val: unknown): boolean => {
      if (Array.isArray(val)) return val.some((item) => isFilled(item));
      if (val && typeof val === "object") return true;
      if (typeof val === "string") return !isPlaceholderText(val);
      return Boolean(val);
    };
    const pct = (checks: boolean[]): number => {
      if (checks.length === 0) return 0;
      return Math.round((checks.filter(Boolean).length / checks.length) * 100);
    };

    return {
      "sec-persoana": pct([isFilled(activeState.selectedContacts)]),
      "sec-agent": pct([Boolean(activeState.selectedAgent?.name || activeState.selectedAgent?.code)]),
      "sec-interesati": pct([
        isPropertyMode
          ? isFilled(activeState.interesatiContacts)
          : isFilled(activeState.interesatDeProperties),
      ]),
      "sec-propuse": pct([
        isPropertyMode
          ? isFilled(activeState.propuseContacts)
          : isFilled(activeState.propuseProperties),
      ]),
      "sec-imobil": pct([
        isFilled(activeState.buildingType),
        isFilled(activeState.compartimentare),
        isFilled(activeState.selectedRooms),
        isFilled(activeState.selectedBaths),
        isFilled(activeState.selectedFloors),
        isFilled(activeState.totalFloors),
        isFilled(activeState.mobilare),
        isFilled(activeState.utilare),
        isFilled(activeState.tipParcare),
        isFilled(activeState.numarLocuriParcare),
        isFilled(activeState.zoneList),
        isFilled(activeState.anConstructieMin),
        isFilled(activeState.anConstructieMax),
        isFilled(activeState.suprafataUtilaMin),
        isFilled(activeState.suprafataUtilaMax),
        isFilled(activeState.suprafataConstruitaMin),
        isFilled(activeState.suprafataConstruitaMax),
      ]),
      "sec-bloc": pct([
        isFilled(activeState.lift),
        isFilled(activeState.rampeDizabilitati),
        isFilled(activeState.blocAcces),
        isFilled(activeState.blocSpatiiList),
        isFilled(activeState.blocDotariList),
        isFilled(activeState.blocServiciiList),
      ]),
      "sec-imprejurimi": pct([
        isFilled(activeState.imprejurimiEducatie),
        isFilled(activeState.imprejurimiComert),
        isFilled(activeState.imprejurimiBenzinarii),
        isFilled(activeState.imprejurimiSanatate),
        isFilled(activeState.imprejurimiRelaxare),
        isFilled(activeState.imprejurimiDivertisment),
        isFilled(activeState.imprejurimiObiective),
      ]),
      "sec-transport": pct([
        isFilled(activeState.transportTramvaie),
        isFilled(activeState.transportAutobuze),
        isFilled(activeState.transportTroleibuze),
        isFilled(activeState.transportMetrou),
      ]),
    };
  }, [activeState, isPropertyMode]);

  const lastCompletionSignatureRef = useRef<string>("");
  useEffect(() => {
    if (!onSectionCompletionChange) return;
    const signature = JSON.stringify(sectionCompletion);
    if (signature !== lastCompletionSignatureRef.current) {
      lastCompletionSignatureRef.current = signature;
      onSectionCompletionChange(sectionCompletion);
    }
  }, [sectionCompletion, onSectionCompletionChange]);

  const titles = getCriteriaSectionTitles({
    mode,
    role,
    buildingType: activeState.buildingType,
  });

  const setField = <K extends keyof PropertyCriteriaFormState>(
    key: K,
    value: PropertyCriteriaFormState[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const startEdit = (section: CriteriaSectionKey) => {
    setOpenMultiDropdown(null);
    setDraft(persistedState);
    setEditingSection(section);
  };

  const cancelEdit = () => {
    setOpenMultiDropdown(null);
    setDraft(persistedState);
    setEditingSection(null);
  };

  const saveSection = async (section: CriteriaSectionKey) => {
    if (!lead.id) return;
    setOpenMultiDropdown(null);
    setSavingSection(section);
    try {
      const rawPatch = buildLeadUpdatePatch({
        lead,
        state: draft,
        mode,
      });
      let patch = rawPatch;
      if (isPropertyMode) {
        const titleRule = automationSettingsService.getCachedTitleRule(tenant?.id);
        patch = applySyncedTitleAndDescriptionToPatch({
          prevLead: lead,
          patch: rawPatch,
          titleRule,
        });
      }
      const persisted = await leadsService.updateLeadData(lead.id, patch);
      const mergedPatch: Partial<Lead> = {
        ...patch,
        ...(persisted?.title ? { title: persisted.title } : {}),
        ...(persisted?.requirements !== undefined ? { requirements: persisted.requirements } : {}),
        ...(persisted?.criteriiFormular ? { criteriiFormular: persisted.criteriiFormular } : {}),
        ...(persisted?.extractedData ? { extractedData: persisted.extractedData } : {}),
        ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
        ...(persisted?.sourcePropertyId ? { sourcePropertyId: persisted.sourcePropertyId } : {}),
        ...(persisted?.isSharedLead === false ? { isSharedLead: false } : {}),
        ...(persisted?.docVersion !== undefined ? { docVersion: persisted.docVersion } : {}),
        ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
      };
      onUpdateLead(mergedPatch);
      await publishPublicShareSnapshot(
        { ...lead, ...(persisted || {}), ...mergedPatch, isSummary: false },
        { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
      );
      setEditingSection(null);
      toast.success("Modificările au fost salvate!");
    } catch (err) {
      console.error("[CriteriaDetailSections] Failed to save section:", err);
      toast.error("Eroare la salvare. Încercați din nou.");
    } finally {
      setSavingSection(null);
    }
  };

  const isEditingPersoana = editingSection === "persoana";
  const isEditingAgent = editingSection === "agent";
  const isEditingInteresati = editingSection === "interesati";
  const isEditingPropuse = editingSection === "propuse";
  const isEditingImobil = editingSection === "imobil";
  const isEditingBloc = editingSection === "bloc";
  const isEditingImprejurimi = editingSection === "imprejurimi";
  const isEditingTransport = editingSection === "transport";

  const labelStyle = "text-[12px] leading-4 mb-1 font-semibold text-[#051D35] block select-none";
  const pickerContainerStyle =
    "min-h-9 h-auto border border-gray-200 rounded-md px-2 py-1 bg-gray-50/90 hover:bg-gray-100/70 focus-within:bg-amber-50/35 focus-within:border-[#BE9662] focus-within:ring-2 focus-within:ring-[#BE9662]/15 flex flex-wrap gap-1.5 items-center transition-colors cursor-text";

  const categoryLabel =
    BUILDING_CATEGORY_OPTIONS.find((opt) => opt.value === activeState.buildingType)?.label ||
    activeState.buildingType;

  const formatMpView = (val: string) => (val.trim() ? `${val.trim()} mp` : "-");

  const splitCsvValues = (raw: string): string[] =>
    String(raw || "")
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const detectedCity = useMemo(
    () =>
      detectSelectedCity({
        propertyCity: activeState.propertyCity,
        zoneList: activeState.zoneList,
        fallbackZone: lead.zone,
      }),
    [activeState.propertyCity, activeState.zoneList, lead.zone]
  );

  const cityProfile = useMemo(
    () => getCityGeoProfile(detectedCity),
    [detectedCity]
  );

  const handlePropertyCityChange = (nextCity: string) => {
    setDraft((prev) => {
      const cityChanged = prev.propertyCity !== nextCity;
      return {
        ...prev,
        propertyCountry: "România",
        propertyCity: nextCity,
        ...(cityChanged
          ? {
              zoneList: [],
              transportTramvaie: [],
              transportAutobuze: [],
              transportTroleibuze: [],
              transportMetrou: [],
            }
          : {}),
      };
    });
  };

  const cardShellClass =
    "bg-white rounded-xl border border-gray-200 shadow-2xs font-sans scroll-mt-[104px]";
  const cardHeaderClass =
    "px-5 py-3.5 bg-gray-50/80 border-b border-gray-200 rounded-t-xl flex items-center justify-between gap-2 select-none";
  const iconBoxClass =
    "w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0";

  return (
    <div className="space-y-4">
      {/* 1. INFORMAȚII VÂNZĂTOR / PROPRIETAR / CHIRIAȘ / CUMPĂRĂTOR */}
      <section id="sec-persoana" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <User size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.persoanaTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingPersoana}
            isSaving={savingSection === "persoana"}
            onStartEdit={() => startEdit("persoana")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("persoana")}
          />
        </div>
        <div className="p-5">
          {isEditingPersoana ? (
            <ContactTagsPicker
              label="Contact"
              contacts={contacts}
              selected={draft.selectedContacts}
              onChange={(next) => setField("selectedContacts", next)}
              disabled={savingSection === "persoana"}
              allowInlineEdit
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          ) : (
            <ReadOnlyEntityTags
              label="Contact"
              items={activeState.selectedContacts.map((c, idx) => ({
                key: c.id || c.code || `${c.name}_${idx}`,
                code: c.code || undefined,
                name: c.name,
              }))}
            />
          )}
        </div>
      </section>

      {/* 2. AGENT */}
      <section id="sec-agent" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <UserCheck size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.agentTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingAgent}
            isSaving={savingSection === "agent"}
            onStartEdit={() => startEdit("agent")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("agent")}
          />
        </div>
        <div className="p-5">
          {isEditingAgent ? (
            <StaffSingleSelectPicker
              label="ID și nume agent"
              staffMembers={staffMembers}
              value={draft.selectedAgent}
              onChange={(next) => setField("selectedAgent", next)}
              disabled={savingSection === "agent"}
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          ) : (
            <ReadOnlyEntityTags
              label="ID și nume agent"
              items={
                activeState.selectedAgent &&
                (activeState.selectedAgent.name || activeState.selectedAgent.code)
                  ? [
                      {
                        key:
                          activeState.selectedAgent.id ||
                          activeState.selectedAgent.code ||
                          activeState.selectedAgent.name,
                        code: activeState.selectedAgent.code || undefined,
                        name: activeState.selectedAgent.name || activeState.selectedAgent.code,
                      },
                    ]
                  : []
              }
            />
          )}
        </div>
      </section>

      {/* 3. INTERESAȚI (Property) / INTERESAT DE (Lead) */}
      <section id="sec-interesati" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Users size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.interesatiTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingInteresati}
            isSaving={savingSection === "interesati"}
            onStartEdit={() => startEdit("interesati")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("interesati")}
          />
        </div>
        <div className="p-5">
          {isPropertyMode ? (
            isEditingInteresati ? (
              <ContactTagsPicker
                label="ID Contacte"
                contacts={contacts}
                selected={draft.interesatiContacts}
                onChange={(next) => setField("interesatiContacts", next)}
                disabled={savingSection === "interesati"}
                allowInlineEdit
                labelClassName={labelStyle}
                containerClassName={pickerContainerStyle}
              />
            ) : (
              <ReadOnlyEntityTags
                label="ID Contacte"
                items={activeState.interesatiContacts.map((c, idx) => ({
                  key: c.id || c.code || `${c.name}_${idx}`,
                  code: c.code || undefined,
                  name: c.name,
                }))}
              />
            )
          ) : isEditingInteresati ? (
            <PropertyTagsPicker
              label="ID Proprietate"
              properties={properties}
              selected={draft.interesatDeProperties}
              onChange={(next) => setField("interesatDeProperties", next)}
              disabled={savingSection === "interesati"}
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          ) : (
            <ReadOnlyEntityTags
              label="ID Proprietate"
              items={activeState.interesatDeProperties.map((p, idx) => ({
                key: p.id || p.code || `${p.title}_${idx}`,
                code: p.code || undefined,
                name: p.title || p.code,
              }))}
            />
          )}
        </div>
      </section>

      {/* 4. PROPUSE */}
      <section id="sec-propuse" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Send size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.propuseTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingPropuse}
            isSaving={savingSection === "propuse"}
            onStartEdit={() => startEdit("propuse")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("propuse")}
          />
        </div>
        <div className="p-5">
          {isPropertyMode ? (
            isEditingPropuse ? (
              <ContactTagsPicker
                label="ID Contacte"
                contacts={contacts}
                selected={draft.propuseContacts}
                onChange={(next) => setField("propuseContacts", next)}
                disabled={savingSection === "propuse"}
                allowInlineEdit
                labelClassName={labelStyle}
                containerClassName={pickerContainerStyle}
              />
            ) : (
              <ReadOnlyEntityTags
                label="ID Contacte"
                items={activeState.propuseContacts.map((c, idx) => ({
                  key: c.id || c.code || `${c.name}_${idx}`,
                  code: c.code || undefined,
                  name: c.name,
                }))}
              />
            )
          ) : isEditingPropuse ? (
            <PropertyTagsPicker
              label="ID Proprietate"
              properties={properties}
              selected={draft.propuseProperties}
              onChange={(next) => setField("propuseProperties", next)}
              disabled={savingSection === "propuse"}
              labelClassName={labelStyle}
              containerClassName={pickerContainerStyle}
            />
          ) : (
            <ReadOnlyEntityTags
              label="ID Proprietate"
              items={activeState.propuseProperties.map((p, idx) => ({
                key: p.id || p.code || `${p.title}_${idx}`,
                code: p.code || undefined,
                name: p.title || p.code,
              }))}
            />
          )}
        </div>
      </section>

      {/* 5. INFORMAȚII APARTAMENT */}
      <section id="sec-imobil" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Home size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.imobilTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingImobil}
            isSaving={savingSection === "imobil"}
            onStartEdit={() => startEdit("imobil")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("imobil")}
          />
        </div>
        <div className="p-5 space-y-4">
          {/* Row 1: Categorie | Compartimentare */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Categorie"
              isEditing={isEditingImobil}
              value={categoryLabel}
              editValue={
                BUILDING_CATEGORY_OPTIONS.find((o) => o.value === draft.buildingType)?.label ||
                draft.buildingType
              }
              options={BUILDING_CATEGORY_OPTIONS.map((o) => o.label)}
              onChange={(labelVal) => {
                const matched = BUILDING_CATEGORY_OPTIONS.find((o) => o.label === labelVal);
                setField("buildingType", (matched?.value || "Apartament") as BuildingCategoryType);
              }}
            />
            <InlineDetailField
              label="Compartimentare"
              isEditing={isEditingImobil}
              value={activeState.compartimentare || "-"}
              editValue={draft.compartimentare}
              options={COMPARTIMENTARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("compartimentare", v)}
            />
          </div>

          {/* Row 2: Camere | Băi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImobil ? (
              <MultiSelectDropdown
                label="Camere"
                options={NUMAR_CAMERE_OPTIONS}
                selected={draft.selectedRooms}
                onChange={(next) => setField("selectedRooms", next)}
                placeholder="Selectează..."
                disabled={savingSection === "imobil"}
                isOpen={openMultiDropdown === "rooms"}
                onToggleOpen={() =>
                  setOpenMultiDropdown((prev) => (prev === "rooms" ? null : "rooms"))
                }
                onClose={() =>
                  setOpenMultiDropdown((prev) => (prev === "rooms" ? null : prev))
                }
              />
            ) : (
              <InlineDetailField
                label="Camere"
                isEditing={false}
                value={activeState.selectedRooms.join(", ") || "-"}
              />
            )}

            {isEditingImobil ? (
              <MultiSelectDropdown
                label="Băi"
                options={NUMAR_BAI_OPTIONS}
                selected={draft.selectedBaths}
                onChange={(next) => setField("selectedBaths", next)}
                placeholder="Selectează..."
                disabled={savingSection === "imobil"}
                isOpen={openMultiDropdown === "baths"}
                onToggleOpen={() =>
                  setOpenMultiDropdown((prev) => (prev === "baths" ? null : "baths"))
                }
                onClose={() =>
                  setOpenMultiDropdown((prev) => (prev === "baths" ? null : prev))
                }
              />
            ) : (
              <InlineDetailField
                label="Băi"
                isEditing={false}
                value={activeState.selectedBaths.join(", ") || "-"}
              />
            )}
          </div>

          {/* Row 3: Etaj | Etaje bloc */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImobil ? (
              <MultiSelectDropdown
                label="Etaj"
                options={ETAJ_OPTIONS}
                selected={draft.selectedFloors}
                onChange={(next) => setField("selectedFloors", next)}
                placeholder="Selectează..."
                disabled={savingSection === "imobil"}
                isOpen={openMultiDropdown === "floors"}
                onToggleOpen={() =>
                  setOpenMultiDropdown((prev) => (prev === "floors" ? null : "floors"))
                }
                onClose={() =>
                  setOpenMultiDropdown((prev) => (prev === "floors" ? null : prev))
                }
              />
            ) : (
              <InlineDetailField
                label="Etaj"
                isEditing={false}
                value={activeState.selectedFloors.join(", ") || "-"}
              />
            )}

            <InlineDetailField
              label="Etaje bloc"
              type="text"
              isEditing={isEditingImobil}
              value={activeState.totalFloors || "-"}
              editValue={draft.totalFloors}
              placeholder="ex. 8"
              onChange={(v) => setField("totalFloors", v)}
            />
          </div>

          {/* Row 4: Mobilare | Utilare */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Mobilare"
              isEditing={isEditingImobil}
              value={activeState.mobilare || "-"}
              editValue={draft.mobilare}
              options={MOBILARE_UTILARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("mobilare", v)}
            />
            <InlineDetailField
              label="Utilare"
              isEditing={isEditingImobil}
              value={activeState.utilare || "-"}
              editValue={draft.utilare}
              options={MOBILARE_UTILARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("utilare", v)}
            />
          </div>

          {/* Row 5: Tip parcare | Locuri parcare */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Tip parcare"
              isEditing={isEditingImobil}
              value={activeState.tipParcare || "-"}
              editValue={draft.tipParcare}
              options={TIP_PARCARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("tipParcare", v)}
            />
            <InlineDetailField
              label="Locuri parcare"
              isEditing={isEditingImobil}
              value={activeState.numarLocuriParcare || "-"}
              editValue={draft.numarLocuriParcare}
              options={NUMAR_LOCURI_PARCARE_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("numarLocuriParcare", v)}
            />
          </div>

          {/* Row 6: Țară (blocat România) | Oraș */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImobil ? (
              <div>
                <label className={labelStyle}>Țară</label>
                <div className="relative">
                  <input
                    type="text"
                    value="România"
                    disabled
                    readOnly
                    className="w-full h-9 pl-3 pr-8 text-[13px] font-normal border border-gray-200 rounded-md bg-gray-100 text-gray-500 cursor-not-allowed"
                  />
                  <Lock
                    size={13}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                </div>
              </div>
            ) : (
              <InlineDetailField
                label="Țară"
                isEditing={false}
                value={activeState.propertyCountry || "România"}
              />
            )}

            <InlineDetailField
              label="Oraș"
              isEditing={isEditingImobil}
              value={activeState.propertyCity || "-"}
              editValue={draft.propertyCity}
              options={ROMANIAN_CITIES}
              emptyOptionLabel="Selectează orașul..."
              onChange={(v) => handlePropertyCityChange(v)}
            />
          </div>

          {/* Row 7: Zone preferate (multiselect as tags) */}
          {isEditingImobil ? (
            <TagMultiSelect
              label="Zone preferate"
              options={cityProfile?.zones || ZONA_OPTIONS}
              selected={draft.zoneList}
              onChange={(next) => setField("zoneList", next)}
              placeholder={
                detectedCity
                  ? `Caută și selectează zone în ${detectedCity}...`
                  : "Caută și selectează zone..."
              }
              disabled={savingSection === "imobil"}
              allowCustom
            />
          ) : (
            <ReadOnlyTagsField label="Zone preferate" items={activeState.zoneList} />
          )}

          {/* Horizontal Divider */}
          <SectionDashedDivider />

          {/* Row 7: Anul construcției minim | Anul construcției maxim */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Anul construcției minim"
              type="text"
              isEditing={isEditingImobil}
              value={activeState.anConstructieMin || "-"}
              editValue={draft.anConstructieMin}
              placeholder="ex. 2000"
              onChange={(v) => setField("anConstructieMin", v)}
            />
            <InlineDetailField
              label="Anul construcției maxim"
              type="text"
              isEditing={isEditingImobil}
              value={activeState.anConstructieMax || "-"}
              editValue={draft.anConstructieMax}
              placeholder="ex. 2025"
              onChange={(v) => setField("anConstructieMax", v)}
            />
          </div>

          {/* Row 8: Suprafață utilă minimă (mp) | Suprafață utilă maximă (mp) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Suprafață utilă minimă (mp)"
              type="text"
              isEditing={isEditingImobil}
              value={formatMpView(activeState.suprafataUtilaMin)}
              editValue={draft.suprafataUtilaMin}
              placeholder="ex. 50"
              onChange={(v) => setField("suprafataUtilaMin", v)}
            />
            <InlineDetailField
              label="Suprafață utilă maximă (mp)"
              type="text"
              isEditing={isEditingImobil}
              value={formatMpView(activeState.suprafataUtilaMax)}
              editValue={draft.suprafataUtilaMax}
              placeholder="ex. 90"
              onChange={(v) => setField("suprafataUtilaMax", v)}
            />
          </div>

          {/* Row 9: Suprafață construită minimă (mp) | Suprafață construită maximă (mp) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Suprafață construită minimă (mp)"
              type="text"
              isEditing={isEditingImobil}
              value={formatMpView(activeState.suprafataConstruitaMin)}
              editValue={draft.suprafataConstruitaMin}
              placeholder="ex. 60"
              onChange={(v) => setField("suprafataConstruitaMin", v)}
            />
            <InlineDetailField
              label="Suprafață construită maximă (mp)"
              type="text"
              isEditing={isEditingImobil}
              value={formatMpView(activeState.suprafataConstruitaMax)}
              editValue={draft.suprafataConstruitaMax}
              placeholder="ex. 110"
              onChange={(v) => setField("suprafataConstruitaMax", v)}
            />
          </div>
        </div>
      </section>

      {/* 6. INFORMAȚII BLOC */}
      <section id="sec-bloc" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Building2 size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.blocTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingBloc}
            isSaving={savingSection === "bloc"}
            onStartEdit={() => startEdit("bloc")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("bloc")}
          />
        </div>
        <div className="p-5 space-y-4">
          {/* Row 1: Lift | Rampe persoane dizabilități */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Lift"
              isEditing={isEditingBloc}
              value={activeState.lift || "-"}
              editValue={draft.lift}
              options={LIFT_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("lift", v)}
            />
            <InlineDetailField
              label="Rampe persoane dizabilități"
              isEditing={isEditingBloc}
              value={activeState.rampeDizabilitati || "-"}
              editValue={draft.rampeDizabilitati}
              options={RAMPE_DIZABILITATI_OPTIONS}
              emptyOptionLabel="Selectează..."
              onChange={(v) => setField("rampeDizabilitati", v)}
            />
          </div>

          {/* Row 2: Acces | Spații (multiselect as tags) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InlineDetailField
              label="Acces"
              type="text"
              isEditing={isEditingBloc}
              value={activeState.blocAcces || "-"}
              editValue={draft.blocAcces}
              placeholder="ex. Tag magnetic, interfon"
              onChange={(v) => setField("blocAcces", v)}
            />
            {isEditingBloc ? (
              <TagMultiSelect
                label="Spații"
                options={BLOC_SPATII_OPTIONS}
                selected={draft.blocSpatiiList}
                onChange={(next) => setField("blocSpatiiList", next)}
                placeholder="Selectează sau adaugă spații..."
                disabled={savingSection === "bloc"}
                allowCustom
              />
            ) : (
              <ReadOnlyTagsField label="Spații" items={activeState.blocSpatiiList} />
            )}
          </div>

          {/* Row 3: Dotări (multiselect as tags) | Servicii (multiselect as tags) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingBloc ? (
              <TagMultiSelect
                label="Dotări"
                options={BLOC_DOTARI_OPTIONS}
                selected={draft.blocDotariList}
                onChange={(next) => setField("blocDotariList", next)}
                placeholder="Selectează sau adaugă dotări..."
                disabled={savingSection === "bloc"}
                allowCustom
              />
            ) : (
              <ReadOnlyTagsField label="Dotări" items={activeState.blocDotariList} />
            )}

            {isEditingBloc ? (
              <TagMultiSelect
                label="Servicii"
                options={BLOC_SERVICII_OPTIONS}
                selected={draft.blocServiciiList}
                onChange={(next) => setField("blocServiciiList", next)}
                placeholder="Selectează sau adaugă servicii..."
                disabled={savingSection === "bloc"}
                allowCustom
              />
            ) : (
              <ReadOnlyTagsField label="Servicii" items={activeState.blocServiciiList} />
            )}
          </div>
        </div>
      </section>

      {/* 7. INFORMAȚII ÎMPREJURIMI */}
      <section id="sec-imprejurimi" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Compass size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.imprejurimiTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingImprejurimi}
            isSaving={savingSection === "imprejurimi"}
            onStartEdit={() => startEdit("imprejurimi")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("imprejurimi")}
          />
        </div>
        <div className="p-5 space-y-4">
          {isEditingImprejurimi && !cityProfile && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              <MapPin size={14} className="shrink-0 text-amber-600" />
              <span>
                Selectează mai întâi <strong>Orașul</strong> în {titles.imobilTitle} pentru a încărca datele specifice orașului.
              </span>
            </div>
          )}
          {cityProfile && (
            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <MapPin size={12} className="text-[#BE9662] shrink-0" />
              <span>
                Date specifice pentru <strong className="text-[#051D35]">{cityProfile.city}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Educație"
                options={cityProfile?.imprejurimi.educatie || []}
                selected={splitCsvValues(draft.imprejurimiEducatie)}
                onChange={(next) => setField("imprejurimiEducatie", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Educație în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Educație"
                isEditing={false}
                value={activeState.imprejurimiEducatie || "-"}
              />
            )}

            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Comerț"
                options={cityProfile?.imprejurimi.comert || []}
                selected={splitCsvValues(draft.imprejurimiComert)}
                onChange={(next) => setField("imprejurimiComert", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Comerț în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Comerț"
                isEditing={false}
                value={activeState.imprejurimiComert || "-"}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Benzinării"
                options={cityProfile?.imprejurimi.benzinarii || []}
                selected={splitCsvValues(draft.imprejurimiBenzinarii)}
                onChange={(next) => setField("imprejurimiBenzinarii", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Benzinării în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Benzinării"
                isEditing={false}
                value={activeState.imprejurimiBenzinarii || "-"}
              />
            )}

            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Sănătate"
                options={cityProfile?.imprejurimi.sanatate || []}
                selected={splitCsvValues(draft.imprejurimiSanatate)}
                onChange={(next) => setField("imprejurimiSanatate", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Sănătate în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Sănătate"
                isEditing={false}
                value={activeState.imprejurimiSanatate || "-"}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Relaxare"
                options={cityProfile?.imprejurimi.relaxare || []}
                selected={splitCsvValues(draft.imprejurimiRelaxare)}
                onChange={(next) => setField("imprejurimiRelaxare", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Relaxare în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Relaxare"
                isEditing={false}
                value={activeState.imprejurimiRelaxare || "-"}
              />
            )}

            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Divertisment"
                options={cityProfile?.imprejurimi.divertisment || []}
                selected={splitCsvValues(draft.imprejurimiDivertisment)}
                onChange={(next) => setField("imprejurimiDivertisment", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Divertisment în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Divertisment"
                isEditing={false}
                value={activeState.imprejurimiDivertisment || "-"}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingImprejurimi ? (
              <TagMultiSelect
                label="Obiective"
                options={cityProfile?.imprejurimi.obiective || []}
                selected={splitCsvValues(draft.imprejurimiObiective)}
                onChange={(next) => setField("imprejurimiObiective", next.join(", "))}
                placeholder={
                  cityProfile
                    ? `Obiective în ${cityProfile.city}...`
                    : "Selectează orașul mai întâi"
                }
                disabled={savingSection === "imprejurimi" || !cityProfile}
                allowCustom
              />
            ) : (
              <InlineDetailField
                label="Obiective"
                isEditing={false}
                value={activeState.imprejurimiObiective || "-"}
              />
            )}
          </div>
        </div>
      </section>

      {/* 8. INFORMAȚII TRANSPORT */}
      <section id="sec-transport" className={cardShellClass}>
        <div className={cardHeaderClass}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={iconBoxClass}>
              <Bus size={15} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-[#051D35] truncate">
              {titles.transportTitle}
            </h2>
          </div>
          <SectionActionButtons
            isEditing={isEditingTransport}
            isSaving={savingSection === "transport"}
            onStartEdit={() => startEdit("transport")}
            onCancel={cancelEdit}
            onSave={() => void saveSection("transport")}
          />
        </div>
        <div className="p-5 space-y-4">
          {isEditingTransport && !cityProfile && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              <MapPin size={14} className="shrink-0 text-amber-600" />
              <span>
                Selectează mai întâi <strong>Orașul</strong> în {titles.imobilTitle} pentru a încărca liniile de transport specifice.
              </span>
            </div>
          )}
          {cityProfile && (
            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <MapPin size={12} className="text-[#BE9662] shrink-0" />
              <span>
                Transport public pentru <strong className="text-[#051D35]">{cityProfile.city}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingTransport ? (
              <TagMultiSelect
                label="Tramvaie"
                options={cityProfile?.transport.tramvaie || []}
                selected={draft.transportTramvaie}
                onChange={(next) => setField("transportTramvaie", next)}
                placeholder={
                  !cityProfile
                    ? "Selectează orașul mai întâi"
                    : cityProfile.transport.tramvaie.length === 0
                      ? `Indisponibil în ${cityProfile.city}`
                      : `Linii tramvai ${cityProfile.city}...`
                }
                disabled={
                  savingSection === "transport" ||
                  !cityProfile ||
                  cityProfile.transport.tramvaie.length === 0
                }
                allowCustom={Boolean(cityProfile && cityProfile.transport.tramvaie.length > 0)}
              />
            ) : (
              <ReadOnlyTagsField label="Tramvaie" items={activeState.transportTramvaie} />
            )}

            {isEditingTransport ? (
              <TagMultiSelect
                label="Autobuze"
                options={cityProfile?.transport.autobuze || []}
                selected={draft.transportAutobuze}
                onChange={(next) => setField("transportAutobuze", next)}
                placeholder={
                  !cityProfile
                    ? "Selectează orașul mai întâi"
                    : `Linii autobuz ${cityProfile.city}...`
                }
                disabled={savingSection === "transport" || !cityProfile}
                allowCustom={Boolean(cityProfile)}
              />
            ) : (
              <ReadOnlyTagsField label="Autobuze" items={activeState.transportAutobuze} />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isEditingTransport ? (
              <TagMultiSelect
                label="Troleibuze"
                options={cityProfile?.transport.troleibuze || []}
                selected={draft.transportTroleibuze}
                onChange={(next) => setField("transportTroleibuze", next)}
                placeholder={
                  !cityProfile
                    ? "Selectează orașul mai întâi"
                    : cityProfile.transport.troleibuze.length === 0
                      ? `Indisponibil în ${cityProfile.city}`
                      : `Linii troleibuz ${cityProfile.city}...`
                }
                disabled={
                  savingSection === "transport" ||
                  !cityProfile ||
                  cityProfile.transport.troleibuze.length === 0
                }
                allowCustom={Boolean(cityProfile && cityProfile.transport.troleibuze.length > 0)}
              />
            ) : (
              <ReadOnlyTagsField label="Troleibuze" items={activeState.transportTroleibuze} />
            )}

            {isEditingTransport ? (
              <TagMultiSelect
                label="Metrou"
                options={cityProfile?.transport.metrou || []}
                selected={draft.transportMetrou}
                onChange={(next) => setField("transportMetrou", next)}
                placeholder={
                  !cityProfile
                    ? "Selectează orașul mai întâi"
                    : cityProfile.transport.metrou.length === 0
                      ? `Indisponibil în ${cityProfile.city}`
                      : `Linii / stații metrou ${cityProfile.city}...`
                }
                disabled={
                  savingSection === "transport" ||
                  !cityProfile ||
                  cityProfile.transport.metrou.length === 0
                }
                allowCustom={Boolean(cityProfile && cityProfile.transport.metrou.length > 0)}
              />
            ) : (
              <ReadOnlyTagsField label="Metrou" items={activeState.transportMetrou} />
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
