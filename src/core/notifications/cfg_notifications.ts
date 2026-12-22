export type NotificationCategory =
  | "sistem"
  | "inchirieri"
  | "vanzari"
  | "matching"
  | "calendar"
  | "documente"
  | "contacte"
  | "academie";

export type NotificationSubtype =
  // Sistem
  | "sistem_termeni"
  | "sistem_mentenanta"
  | "sistem_eroare"
  | "sistem_avertisment"
  | "sistem_informativ"
  // Închirieri
  | "inchirieri_lead_locator"
  | "inchirieri_lead_chirias"
  | "inchirieri_cerere_locator"
  | "inchirieri_cerere_chirias"
  | "inchirieri_proprietate"
  // Vânzări
  | "vanzari_lead_vanzator"
  | "vanzari_lead_cumparator"
  | "vanzari_cerere_vanzator"
  | "vanzari_cerere_cumparator"
  | "vanzari_proprietate"
  // Matching
  | "matching_inchirieri"
  | "matching_vanzari"
  // Calendar
  | "calendar_reamintire_personalizata"
  | "calendar_reamintire_obligatorie"
  // Documente
  | "documente_vizualizare_contract"
  | "documente_semnare_contract"
  // Contacte
  | "contacte_modificat"
  // Academie
  | "academie_material_nou";

export type NotificationIconName =
  | "ShieldAlert"
  | "KeyRound"
  | "Tag"
  | "GitCompareArrows"
  | "Calendar"
  | "FileSignature"
  | "Users"
  | "GraduationCap";

export interface NotificationSubtypeMeta {
  id: NotificationSubtype;
  category: NotificationCategory;
  group?: string;
  label: string;
  description: string;
  example: string;
}

export interface NotificationCategoryMeta {
  id: NotificationCategory;
  label: string;
  shortLabel: string;
  description: string;
  iconName: NotificationIconName;
  badgeClass: string;
  accentBgClass: string;
  accentTextClass: string;
  dotClass: string;
}

export const NOTIFICATION_CATEGORY_ORDER: readonly NotificationCategory[] = [
  "sistem",
  "inchirieri",
  "vanzari",
  "matching",
  "calendar",
  "documente",
  "contacte",
  "academie",
] as const;

export const NOTIFICATION_CATEGORIES: Record<NotificationCategory, NotificationCategoryMeta> = {
  sistem: {
    id: "sistem",
    label: "Sistem",
    shortLabel: "Sistem",
    description: "Modificări termeni și condiții, mentenanță, erori, avertismente și informări",
    iconName: "ShieldAlert",
    badgeClass: "bg-slate-100 text-slate-800 border-slate-200",
    accentBgClass: "bg-slate-100",
    accentTextClass: "text-slate-700",
    dotClass: "bg-slate-600",
  },
  inchirieri: {
    id: "inchirieri",
    label: "Închirieri",
    shortLabel: "Închirieri",
    description: "Lead-uri, cereri și proprietăți de închiriat alocate ție",
    iconName: "KeyRound",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    accentBgClass: "bg-blue-50",
    accentTextClass: "text-blue-700",
    dotClass: "bg-blue-600",
  },
  vanzari: {
    id: "vanzari",
    label: "Vânzări",
    shortLabel: "Vânzări",
    description: "Lead-uri, cereri și proprietăți de vânzare alocate ție",
    iconName: "Tag",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    accentBgClass: "bg-emerald-50",
    accentTextClass: "text-emerald-700",
    dotClass: "bg-emerald-600",
  },
  matching: {
    id: "matching",
    label: "Matching",
    shortLabel: "Matching",
    description: "Potriviri noi identificate pentru Închirieri și Vânzări",
    iconName: "GitCompareArrows",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    accentBgClass: "bg-violet-50",
    accentTextClass: "text-violet-700",
    dotClass: "bg-violet-600",
  },
  calendar: {
    id: "calendar",
    label: "Calendar",
    shortLabel: "Calendar",
    description: "Reamintiri personalizate și reamintirea obligatorie cu o oră înainte",
    iconName: "Calendar",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    accentBgClass: "bg-amber-50",
    accentTextClass: "text-amber-700",
    dotClass: "bg-amber-500",
  },
  documente: {
    id: "documente",
    label: "Documente",
    shortLabel: "Documente",
    description: "Vizualizarea și semnarea contractelor de către clienți",
    iconName: "FileSignature",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    accentBgClass: "bg-indigo-50",
    accentTextClass: "text-indigo-700",
    dotClass: "bg-indigo-600",
  },
  contacte: {
    id: "contacte",
    label: "Contacte",
    shortLabel: "Contacte",
    description: "Modificări aduse contactelor adăugate inițial de tine",
    iconName: "Users",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
    accentBgClass: "bg-teal-50",
    accentTextClass: "text-teal-700",
    dotClass: "bg-teal-600",
  },
  academie: {
    id: "academie",
    label: "Academie",
    shortLabel: "Academie",
    description: "Materiale și capitole noi adăugate în ghidurile Academiei",
    iconName: "GraduationCap",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    accentBgClass: "bg-rose-50",
    accentTextClass: "text-rose-700",
    dotClass: "bg-rose-600",
  },
};

export const NOTIFICATION_SUBTYPES: readonly NotificationSubtypeMeta[] = [
  // 1. Sistem
  {
    id: "sistem_termeni",
    category: "sistem",
    label: "Modificare termeni și condiții",
    description: "Actualizări oficiale ale termenilor și condițiilor platformei",
    example: "Termeni și condiții: Au fost actualizate condițiile de utilizare ale platformei.",
  },
  {
    id: "sistem_mentenanta",
    category: "sistem",
    label: "Mentenanță",
    description: "Ferestre programate de mentenanță sau actualizări tehnice",
    example: "Mentenanță: Platforma va fi în mentenanță programată în această noapte.",
  },
  {
    id: "sistem_eroare",
    category: "sistem",
    label: "Eroare",
    description: "Alerte critice privind erori tehnice sau indisponibilități",
    example: "Eroare sistem: S-a detectat o întrerupere temporară a sincronizării.",
  },
  {
    id: "sistem_avertisment",
    category: "sistem",
    label: "Avertisment",
    description: "Avertismente operaționale sau limite importante ale contului",
    example: "Avertisment: Verifică setările contului înainte de expirarea sesiunii.",
  },
  {
    id: "sistem_informativ",
    category: "sistem",
    label: "Informativ",
    description: "Anunțuri informative și noutăți generale de sistem",
    example: "Informativ: Noi îmbunătățiri sunt disponibile în aplicație.",
  },

  // 2. Închirieri
  {
    id: "inchirieri_lead_locator",
    category: "inchirieri",
    group: "Lead-uri",
    label: "Lead locator alocat",
    description: "Un lead de tip locator tocmai ți-a fost alocat",
    example:
      "Lead locator: Un lead pentru un apartament [#L12] de 2 camere din zona Victoriei a fost asignat ție.",
  },
  {
    id: "inchirieri_lead_chirias",
    category: "inchirieri",
    group: "Lead-uri",
    label: "Lead chiriaș alocat",
    description: "Un lead de tip chiriaș tocmai ți-a fost alocat",
    example:
      "Lead chiriaș: Un lead pentru un apartament [#L15] de 2 camere din zona Victoriei a fost asignat ție.",
  },
  {
    id: "inchirieri_cerere_locator",
    category: "inchirieri",
    group: "Cereri",
    label: "Cerere locator alocată",
    description: "O cerere de tip locator tocmai ți-a fost alocată",
    example:
      "Cerere locator: O cerere pentru un apartament [#C21] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },
  {
    id: "inchirieri_cerere_chirias",
    category: "inchirieri",
    group: "Cereri",
    label: "Cerere chiriaș alocată",
    description: "O cerere de tip chiriaș tocmai ți-a fost alocată",
    example:
      "Cerere chiriaș: O cerere pentru un apartament [#C24] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },
  {
    id: "inchirieri_proprietate",
    category: "inchirieri",
    group: "Proprietăți",
    label: "Proprietate de închiriat alocată",
    description: "O proprietate de închiriat tocmai ți-a fost alocată",
    example:
      "Proprietate de închiriat: Un apartament [#P108] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },

  // 3. Vânzări
  {
    id: "vanzari_lead_vanzator",
    category: "vanzari",
    group: "Lead-uri",
    label: "Lead vânzător alocat",
    description: "Un lead de tip vânzător tocmai ți-a fost alocat",
    example:
      "Vânzări lead vânzător: Un lead pentru un apartament [#L33] de 2 camere din zona Victoriei a fost asignat ție.",
  },
  {
    id: "vanzari_lead_cumparator",
    category: "vanzari",
    group: "Lead-uri",
    label: "Lead cumpărător alocat",
    description: "Un lead de tip cumpărător tocmai ți-a fost alocat",
    example:
      "Vânzări lead cumpărător: Un lead pentru un apartament [#L34] de 2 camere din zona Victoriei a fost asignat ție.",
  },
  {
    id: "vanzari_cerere_vanzator",
    category: "vanzari",
    group: "Cereri",
    label: "Cerere vânzător alocată",
    description: "O cerere de tip vânzător tocmai ți-a fost alocată",
    example:
      "Cerere vânzare: O cerere pentru un apartament [#C41] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },
  {
    id: "vanzari_cerere_cumparator",
    category: "vanzari",
    group: "Cereri",
    label: "Cerere cumpărător alocată",
    description: "O cerere de tip cumpărător tocmai ți-a fost alocată",
    example:
      "Cerere vânzare: O cerere pentru un apartament [#C42] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },
  {
    id: "vanzari_proprietate",
    category: "vanzari",
    group: "Proprietăți",
    label: "Proprietate de vânzare alocată",
    description: "O proprietate de vânzare tocmai ți-a fost alocată",
    example:
      "Proprietate de vânzare: Un apartament [#P204] de 2 camere din zona Victoriei tocmai ți-a fost alocată.",
  },

  // 4. Matching
  {
    id: "matching_inchirieri",
    category: "matching",
    group: "Închirieri",
    label: "Potrivire nouă Închirieri",
    description: "Un nou matching identificat în secțiunea Închirieri",
    example:
      "Matching: Am identificat o nouă potrivire de 88% între cererea [#C24] și proprietatea [#P108].",
  },
  {
    id: "matching_vanzari",
    category: "matching",
    group: "Vânzări",
    label: "Potrivire nouă Vânzări",
    description: "Un nou matching identificat în secțiunea Vânzări",
    example:
      "Matching: Am identificat o nouă potrivire de 88% între cererea [#C42] și proprietatea [#P204].",
  },

  // 5. Calendar
  {
    id: "calendar_reamintire_personalizata",
    category: "calendar",
    label: "Reamintire personalizată",
    description: "Reamintire setată manual de către agent pe o activitate",
    example: "Vizionare: Mâine nu uita să suni înainte de vizionare proprietarul.",
  },
  {
    id: "calendar_reamintire_obligatorie",
    category: "calendar",
    label: "Reamintire obligatorie (cu 1 oră înainte)",
    description: "Alertă automată cu o oră înainte de vizionare/activitate",
    example:
      "Vizionare: Astăzi la ora 21:00 are loc vizionarea din Str. Nume, Nr. 38. Proprietar: Prenume Nume [#CO12]. Chiriaș: Prenume Nume [#CO34].",
  },

  // 6. Documente
  {
    id: "documente_vizualizare_contract",
    category: "documente",
    label: "Vizualizare contract",
    description: "Contractul a fost vizualizat de către un semnatar",
    example:
      "Vizualizare contract: Contractul [#CTR-014], tocmai a fost vizualizat de către Prenume Nume [#CO12].",
  },
  {
    id: "documente_semnare_contract",
    category: "documente",
    label: "Semnare contract",
    description: "Contractul a fost semnat de către un semnatar",
    example:
      "Semnare contract: Contractul [#CTR-014], tocmai a fost semnat de către Prenume Nume [#CO12].",
  },

  // 7. Contacte
  {
    id: "contacte_modificat",
    category: "contacte",
    label: "Contact modificat",
    description: "Un contact adăugat inițial de tine a fost modificat",
    example:
      "Date contact: Datele lui Prenume Nume [#CO12], contact adăugat inițial de tine au fost modificate.",
  },

  // 8. Academie
  {
    id: "academie_material_nou",
    category: "academie",
    label: "Material nou disponibil",
    description: "Un nou capitol a fost adăugat într-un ghid din Academie",
    example: 'Academie: Un nou capitol a fost adăugat în ghidul "Test nume document".',
  },
] as const;

export const NOTIFICATION_SUBTYPE_MAP: Record<NotificationSubtype, NotificationSubtypeMeta> =
  NOTIFICATION_SUBTYPES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<NotificationSubtype, NotificationSubtypeMeta>
  );

export const SYSTEM_NOTIFICATION_SUBTYPES: readonly NotificationSubtypeMeta[] =
  NOTIFICATION_SUBTYPES.filter((s) => s.category === "sistem");

export function getSubtypesForCategory(
  category: NotificationCategory
): NotificationSubtypeMeta[] {
  return NOTIFICATION_SUBTYPES.filter((s) => s.category === category);
}

export function isValidNotificationCategory(value: unknown): value is NotificationCategory {
  return (
    typeof value === "string" &&
    (NOTIFICATION_CATEGORY_ORDER as readonly string[]).includes(value)
  );
}

export function isValidNotificationSubtype(value: unknown): value is NotificationSubtype {
  return typeof value === "string" && value in NOTIFICATION_SUBTYPE_MAP;
}

export interface NotificationPreferences {
  muteAll: boolean;
  categories: Record<NotificationCategory, boolean>;
  subtypes: Record<NotificationSubtype, boolean>;
}

export function createDefaultNotificationPreferences(): NotificationPreferences {
  const categories = {} as Record<NotificationCategory, boolean>;
  for (const cat of NOTIFICATION_CATEGORY_ORDER) {
    categories[cat] = true;
  }
  const subtypes = {} as Record<NotificationSubtype, boolean>;
  for (const sub of NOTIFICATION_SUBTYPES) {
    subtypes[sub.id] = true;
  }
  return {
    muteAll: false,
    categories,
    subtypes,
  };
}

export function normalizeNotificationPreferences(raw: unknown): NotificationPreferences {
  const defaults = createDefaultNotificationPreferences();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, any>;

  const categories = { ...defaults.categories };
  if (obj.categories && typeof obj.categories === "object") {
    for (const cat of NOTIFICATION_CATEGORY_ORDER) {
      if (typeof obj.categories[cat] === "boolean") {
        categories[cat] = obj.categories[cat];
      }
    }
  }

  const subtypes = { ...defaults.subtypes };
  if (obj.subtypes && typeof obj.subtypes === "object") {
    for (const sub of NOTIFICATION_SUBTYPES) {
      if (typeof obj.subtypes[sub.id] === "boolean") {
        subtypes[sub.id] = obj.subtypes[sub.id];
      }
    }
  }

  return {
    muteAll: Boolean(obj.muteAll),
    categories,
    subtypes,
  };
}

export function resolveNotificationSubtype(notification: {
  type?: string;
  subtype?: string;
}): NotificationSubtype | null {
  if (isValidNotificationSubtype(notification.subtype)) {
    return notification.subtype;
  }
  return null;
}

export function resolveNotificationCategory(notification: {
  type?: string;
  subtype?: string;
}): NotificationCategory | null {
  const sub = resolveNotificationSubtype(notification);
  if (sub) {
    return NOTIFICATION_SUBTYPE_MAP[sub].category;
  }
  if (isValidNotificationCategory(notification.type)) {
    return notification.type;
  }
  return null;
}

/**
 * Strict filter ensuring ONLY the new canonical notification types/subtypes
 * appear anywhere in the app (all legacy notification formats are excluded).
 */
export function isCanonicalNotification(notification: {
  type?: string;
  subtype?: string;
}): boolean {
  const sub = resolveNotificationSubtype(notification);
  return sub !== null;
}

export function isNotificationEnabledInPreferences(
  prefs: NotificationPreferences,
  notification: { type?: string; subtype?: string }
): boolean {
  if (prefs.muteAll) return false;
  const subtype = resolveNotificationSubtype(notification);
  if (!subtype) return false;
  const category = NOTIFICATION_SUBTYPE_MAP[subtype].category;
  if (prefs.categories[category] === false) return false;
  if (prefs.subtypes[subtype] === false) return false;
  return true;
}

// ============================================================================
// Calendar mandatory 1-hour reminder constants
// ============================================================================
export const MANDATORY_CALENDAR_REMINDER_MINUTES = 60;
export const MANDATORY_CALENDAR_REMINDER_LABEL = "Cu 1 oră înainte (obligatoriu)";

export function getDefaultActivityReminders(_activityType?: string): string[] {
  return [MANDATORY_CALENDAR_REMINDER_LABEL];
}

// ============================================================================
// Exact Romanian Message Builders with Inline [id tag] Tokens
// ============================================================================

function normalizeRoTextLocal(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function formatNotificationIdTag(rawCode?: string | null): string {
  const cleaned = String(rawCode || "").trim().replace(/^\[|\]$/g, "");
  if (!cleaned) return "";
  const withHash = cleaned.startsWith("#") ? cleaned : `#${cleaned}`;
  return `[${withHash}]`;
}

export function stripNotificationTagBrackets(message: string): string {
  return String(message || "").replace(/\[(#?[A-Za-z0-9._-]+)\]/g, "$1");
}

export interface NotificationTextSegment {
  type: "text" | "tag";
  value: string;
}

/**
 * Safely splits a notification message into plain text segments and `[#ID]` badge segments
 * for JSX rendering (never uses raw HTML injection).
 */
export function tokenizeNotificationMessage(message: string): NotificationTextSegment[] {
  const input = String(message || "");
  if (!input) return [];
  const regex = /\[(#?[A-Za-z0-9._-]+)\]/g;
  const segments: NotificationTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: input.slice(lastIndex, match.index) });
    }
    const rawToken = match[1];
    const displayToken = rawToken.startsWith("#") ? rawToken : `#${rawToken}`;
    segments.push({ type: "tag", value: displayToken });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    segments.push({ type: "text", value: input.slice(lastIndex) });
  }
  return segments;
}

export function resolveRecordNotificationCategory(record: {
  transactionType?: string;
  extractedData?: any;
  criteriiFormular?: any;
  title?: string;
  url?: string;
  propertyId?: string;
}): "inchirieri" | "vanzari" {
  const txCandidates = [
    record.transactionType,
    record.criteriiFormular?.tipTranzactie,
    record.criteriiFormular?.tranzactie,
    record.extractedData?.crmData?.general?.tranzactie,
    record.extractedData?.crmData?.general?.tipTranzactie,
    record.extractedData?.crmData?.pret?.tranzactie,
  ];
  for (const cand of txCandidates) {
    const norm = normalizeRoTextLocal(cand);
    if (!norm) continue;
    if (norm.includes("vanz")) return "vanzari";
    if (norm.includes("inchir") || norm.includes("chiri")) return "inchirieri";
  }

  const propCode = String(record.propertyId || "").trim().toUpperCase();
  if (/^(VL|VC|VP|PV|CV|LV)\d/.test(propCode)) return "vanzari";
  if (/^(IL|IC|IP|PI|CI|LI)\d/.test(propCode)) return "inchirieri";

  const fallbackText = normalizeRoTextLocal(`${record.title || ""} ${record.url || ""}`);
  if (fallbackText.includes("de vanzare") || fallbackText.includes("vanzare")) {
    return "vanzari";
  }
  return "inchirieri";
}

function resolvePropertyNounPhrase(record: Record<string, any>): {
  lower: string;
  capitalized: string;
} {
  const cf = (record.criteriiFormular || record.extractedData?.crmData?.criteriiFormular || {}) as Record<string, any>;
  const rawCat = normalizeRoTextLocal(
    record.categoria ||
      cf.tipProprietate ||
      cf.categorie ||
      record.extractedData?.crmData?.general?.categorie ||
      record.title ||
      ""
  );
  if (rawCat.includes("garsonier")) {
    return { lower: "o garsonieră", capitalized: "O garsonieră" };
  }
  if (rawCat.includes("studio")) {
    return { lower: "un studio", capitalized: "Un studio" };
  }
  if (rawCat.includes("cas") || rawCat.includes("vil")) {
    return { lower: "o casă/vilă", capitalized: "O casă/vilă" };
  }
  if (rawCat.includes("teren")) {
    return { lower: "un teren", capitalized: "Un teren" };
  }
  if (rawCat.includes("birou") || rawCat.includes("birouri")) {
    return { lower: "un spațiu de birouri", capitalized: "Un spațiu de birouri" };
  }
  if (rawCat.includes("comercial") || rawCat.includes("magazin")) {
    return { lower: "un spațiu comercial", capitalized: "Un spațiu comercial" };
  }
  if (rawCat.includes("industrial") || rawCat.includes("hala") || rawCat.includes("depozit")) {
    return { lower: "un spațiu industrial", capitalized: "Un spațiu industrial" };
  }
  return { lower: "un apartament", capitalized: "Un apartament" };
}

function extractRoomsPhrase(record: Record<string, any>): string {
  const cf = (record.criteriiFormular || record.extractedData?.crmData?.criteriiFormular || {}) as Record<string, any>;
  const rawRooms =
    record.rooms ??
    cf.camere ??
    cf.numarCamere ??
    record.extractedData?.crmData?.caracteristici?.camere;

  if (Array.isArray(rawRooms)) {
    const cleaned = rawRooms.map((r) => String(r || "").trim()).filter(Boolean);
    if (cleaned.length > 0) {
      const first = cleaned[0];
      const num = parseInt(first, 10);
      if (Number.isFinite(num) && num > 0) {
        return num === 1 ? " de 1 cameră" : ` de ${num} camere`;
      }
      return ` (${cleaned.join(", ")})`;
    }
  } else if (rawRooms !== undefined && rawRooms !== null && String(rawRooms).trim() !== "") {
    const num = parseInt(String(rawRooms), 10);
    if (Number.isFinite(num) && num > 0) {
      return num === 1 ? " de 1 cameră" : ` de ${num} camere`;
    }
  }
  return "";
}

function extractZonePhrase(record: Record<string, any>): string {
  const cf = (record.criteriiFormular || record.extractedData?.crmData?.criteriiFormular || {}) as Record<string, any>;
  let rawZone = String(record.zone || "").trim();
  if (!rawZone && Array.isArray(record.zoneList) && record.zoneList.length > 0) {
    rawZone = String(record.zoneList[0] || "").trim();
  }
  if (!rawZone && Array.isArray(cf.zone) && cf.zone.length > 0) {
    rawZone = String(cf.zone[0] || "").trim();
  }
  if (!rawZone && typeof cf.zona === "string") {
    rawZone = cf.zona.trim();
  }
  const norm = normalizeRoTextLocal(rawZone);
  if (!rawZone || norm === "nespecificat" || norm === "necunoscut" || norm === "-") {
    return "";
  }
  if (norm.startsWith("zona ")) {
    return ` din ${rawZone}`;
  }
  return ` din zona ${rawZone}`;
}

export interface LeadAssignmentNotificationSpec {
  category: "inchirieri" | "vanzari";
  subtype: NotificationSubtype;
  targetType: "lead" | "cerere" | "proprietate";
  title: string;
  message: string;
}

export function buildLeadAssignmentNotificationSpec(
  record: Record<string, any>
): LeadAssignmentNotificationSpec {
  const category = resolveRecordNotificationCategory(record);
  const rawKind = normalizeRoTextLocal(record.entityKind);
  const rawLeadType = normalizeRoTextLocal(record.leadType);
  const propCode = String(record.propertyId || record.id || "").trim();
  const tag = formatNotificationIdTag(propCode);
  const tagPart = tag ? ` ${tag}` : "";
  const noun = resolvePropertyNounPhrase(record);
  const roomsPart = extractRoomsPhrase(record);
  const zonePart = extractZonePhrase(record);

  let kind: "lead" | "cerere" | "property" = "property";
  if (rawKind === "cerere" || rawKind.includes("cerer")) {
    kind = "cerere";
  } else if (rawKind === "lead") {
    kind = "lead";
  } else if (rawKind === "property" || rawKind === "proprietate") {
    kind = "property";
  } else if (
    rawLeadType.includes("chirias") ||
    rawLeadType.includes("cumparator") ||
    rawLeadType.includes("proprietar") ||
    rawLeadType.includes("locator") ||
    rawLeadType.includes("vanzator")
  ) {
    kind = "lead";
  }

  const isDemandRole =
    rawLeadType.includes("chirias") ||
    rawLeadType.includes("cumparator") ||
    rawLeadType.includes("buyer") ||
    rawLeadType.includes("tenant") ||
    rawLeadType.includes("client");

  if (category === "inchirieri") {
    if (kind === "lead") {
      if (isDemandRole) {
        return {
          category,
          subtype: "inchirieri_lead_chirias",
          targetType: "lead",
          title: "Lead chiriaș",
          message: `Lead chiriaș: Un lead pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} a fost asignat ție.`,
        };
      }
      return {
        category,
        subtype: "inchirieri_lead_locator",
        targetType: "lead",
        title: "Lead locator",
        message: `Lead locator: Un lead pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} a fost asignat ție.`,
      };
    }
    if (kind === "cerere") {
      if (isDemandRole || !rawLeadType.includes("locator")) {
        // Note: most rental cereri are chiriaș unless explicitly locator/proprietar
        const isLocatorCerere =
          rawLeadType.includes("locator") ||
          rawLeadType.includes("proprietar") ||
          rawLeadType.includes("vanzator");
        if (isLocatorCerere) {
          return {
            category,
            subtype: "inchirieri_cerere_locator",
            targetType: "cerere",
            title: "Cerere locator",
            message: `Cerere locator: O cerere pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
          };
        }
        return {
          category,
          subtype: "inchirieri_cerere_chirias",
          targetType: "cerere",
          title: "Cerere chiriaș",
          message: `Cerere chiriaș: O cerere pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
        };
      }
      return {
        category,
        subtype: "inchirieri_cerere_locator",
        targetType: "cerere",
        title: "Cerere locator",
        message: `Cerere locator: O cerere pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
      };
    }
    return {
      category,
      subtype: "inchirieri_proprietate",
      targetType: "proprietate",
      title: "Proprietate de închiriat",
      message: `Proprietate de închiriat: ${noun.capitalized}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
    };
  }

  // Vânzări
  if (kind === "lead") {
    if (isDemandRole) {
      return {
        category,
        subtype: "vanzari_lead_cumparator",
        targetType: "lead",
        title: "Vânzări lead cumpărător",
        message: `Vânzări lead cumpărător: Un lead pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} a fost asignat ție.`,
      };
    }
    return {
      category,
      subtype: "vanzari_lead_vanzator",
      targetType: "lead",
      title: "Vânzări lead vânzător",
      message: `Vânzări lead vânzător: Un lead pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} a fost asignat ție.`,
    };
  }
  if (kind === "cerere") {
    const isSellerCerere =
      rawLeadType.includes("vanzator") ||
      rawLeadType.includes("proprietar") ||
      rawLeadType.includes("locator");
    return {
      category,
      subtype: isSellerCerere ? "vanzari_cerere_vanzator" : "vanzari_cerere_cumparator",
      targetType: "cerere",
      title: "Cerere vânzare",
      message: `Cerere vânzare: O cerere pentru ${noun.lower}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
    };
  }
  return {
    category,
    subtype: "vanzari_proprietate",
    targetType: "proprietate",
    title: "Proprietate de vânzare",
    message: `Proprietate de vânzare: ${noun.capitalized}${tagPart}${roomsPart}${zonePart} tocmai ți-a fost alocată.`,
  };
}

export function buildMatchingNotificationContent(params: {
  scope: "rent" | "sale";
  score: number;
  cerereCode: string;
  propertyCode: string;
}): {
  category: "matching";
  subtype: "matching_inchirieri" | "matching_vanzari";
  title: string;
  message: string;
} {
  const roundedScore = Math.max(0, Math.min(100, Math.round(params.score || 0)));
  const cerereTag = formatNotificationIdTag(params.cerereCode) || "[#C]";
  const propTag = formatNotificationIdTag(params.propertyCode) || "[#P]";
  return {
    category: "matching",
    subtype: params.scope === "sale" ? "matching_vanzari" : "matching_inchirieri",
    title: params.scope === "sale" ? "Matching Vânzări" : "Matching Închirieri",
    message: `Matching: Am identificat o nouă potrivire de ${roundedScore}% între cererea ${cerereTag} și proprietatea ${propTag}.`,
  };
}

export function buildCalendarCustomReminderContent(params: {
  activityType?: string;
  customMessage: string;
}): {
  category: "calendar";
  subtype: "calendar_reamintire_personalizata";
  title: string;
  message: string;
} {
  const prefix = (params.activityType || "Vizionare").trim();
  const body = params.customMessage.trim();
  return {
    category: "calendar",
    subtype: "calendar_reamintire_personalizata",
    title: `${prefix} • Reamintire personalizată`,
    message: `${prefix}: ${body}`,
  };
}

export function buildCalendarMandatoryReminderContent(params: {
  activityType?: string;
  hour: string;
  address?: string;
  ownerName?: string;
  ownerCode?: string;
  clientName?: string;
  clientCode?: string;
  clientRoleLabel?: string;
}): {
  category: "calendar";
  subtype: "calendar_reamintire_obligatorie";
  title: string;
  message: string;
} {
  const prefix = (params.activityType || "Vizionare").trim();
  const lowerPrefix = normalizeRoTextLocal(prefix);
  const eventLabel = lowerPrefix === "vizionare" ? "vizionarea" : `activitatea (${prefix})`;
  const addressClean = String(params.address || "").trim();
  const addressPart = addressClean ? ` din ${addressClean}` : "";

  const parts: string[] = [
    `${prefix}: Astăzi la ora ${params.hour} are loc ${eventLabel}${addressPart}.`,
  ];

  const ownerName = String(params.ownerName || "").trim();
  const ownerTag = formatNotificationIdTag(params.ownerCode);
  if (ownerName) {
    parts.push(`Proprietar: ${ownerName}${ownerTag ? ` ${ownerTag}` : ""}.`);
  }

  const clientName = String(params.clientName || "").trim();
  const clientTag = formatNotificationIdTag(params.clientCode);
  if (clientName) {
    const roleLabel = (params.clientRoleLabel || "Chiriaș").trim();
    parts.push(`${roleLabel}: ${clientName}${clientTag ? ` ${clientTag}` : ""}.`);
  }

  return {
    category: "calendar",
    subtype: "calendar_reamintire_obligatorie",
    title: `${prefix} • În 1 oră`,
    message: parts.join(" "),
  };
}

export function buildContractViewedNotificationContent(params: {
  contractCode: string;
  signerName: string;
  signerCode?: string;
}): {
  category: "documente";
  subtype: "documente_vizualizare_contract";
  title: string;
  message: string;
} {
  const contractTag = formatNotificationIdTag(params.contractCode) || "[#CTR]";
  const signerName = (params.signerName || "Semnatar").trim();
  const signerTag = formatNotificationIdTag(params.signerCode);
  return {
    category: "documente",
    subtype: "documente_vizualizare_contract",
    title: "Vizualizare contract",
    message: `Vizualizare contract: Contractul ${contractTag}, tocmai a fost vizualizat de către ${signerName}${signerTag ? ` ${signerTag}` : ""}.`,
  };
}

export function buildContractSignedNotificationContent(params: {
  contractCode: string;
  signerName: string;
  signerCode?: string;
}): {
  category: "documente";
  subtype: "documente_semnare_contract";
  title: string;
  message: string;
} {
  const contractTag = formatNotificationIdTag(params.contractCode) || "[#CTR]";
  const signerName = (params.signerName || "Semnatar").trim();
  const signerTag = formatNotificationIdTag(params.signerCode);
  return {
    category: "documente",
    subtype: "documente_semnare_contract",
    title: "Semnare contract",
    message: `Semnare contract: Contractul ${contractTag}, tocmai a fost semnat de către ${signerName}${signerTag ? ` ${signerTag}` : ""}.`,
  };
}

export function buildContactModifiedNotificationContent(params: {
  contactName: string;
  contactCode?: string;
}): {
  category: "contacte";
  subtype: "contacte_modificat";
  title: string;
  message: string;
} {
  const contactName = (params.contactName || "Contact").trim();
  const contactTag = formatNotificationIdTag(params.contactCode);
  return {
    category: "contacte",
    subtype: "contacte_modificat",
    title: "Date contact",
    message: `Date contact: Datele lui ${contactName}${contactTag ? ` ${contactTag}` : ""}, contact adăugat inițial de tine au fost modificate.`,
  };
}

export function buildAcademyNewMaterialNotificationContent(params: {
  guideTitle: string;
}): {
  category: "academie";
  subtype: "academie_material_nou";
  title: string;
  message: string;
} {
  const safeTitle = (params.guideTitle || "Ghid Academie").trim();
  return {
    category: "academie",
    subtype: "academie_material_nou",
    title: "Academie",
    message: `Academie: Un nou capitol a fost adăugat în ghidul "${safeTitle}".`,
  };
}
