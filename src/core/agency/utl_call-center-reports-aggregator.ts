import { normalizeStaffCode, resolveStaffDisplayCode } from "../../utils/entityIdFormat";
import {
  CERERE_BUY_ID_REGEX,
  CERERE_RENT_ID_REGEX,
  LEAD_BUY_ID_REGEX,
  LEAD_RENT_ID_REGEX,
  PROPERTY_RENT_ID_REGEX,
  isAgencyCerereId,
  isAgencyLeadId,
  isAgencyPropertyId,
  isDailyLeadId,
} from "../../utils/leadIdUtils";
import { normalizeUserRole } from "../tenancy/svc_rbac";
import type { AdminTeamMember } from "./svc_admin-workspace-team";
import type {
  DashboardEntityChartData,
  DashboardEntityDistribution,
  DashboardStatusSegment,
} from "../news/typ_news";
import {
  CALL_CENTER_CATEGORY_META,
  OTHER_SOURCE_OPTIONS,
  SOCIAL_MEDIA_PLATFORMS,
  classifyCallCenterSource,
  resolveEnabledPortalSourceOptions,
  sanitizeEnabledSocialMediaIds,
  type ActivePortalSourceOption,
  type CallCenterMainSourceCategory,
  type OtherSourceKey,
  type SocialMediaPlatformDefinition,
  type SocialMediaPlatformId,
} from "./cfg_social-media-platforms";
import {
  normalizeDateRange,
  resolveRecordRoDateTime,
  type AgentReportTransactionTab,
} from "./utl_agent-reports-aggregator";
import {
  buildCallCenterEvolutionBundle,
  computePreviousPeriodRange,
  type CallCenterEvolutionByTransaction,
  type CategorizedTimeSample,
} from "./utl_report-time-buckets";

export interface CallCenterOperatorCounts {
  solicitari: number;
  leads: number;
  distributedLeads: number;
  convertedSolicitari: number;
}

export interface CallCenterSolicitariReport {
  portalsChart: DashboardEntityChartData;
  socialMediaChart: DashboardEntityChartData;
  otherSourcesChart: DashboardEntityChartData;
  evolution: CallCenterEvolutionByTransaction;
}

export interface CallCenterLeadsReport {
  bySourceChart: DashboardEntityChartData;
  distributedChart: DashboardEntityChartData;
  convertedFromSolicitariChart: DashboardEntityChartData;
  evolution: CallCenterEvolutionByTransaction;
}

export interface CallCenterReportRow {
  member: AdminTeamMember;
  displayId: string;
  counts: {
    Inchiriere: CallCenterOperatorCounts;
    Vanzare: CallCenterOperatorCounts;
  };
  solicitari: CallCenterSolicitariReport;
  leads: CallCenterLeadsReport;
}

export interface CallCenterReportPayload {
  rows: CallCenterReportRow[];
  dateFrom: string;
  dateTo: string;
  enabledPortals: ActivePortalSourceOption[];
  enabledSocialMedia: SocialMediaPlatformDefinition[];
  sourceRecordCount: number;
  recordsUnavailable?: boolean;
}

const SYSTEM_PLACEHOLDERS = new Set<string>([
  "auto crawl platform",
  "auto crawl",
  "autocrawl",
  "nespecificat",
  "neasignat",
  "nealocat",
  "neatribuit",
  "fara agent",
  "n/a",
  "-",
  "consilier brokr.",
  "consilier brokr",
  "consilier imobiliar",
  "system",
  "administrator agentie",
  "migration",
  "usr_superadmin_sim",
]);

const LEAD_PIPELINE_STATUSES = new Set<string>([
  "Nou",
  "InLucru",
  "Calificat",
  "Convertit",
  "Pierdut",
  "Inactiv",
]);

const DELETED_STATUSES = new Set<string>([
  "Sterse",
  "deleted",
  "Arhivate",
  "Arhiva",
  "archived_property",
]);

const CALL_CENTER_ACTIVITY_TYPES = new Set<string>([
  "apel",
  "solicitare",
  "follow-up",
  "followup",
  "altele",
  "nota",
]);

function normalizeText(value: unknown): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizePhoneDigits(phone: unknown): string {
  const digits = String(phone || "").replace(/\D+/g, "");
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

function isPlaceholder(value: unknown): boolean {
  const norm = normalizeText(value);
  return !norm || SYSTEM_PLACEHOLDERS.has(norm);
}

function normalizeStaffCodeToken(value: unknown): string {
  const clean = String(value || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
  if (!clean) return "";
  const match = clean.match(/^([A-Z]+)0*(\d+)$/);
  return match ? `${match[1]}${match[2]}` : clean;
}

interface StrictOperatorIdentity {
  uids: Set<string>;
  emailsLower: Set<string>;
  normalizedNames: Set<string>;
  staffIds: Set<string>;
  staffCodes: Set<string>;
}

function buildStrictOperatorIdentity(
  member: AdminTeamMember,
  displayId: string,
  linkedStaff?: Record<string, any>
): StrictOperatorIdentity {
  const uids = new Set<string>();
  const emailsLower = new Set<string>();
  const normalizedNames = new Set<string>();
  const staffIds = new Set<string>();
  const staffCodes = new Set<string>();

  const addUid = (v: unknown) => {
    const clean = String(v || "").trim();
    if (clean && !isPlaceholder(clean)) uids.add(clean);
  };
  const addEmail = (v: unknown) => {
    const clean = String(v || "").trim().toLowerCase();
    if (clean && clean.includes("@")) emailsLower.add(clean);
  };
  const addName = (v?: string | null) => {
    const clean = normalizeText(v);
    if (!clean || SYSTEM_PLACEHOLDERS.has(clean)) return;
    normalizedNames.add(clean);
    const parts = clean.split(" ").filter(Boolean);
    if (parts.length === 2) normalizedNames.add(`${parts[1]} ${parts[0]}`);
  };
  const addCode = (v?: unknown) => {
    const norm = normalizeStaffCode(v);
    if (norm) staffCodes.add(norm);
    const tok = normalizeStaffCodeToken(v);
    if (tok) staffCodes.add(tok);
  };

  addUid(member.userId);
  addUid(member.id);
  addEmail(member.email);
  addName(member.name);
  addName(`${member.firstName || ""} ${member.lastName || ""}`.trim());
  addCode(member.staffId);
  addCode(displayId);

  if (linkedStaff) {
    const sid = String(linkedStaff.id || "").trim();
    if (sid) staffIds.add(sid);
    addUid(linkedStaff.userId);
    addEmail(linkedStaff.email);
    addName(linkedStaff.name);
    addName(`${linkedStaff.firstName || ""} ${linkedStaff.lastName || ""}`.trim());
    addCode(linkedStaff.staffId);
    addCode(linkedStaff.personalId);
  }

  return { uids, emailsLower, normalizedNames, staffIds, staffCodes };
}

function isMeaningful(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (/^#[A-Z]+\d+/i.test(trimmed)) return true;
    const stripped = trimmed.replace(/^#[A-Z0-9_-]+\s*/i, "").trim();
    return !isPlaceholder(stripped || trimmed);
  }
  if (typeof value === "object") {
    return Object.values(value as Record<string, any>).some((v) => isMeaningful(v));
  }
  return false;
}

function matchesOperatorValue(value: unknown, identity: StrictOperatorIdentity): boolean {
  if (!value) return false;
  if (typeof value === "object") {
    const obj = value as Record<string, any>;
    return (
      matchesOperatorValue(obj.uid, identity) ||
      matchesOperatorValue(obj.userId, identity) ||
      matchesOperatorValue(obj.id, identity) ||
      matchesOperatorValue(obj.staffId, identity) ||
      matchesOperatorValue(obj.personalId, identity) ||
      matchesOperatorValue(obj.code, identity) ||
      matchesOperatorValue(obj.agentCode, identity) ||
      matchesOperatorValue(obj.email, identity) ||
      matchesOperatorValue(obj.name, identity) ||
      matchesOperatorValue(obj.fullName, identity)
    );
  }

  const raw = String(value).trim();
  if (!raw || isPlaceholder(raw)) return false;
  if (identity.uids.has(raw) || identity.staffIds.has(raw)) return true;

  const prefixMatch = raw.match(/^#([A-Z]+\d+)\b\s*(.*)$/i);
  if (prefixMatch) {
    const pCode = normalizeStaffCodeToken(prefixMatch[1]);
    if (pCode && identity.staffCodes.has(pCode)) return true;
    const rem = normalizeText(prefixMatch[2]);
    if (rem && identity.normalizedNames.has(rem)) return true;
  }

  const suffixMatch = raw.match(/\(\s*#?([A-Z]+\d+)\s*\)\s*$/i);
  if (suffixMatch) {
    const sCode = normalizeStaffCodeToken(suffixMatch[1]);
    if (sCode && identity.staffCodes.has(sCode)) return true;
    const stripped = normalizeText(raw.replace(/\s*\(\s*#?[A-Z]+\d+\s*\)\s*$/i, ""));
    if (stripped && identity.normalizedNames.has(stripped)) return true;
  }

  const codeToken = normalizeStaffCodeToken(raw);
  if (codeToken && identity.staffCodes.has(codeToken)) return true;

  const lower = normalizeText(raw);
  if (identity.emailsLower.has(lower)) return true;
  if (identity.normalizedNames.has(lower)) return true;
  return false;
}

function isLeadRecord(record: Record<string, any>): boolean {
  if (!record || record.isSharedLead) return false;
  const rawStatus = String(record.status || "").trim();
  if (DELETED_STATUSES.has(rawStatus) || Boolean(record.deletedAt)) return false;

  const code = String(record.propertyId || "").trim().toUpperCase();
  if (record.entityKind === "cerere" || isAgencyCerereId(code)) return false;
  if (record.entityKind === "property" || isAgencyPropertyId(code)) return false;
  if (record.entityKind === "lead") return true;

  const leadType = normalizeText(record.leadType || "");
  if (leadType.includes("chirias") || leadType.includes("cumparator")) return true;
  if (isAgencyLeadId(code) || isDailyLeadId(code)) return true;
  return LEAD_PIPELINE_STATUSES.has(rawStatus);
}

function classifyTransaction(record: Record<string, any>): AgentReportTransactionTab {
  const leadType = normalizeText(record.leadType || record.role || record.clientType || record.type || "");
  if (leadType.includes("chirias") || leadType === "renter" || leadType === "landlord" || leadType === "locator") {
    return "Inchiriere";
  }
  if (leadType.includes("cumparator") || leadType === "buyer" || leadType === "seller" || leadType === "vanzator") {
    return "Vanzare";
  }

  const txNorm = normalizeText(
    record.transactionType || record.extractedData?.crmData?.detaliiGenerale?.tranzactie || ""
  );
  if (txNorm.includes("inchir")) return "Inchiriere";
  if (txNorm.includes("vanz") || txNorm.includes("cump")) return "Vanzare";

  const code = String(record.propertyId || "").trim().toUpperCase();
  if (LEAD_RENT_ID_REGEX.test(code) || CERERE_RENT_ID_REGEX.test(code) || PROPERTY_RENT_ID_REGEX.test(code)) {
    return "Inchiriere";
  }
  if (LEAD_BUY_ID_REGEX.test(code) || CERERE_BUY_ID_REGEX.test(code)) {
    return "Vanzare";
  }
  return "Inchiriere";
}

function isLeadAttributedToOperator(
  record: Record<string, any>,
  identity: StrictOperatorIdentity
): boolean {
  const creatorCandidates: unknown[] = [
    record.createdByUid,
    record.createdByEmail,
    record.createdByName,
    record.createdBy,
    record.operatorUid,
    record.operatorId,
    record.operatorEmail,
    record.operatorName,
    record.authorEmail,
    record.author,
  ].filter(isMeaningful);

  if (creatorCandidates.length > 0) {
    return creatorCandidates.some((c) => matchesOperatorValue(c, identity));
  }

  const cf = (record.criteriiFormular || {}) as Record<string, any>;
  const assigneeCandidates: unknown[] = [
    record.agentUid,
    record.assignedUserId,
    record.agentId,
    record.agentCode,
    record.agentEmail,
    record.agentName,
    record.agent,
    cf.agentUid,
    cf.agentCode,
    cf.agentName,
  ].filter(isMeaningful);

  return assigneeCandidates.some((c) => matchesOperatorValue(c, identity));
}

function isLeadDistributedToAgent(
  record: Record<string, any>,
  operatorIdentity: StrictOperatorIdentity
): boolean {
  if (record.isDistributed === true || Boolean(record.distributedAt) || Boolean(record.distributedToAgentUid)) {
    return true;
  }

  const cf = (record.criteriiFormular || {}) as Record<string, any>;
  const assigneeCandidates: unknown[] = [
    record.agentUid,
    record.assignedUserId,
    record.assignedAgentUid,
    record.agentId,
    record.assignedAgentId,
    record.agentCode,
    record.agentEmail,
    record.agentName,
    record.agent,
    record.assignedTo,
    cf.agentUid,
    cf.agentId,
    cf.agentCode,
    cf.agentEmail,
    cf.agentName,
  ].filter(isMeaningful);

  if (assigneeCandidates.length === 0) return false;
  // Distributed means assigned to a real staff member OTHER than the Call Center operator themselves
  const assignedOnlyToSelf = assigneeCandidates.every((c) =>
    matchesOperatorValue(c, operatorIdentity)
  );
  return !assignedOnlyToSelf;
}

function isContactAttributedToOperator(
  contact: Record<string, any>,
  identity: StrictOperatorIdentity
): boolean {
  const candidates: unknown[] = [
    contact.createdByUid,
    contact.createdByEmail,
    contact.createdByName,
    contact.responsible,
    contact.responsibleUid,
    contact.responsibleEmail,
  ].filter(isMeaningful);
  return candidates.some((c) => matchesOperatorValue(c, identity));
}

function isActivityAttributedToOperator(
  activity: Record<string, any>,
  identity: StrictOperatorIdentity
): boolean {
  const candidates: unknown[] = [
    activity.createdByUid,
    activity.createdByName,
    activity.assignedUserId,
    activity.staffId,
    activity.staffName,
  ].filter(isMeaningful);
  return candidates.some((c) => matchesOperatorValue(c, identity));
}

function isCallSessionAttributedToOperator(
  session: Record<string, any>,
  identity: StrictOperatorIdentity
): boolean {
  const candidates: unknown[] = [
    session.ownerUid,
    session.agentEmail,
    session.agentName,
  ].filter(isMeaningful);
  return candidates.some((c) => matchesOperatorValue(c, identity));
}

function buildDistribution(
  counts: Record<string, number>,
  items: ReadonlyArray<{ key: string; label: string; color: string }>
): DashboardEntityDistribution {
  let total = 0;
  const segments: DashboardStatusSegment[] = items.map((item) => {
    const count = counts[item.key] || 0;
    total += count;
    return {
      status: item.key,
      label: item.label,
      count,
      color: item.color,
    };
  });
  return { total, segments };
}

function buildChartByTx(
  rentCounts: Record<string, number>,
  saleCounts: Record<string, number>,
  items: ReadonlyArray<{ key: string; label: string; color: string }>
): DashboardEntityChartData {
  const totalCounts: Record<string, number> = {};
  for (const item of items) {
    totalCounts[item.key] = (rentCounts[item.key] || 0) + (saleCounts[item.key] || 0);
  }
  return {
    total: buildDistribution(totalCounts, items),
    rent: buildDistribution(rentCounts, items),
    sale: buildDistribution(saleCounts, items),
  };
}

function createZeroCounter(keys: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = 0;
  return out;
}

function isDayInRange(day: string, from: string, to: string): boolean {
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

/**
 * Pure aggregator for `Administrativ -> Rapoarte -> Call Center` and `Detalii operator`.
 * Filters agency members to role `call_center`, reads real CRM Leads, Contacts,
 * Call/Inquiry Activities, and Call Sessions strictly isolated per operator, and
 * uses ONLY the agency's enabled publishing portals, enabled social media platforms,
 * and canonical `Alte surse` (`Telefon`, `Email`, `Vizită`, `Altele`).
 */
export function aggregateCallCenterReportPayload(params: {
  members: AdminTeamMember[];
  staffDocs: Array<Record<string, any>>;
  leadRecords: Array<Record<string, any>>;
  contacts?: Array<Record<string, any>>;
  activities?: Array<Record<string, any>>;
  callSessions?: Array<Record<string, any>>;
  enabledPortalIds: readonly string[];
  enabledSocialMediaIds: readonly SocialMediaPlatformId[];
  dateFrom?: string;
  dateTo?: string;
  recordsUnavailable?: boolean;
}): CallCenterReportPayload {
  const { dateFrom, dateTo } = normalizeDateRange(params.dateFrom, params.dateTo);
  const hasDateFilter = Boolean(dateFrom || dateTo);
  const prevRange = computePreviousPeriodRange(dateFrom, dateTo);

  const enabledPortals = resolveEnabledPortalSourceOptions(params.enabledPortalIds);
  const enabledPortalIdSet = new Set(enabledPortals.map((p) => p.providerId));
  const cleanSocialIds = sanitizeEnabledSocialMediaIds(params.enabledSocialMediaIds);
  const enabledSocialIdSet = new Set<SocialMediaPlatformId>(cleanSocialIds);
  const enabledSocialMedia = SOCIAL_MEDIA_PLATFORMS.filter((p) => enabledSocialIdSet.has(p.id));

  const portalLegendItems = enabledPortals.map((p) => ({
    key: p.providerId,
    label: p.label,
    color: p.color,
  }));
  const socialLegendItems = enabledSocialMedia.map((p) => ({
    key: p.id,
    label: p.label,
    color: p.color,
  }));
  const otherLegendItems = OTHER_SOURCE_OPTIONS.map((o) => ({
    key: o.key,
    label: o.label,
    color: o.color,
  }));
  const mainCategoryItems = [
    CALL_CENTER_CATEGORY_META.portals,
    CALL_CENTER_CATEGORY_META.socialMedia,
    CALL_CENTER_CATEGORY_META.otherSources,
  ];
  const distributedItems = [
    { key: "Distribuite", label: "Distribuite", color: "#16A34A" },
    { key: "Nedistribuite", label: "Nedistribuite", color: "#94A3B8" },
  ];
  const conversionItems = [
    { key: "CuLeadCreat", label: "Cu Lead creat", color: "#16A34A" },
    { key: "FaraLeadCreat", label: "Fără Lead creat", color: "#94A3B8" },
  ];

  // Lookup staff docs by uid / email
  const staffByUid = new Map<string, Record<string, any>>();
  const staffByEmail = new Map<string, Record<string, any>>();
  for (const doc of params.staffDocs || []) {
    if (!doc || typeof doc !== "object") continue;
    const uid = String(doc.userId || "").trim();
    const email = String(doc.email || "").trim().toLowerCase();
    if (uid) staffByUid.set(uid, doc);
    if (email) staffByEmail.set(email, doc);
  }

  const operators = (params.members || []).filter(
    (m) => normalizeUserRole(m.role) === "call_center"
  );

  const portalKeys = enabledPortals.map((p) => p.providerId);
  const socialKeys = enabledSocialMedia.map((p) => p.id);
  const otherKeys = OTHER_SOURCE_OPTIONS.map((o) => o.key);
  const mainCatKeys: CallCenterMainSourceCategory[] = ["portals", "socialMedia", "otherSources"];

  const prepared = operators.map((member, idx) => {
    const linkedStaff =
      (member.userId ? staffByUid.get(member.userId) : undefined) ||
      (member.email ? staffByEmail.get(member.email.toLowerCase().trim()) : undefined);
    const displayId =
      resolveStaffDisplayCode(
        member.staffId || linkedStaff?.staffId,
        linkedStaff?.personalId,
        idx
      ) || `ST${idx + 1}`;
    const identity = buildStrictOperatorIdentity(member, displayId, linkedStaff);

    return {
      member: { ...member, staffId: member.staffId || displayId },
      displayId,
      identity,
      counts: {
        Inchiriere: { solicitari: 0, leads: 0, distributedLeads: 0, convertedSolicitari: 0 },
        Vanzare: { solicitari: 0, leads: 0, distributedLeads: 0, convertedSolicitari: 0 },
      },
      // Solicitări buckets (current period)
      solPortals: {
        Inchiriere: createZeroCounter(portalKeys),
        Vanzare: createZeroCounter(portalKeys),
      },
      solSocial: {
        Inchiriere: createZeroCounter(socialKeys),
        Vanzare: createZeroCounter(socialKeys),
      },
      solOther: {
        Inchiriere: createZeroCounter(otherKeys),
        Vanzare: createZeroCounter(otherKeys),
      },
      solCurrentSamples: [] as CategorizedTimeSample[],
      solPrevSamples: [] as CategorizedTimeSample[],
      // Lead-uri buckets (current period)
      leadByCategory: {
        Inchiriere: createZeroCounter(mainCatKeys),
        Vanzare: createZeroCounter(mainCatKeys),
      },
      leadDistributed: {
        Inchiriere: { Distribuite: 0, Nedistribuite: 0 },
        Vanzare: { Distribuite: 0, Nedistribuite: 0 },
      },
      solConversion: {
        Inchiriere: { CuLeadCreat: 0, FaraLeadCreat: 0 },
        Vanzare: { CuLeadCreat: 0, FaraLeadCreat: 0 },
      },
      leadCurrentSamples: [] as CategorizedTimeSample[],
      leadPrevSamples: [] as CategorizedTimeSample[],
      // Dedup indices to prevent double-counting Contacts/Activities/Calls that already generated a Lead
      linkedContactIds: new Set<string>(),
      linkedPropertyCodes: new Set<string>(),
      linkedPhones: new Set<string>(),
    };
  });

  const recordSolicitare = (
    entry: (typeof prepared)[number],
    tx: AgentReportTransactionTab,
    day: string,
    hour: number,
    source: ReturnType<typeof classifyCallCenterSource>,
    hasLeadCreated: boolean,
    bucket: "current" | "previous"
  ) => {
    if (bucket === "previous") {
      if (day) entry.solPrevSamples.push({ day, hour, tx, category: source.category });
      return;
    }
    entry.counts[tx].solicitari++;
    if (hasLeadCreated) {
      entry.counts[tx].convertedSolicitari++;
      entry.solConversion[tx].CuLeadCreat++;
    } else {
      entry.solConversion[tx].FaraLeadCreat++;
    }
    if (source.category === "portals" && source.portalId) {
      entry.solPortals[tx][source.portalId] = (entry.solPortals[tx][source.portalId] || 0) + 1;
    } else if (source.category === "socialMedia" && source.socialMediaId) {
      entry.solSocial[tx][source.socialMediaId] =
        (entry.solSocial[tx][source.socialMediaId] || 0) + 1;
    } else {
      const k: OtherSourceKey = source.otherKey || "Altele";
      entry.solOther[tx][k] = (entry.solOther[tx][k] || 0) + 1;
    }
    if (day) entry.solCurrentSamples.push({ day, hour, tx, category: source.category });
  };

  let sourceRecordCount = 0;

  // 1. Process real CRM Leads (each operator-created Lead counts as both a Lead AND a converted Solicitare)
  for (const record of params.leadRecords || []) {
    if (!isLeadRecord(record)) continue;
    const { day, hour } = resolveRecordRoDateTime(record);
    const inCurrent = !hasDateFilter || isDayInRange(day, dateFrom, dateTo);
    const inPrev = Boolean(prevRange && isDayInRange(day, prevRange.prevFrom, prevRange.prevTo));
    if (!inCurrent && !inPrev) continue;

    const tx = classifyTransaction(record);
    const classifiedSource = classifyCallCenterSource({
      source: record.source || record.sourceChannel || record.criteriiFormular?.source,
      url: record.url || record.normalizedSourceUrl,
      enabledPortalIds: enabledPortalIdSet,
      enabledSocialIds: enabledSocialIdSet,
      fallbackOtherKey: "Altele",
    });

    for (const entry of prepared) {
      if (!isLeadAttributedToOperator(record, entry.identity)) continue;
      const phone = normalizePhoneDigits(record.ownerPhone);
      if (inCurrent) {
        sourceRecordCount++;
        if (record.contactId) entry.linkedContactIds.add(String(record.contactId).trim());
        if (record.contactCode) entry.linkedContactIds.add(String(record.contactCode).trim().toUpperCase());
        if (record.propertyId) entry.linkedPropertyCodes.add(String(record.propertyId).trim().toUpperCase());
        if (phone) entry.linkedPhones.add(phone);

        entry.counts[tx].leads++;
        entry.leadByCategory[tx][classifiedSource.category] =
          (entry.leadByCategory[tx][classifiedSource.category] || 0) + 1;

        const distributed = isLeadDistributedToAgent(record, entry.identity);
        if (distributed) {
          entry.counts[tx].distributedLeads++;
          entry.leadDistributed[tx].Distribuite++;
        } else {
          entry.leadDistributed[tx].Nedistribuite++;
        }

        if (day) {
          entry.leadCurrentSamples.push({ day, hour, tx, category: classifiedSource.category });
        }
        recordSolicitare(entry, tx, day, hour, classifiedSource, true, "current");
      } else if (inPrev) {
        if (day) {
          entry.leadPrevSamples.push({ day, hour, tx, category: classifiedSource.category });
        }
        recordSolicitare(entry, tx, day, hour, classifiedSource, true, "previous");
      }
      break;
    }
  }

  // 2. Process operator-registered Contacts without a linked Lead -> Solicitări ("Fără Lead creat")
  for (const contact of params.contacts || []) {
    if (!contact || typeof contact !== "object" || contact.deletedAt) continue;
    const { day, hour } = resolveRecordRoDateTime({
      createdAt: contact.createdAt || contact.addedDate,
      updatedAt: contact.updatedAt,
    });
    const inCurrent = !hasDateFilter || isDayInRange(day, dateFrom, dateTo);
    const inPrev = Boolean(prevRange && isDayInRange(day, prevRange.prevFrom, prevRange.prevTo));
    if (!inCurrent && !inPrev) continue;

    const tx = classifyTransaction(contact);
    const classifiedSource = classifyCallCenterSource({
      source: contact.source,
      url: contact.website,
      enabledPortalIds: enabledPortalIdSet,
      enabledSocialIds: enabledSocialIdSet,
      fallbackOtherKey: "Telefon",
    });

    for (const entry of prepared) {
      if (!isContactAttributedToOperator(contact, entry.identity)) continue;
      const cid = String(contact.id || "").trim();
      const cCode = String(contact.contactId || "").trim().toUpperCase();
      const propCode = String(contact.propertyId || "").trim().toUpperCase();
      const phone = normalizePhoneDigits(contact.phone);

      const alreadyHasLead =
        (cid && entry.linkedContactIds.has(cid)) ||
        (cCode && entry.linkedContactIds.has(cCode)) ||
        (propCode && entry.linkedPropertyCodes.has(propCode)) ||
        (phone && entry.linkedPhones.has(phone));

      if (!alreadyHasLead) {
        if (inCurrent) {
          sourceRecordCount++;
          if (phone) entry.linkedPhones.add(phone);
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "current");
        } else if (inPrev) {
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "previous");
        }
      }
      break;
    }
  }

  // 3. Process operator Call/Inquiry Activities without a linked Lead/Contact -> Solicitări ("Fără Lead creat")
  for (const activity of params.activities || []) {
    if (!activity || typeof activity !== "object" || activity.deletedAt) continue;
    const typeNorm = normalizeText(activity.type);
    if (!CALL_CENTER_ACTIVITY_TYPES.has(typeNorm)) continue;

    const { day, hour } = resolveRecordRoDateTime({
      createdAt: activity.createdAt || activity.date,
      updatedAt: activity.updatedAt,
    });
    const inCurrent = !hasDateFilter || isDayInRange(day, dateFrom, dateTo);
    const inPrev = Boolean(prevRange && isDayInRange(day, prevRange.prevFrom, prevRange.prevTo));
    if (!inCurrent && !inPrev) continue;

    const tx = classifyTransaction(activity);
    const classifiedSource = classifyCallCenterSource({
      source: activity.source || (typeNorm === "apel" ? "Telefon" : ""),
      enabledPortalIds: enabledPortalIdSet,
      enabledSocialIds: enabledSocialIdSet,
      fallbackOtherKey: typeNorm === "apel" ? "Telefon" : "Altele",
    });

    for (const entry of prepared) {
      if (!isActivityAttributedToOperator(activity, entry.identity)) continue;
      const clientId = String(activity.clientId || "").trim();
      const propCode = String(activity.propertyId || "").trim().toUpperCase();
      const phone = normalizePhoneDigits(activity.clientPhone);

      const alreadyTracked =
        (clientId && entry.linkedContactIds.has(clientId)) ||
        (propCode && entry.linkedPropertyCodes.has(propCode)) ||
        (phone && entry.linkedPhones.has(phone));

      if (!alreadyTracked) {
        if (inCurrent) {
          sourceRecordCount++;
          if (phone) entry.linkedPhones.add(phone);
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "current");
        } else if (inPrev) {
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "previous");
        }
      }
      break;
    }
  }

  // 4. Process AI/Voice Call Sessions owned by operator without a linked Lead/Contact
  for (const session of params.callSessions || []) {
    if (!session || typeof session !== "object") continue;
    const { day, hour } = resolveRecordRoDateTime(session);
    const inCurrent = !hasDateFilter || isDayInRange(day, dateFrom, dateTo);
    const inPrev = Boolean(prevRange && isDayInRange(day, prevRange.prevFrom, prevRange.prevTo));
    if (!inCurrent && !inPrev) continue;

    const tx = classifyTransaction(session);
    const classifiedSource = classifyCallCenterSource({
      source: session.source || "Telefon",
      enabledPortalIds: enabledPortalIdSet,
      enabledSocialIds: enabledSocialIdSet,
      fallbackOtherKey: "Telefon",
    });

    for (const entry of prepared) {
      if (!isCallSessionAttributedToOperator(session, entry.identity)) continue;
      const phone = normalizePhoneDigits(session.phoneNumber);
      const alreadyTracked = Boolean(phone && entry.linkedPhones.has(phone));
      if (!alreadyTracked) {
        if (inCurrent) {
          sourceRecordCount++;
          if (phone) entry.linkedPhones.add(phone);
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "current");
        } else if (inPrev) {
          recordSolicitare(entry, tx, day, hour, classifiedSource, false, "previous");
        }
      }
      break;
    }
  }

  return {
    rows: prepared.map((entry) => ({
      member: entry.member,
      displayId: entry.displayId,
      counts: entry.counts,
      solicitari: {
        portalsChart: buildChartByTx(
          entry.solPortals.Inchiriere,
          entry.solPortals.Vanzare,
          portalLegendItems
        ),
        socialMediaChart: buildChartByTx(
          entry.solSocial.Inchiriere,
          entry.solSocial.Vanzare,
          socialLegendItems
        ),
        otherSourcesChart: buildChartByTx(
          entry.solOther.Inchiriere,
          entry.solOther.Vanzare,
          otherLegendItems
        ),
        evolution: buildCallCenterEvolutionBundle({
          currentSamples: entry.solCurrentSamples,
          previousSamples: entry.solPrevSamples,
          dateFrom,
          dateTo,
        }),
      },
      leads: {
        bySourceChart: buildChartByTx(
          entry.leadByCategory.Inchiriere,
          entry.leadByCategory.Vanzare,
          mainCategoryItems
        ),
        distributedChart: buildChartByTx(
          entry.leadDistributed.Inchiriere,
          entry.leadDistributed.Vanzare,
          distributedItems
        ),
        convertedFromSolicitariChart: buildChartByTx(
          entry.solConversion.Inchiriere,
          entry.solConversion.Vanzare,
          conversionItems
        ),
        evolution: buildCallCenterEvolutionBundle({
          currentSamples: entry.leadCurrentSamples,
          previousSamples: entry.leadPrevSamples,
          dateFrom,
          dateTo,
        }),
      },
    })),
    dateFrom,
    dateTo,
    enabledPortals,
    enabledSocialMedia,
    sourceRecordCount,
    recordsUnavailable: params.recordsUnavailable,
  };
}
