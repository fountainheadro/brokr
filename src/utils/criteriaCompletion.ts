import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { PropertyCriteriaFormState } from "../core/crm/cfg_property-criteria";
import { isPlaceholderText } from "./criteriaValueParsers";
import {
  getContactDisplayName,
  getContactPhone,
  getStaffDisplayCode,
  type SelectedContactItem,
  type SelectedStaffItem,
} from "../components/EntityTagPickers";
import {
  areContactCodesEquivalent,
  areStaffCodesEquivalent,
  normalizeStaffCode,
  resolveContactDisplayCode,
} from "./entityIdFormat";
import type {
  ResolvedLeadClientInfo,
  ResolvedLeadAgentInfo,
} from "../ui/organisms/criteria-detail/org_detail-people-sections";

const LEAD_CONTACT_TYPE_LABELS: Record<string, string> = {
  Landlord: "Locator",
  Seller: "Vânzător",
  Buyer: "Cumpărător",
  Renter: "Chiriaș",
  Owner: "Locator",
  Agent: "Agent",
};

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

export function computeCriteriaSectionCompletion(
  activeState: PropertyCriteriaFormState,
  options: { isOwnerVariant: boolean; isInchirieri: boolean; isLeadOrCerere?: boolean }
): Record<string, number> {
  const { isOwnerVariant, isInchirieri, isLeadOrCerere = false } = options;

  return {
    "sec-persoana": pct([isFilled(activeState.selectedContacts)]),
    "sec-agent": pct([Boolean(activeState.selectedAgent?.name || activeState.selectedAgent?.code)]),
    "sec-intermediere": pct([
      isFilled(activeState.intermediereTip),
      isFilled(activeState.intermediereComision),
      isFilled(activeState.intermediereContract),
      isFilled(activeState.intermediereObservatii),
    ]),
    "sec-situatie-acte": pct([
      isFilled(activeState.acteTipProprietate),
      isFilled(activeState.acteCadastruIntabulare),
      isFilled(activeState.acteCertificatEnergetic),
      isFilled(activeState.acteSarciniIpoteci),
      isFilled(activeState.acteObservatii),
    ]),
    "sec-chirias-dorit": pct(
      isLeadOrCerere
        ? [
            isFilled(activeState.chiriasDoritProfil),
            isFilled(activeState.chiriasDoritAnimale),
            isFilled(activeState.chiriasDoritFumatori),
            isFilled(activeState.chiriasDoritObservatii),
          ]
        : [
            isFilled(activeState.chiriasDoritProfil),
            isFilled(activeState.chiriasDoritCategoriiEvitat),
            isFilled(activeState.chiriasDoritAnimale),
            isFilled(activeState.chiriasDoritFumatori),
            isFilled(activeState.chiriasDoritObservatii),
          ]
    ),
    "sec-cumparator-dorit": pct([
      isFilled(activeState.cumparatorDoritTipFinantare),
      isFilled(activeState.cumparatorDoritSumaCash),
      isFilled(activeState.cumparatorDoritSumaCredit),
      isFilled(activeState.cumparatorDoritStadiuFinantare),
    ]),
    "sec-interesat-de": pct([isFilled(activeState.interesatDeProperties)]),
    "sec-pret-conditii": pct(
      isInchirieri
        ? [
            isFilled(activeState.pret),
            isFilled(activeState.disponibilitate),
            isFilled(activeState.avans),
            isFilled(activeState.garantie),
            isFilled(activeState.chiriasDoritDurataMinima),
            isFilled(activeState.comision),
          ]
        : [
            isFilled(activeState.pret),
            isFilled(activeState.disponibilitate),
            isFilled(activeState.tva),
            isFilled(activeState.comision),
          ]
    ),
    "sec-imobil": pct(
      isOwnerVariant
        ? [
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
            isFilled(activeState.propertyCity),
            isFilled(activeState.sector),
            isFilled(activeState.strada),
            isFilled(activeState.numar),
            isFilled(activeState.bloc),
            isFilled(activeState.scara),
            isFilled(activeState.adresaEtaj),
            isFilled(activeState.apartament),
            isFilled(activeState.zona || activeState.zoneList),
            isFilled(activeState.anulConstructiei),
            isFilled(activeState.anulUltimeiRenovari),
            isFilled(activeState.suprafataUtila),
            isFilled(activeState.suprafataConstruita),
          ]
        : [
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
          ]
    ),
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
    "sec-alte-informatii": pct([isFilled(activeState.notes)]),
  };
}

export function resolveLeadClientDisplay(params: {
  sourceContacts: SelectedContactItem[];
  contacts: Contact[];
  role: "Chirias" | "Cumparator";
  isOwnerVariant: boolean;
}): ResolvedLeadClientInfo {
  const { sourceContacts, contacts, role, isOwnerVariant } = params;
  const primary = sourceContacts[0] || null;
  const matchedIdx = primary
    ? contacts.findIndex(
        (c, idx) =>
          (primary.id && c.id === primary.id) ||
          (primary.code &&
            areContactCodesEquivalent(resolveContactDisplayCode(c.contactId, idx), primary.code))
      )
    : -1;
  const matchedContact = matchedIdx >= 0 ? contacts[matchedIdx] : null;

  const idCode = matchedContact
    ? resolveContactDisplayCode(matchedContact.contactId, matchedIdx)
    : resolveContactDisplayCode(primary?.code) || (primary?.code || "").trim();
  const fullName = matchedContact
    ? getContactDisplayName(matchedContact)
    : (primary?.name || "").trim();
  const contactTypeLabel = matchedContact?.type
    ? matchedContact.type === "Owner"
      ? role === "Chirias"
        ? "Locator"
        : "Vânzător"
      : LEAD_CONTACT_TYPE_LABELS[matchedContact.type] || matchedContact.type
    : fullName || idCode
      ? isOwnerVariant
        ? role === "Chirias"
          ? "Locator"
          : "Proprietar"
        : role === "Chirias"
          ? "Chiriaș"
          : "Cumpărător"
      : "";
  const personTypeLabel = matchedContact
    ? matchedContact.personType === "juridica"
      ? "Juridică"
      : "Fizică"
    : "";
  const phone = matchedContact ? getContactPhone(matchedContact) : (primary?.phone || "").trim();
  const email = matchedContact
    ? (
        matchedContact.email ||
        matchedContact.companyDetails?.emailCompanie ||
        matchedContact.advancedContact?.email ||
        matchedContact.legalRepresentative?.email ||
        ""
      ).trim()
    : (primary?.email || "").trim();

  return {
    contact: matchedContact,
    idCode,
    fullName,
    contactTypeLabel,
    personTypeLabel,
    phone,
    email,
    extraCount: Math.max(0, sourceContacts.length - 1),
    allContacts: sourceContacts,
  };
}

export function resolveLeadAgentDisplay(
  agent: SelectedStaffItem | null,
  staffMembers: StaffMember[]
): ResolvedLeadAgentInfo {
  const matchedIdx = agent
    ? staffMembers.findIndex(
        (m, idx) =>
          (agent.id && m.id === agent.id) ||
          (agent.code && areStaffCodesEquivalent(getStaffDisplayCode(m, idx), agent.code)) ||
          (agent.name && (m.name || "").trim().toLowerCase() === agent.name.trim().toLowerCase())
      )
    : -1;
  const matchedStaff = matchedIdx >= 0 ? staffMembers[matchedIdx] : null;

  return {
    member: matchedStaff,
    idCode: matchedStaff
      ? getStaffDisplayCode(matchedStaff, matchedIdx)
      : normalizeStaffCode(agent?.code) || (agent?.code || "").trim(),
    fullName: (matchedStaff?.name || agent?.name || "").trim(),
    phone: (matchedStaff?.phone || agent?.phone || "").trim(),
    email: (matchedStaff?.email || agent?.email || "").trim(),
    role: (matchedStaff?.role || agent?.role || "").trim(),
  };
}
