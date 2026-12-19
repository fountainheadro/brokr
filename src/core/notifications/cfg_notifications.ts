export type NotificationCategory =
  | "platforma"
  | "agentie"
  | "activitati"
  | "documente"
  | "inchirieri"
  | "vanzari";

export type LegacyNotificationType =
  | "lead"
  | "viewing"
  | "system"
  | "cerere"
  | "proprietate";

export type StoredNotificationType = NotificationCategory | LegacyNotificationType;

export interface NotificationCategoryMeta {
  id: NotificationCategory;
  label: string;
  shortLabel: string;
  description: string;
  boxStyle: string;
  badgeStyle: string;
  iconColorClass: string;
}

export const NOTIFICATION_CATEGORY_ORDER: NotificationCategory[] = [
  "platforma",
  "agentie",
  "activitati",
  "documente",
  "inchirieri",
  "vanzari",
];

export const NOTIFICATION_CATEGORY_META: Record<NotificationCategory, NotificationCategoryMeta> = {
  platforma: {
    id: "platforma",
    label: "Platformă",
    shortLabel: "Platformă",
    description: "Mesaje trimise de administratorul platformei (Super Admin)",
    boxStyle: "bg-brand-navy/10 text-brand-navy border border-brand-navy/20",
    badgeStyle: "border-brand-navy/20 bg-brand-navy/5 text-brand-navy",
    iconColorClass: "text-brand-navy",
  },
  agentie: {
    id: "agentie",
    label: "Agenție",
    shortLabel: "Agenție",
    description: "Mesaje trimise de administratorul agenției",
    boxStyle: "bg-indigo-50 text-indigo-700 border border-indigo-200",
    badgeStyle: "border-indigo-200 bg-indigo-50 text-indigo-700",
    iconColorClass: "text-indigo-700",
  },
  activitati: {
    id: "activitati",
    label: "Activități",
    shortLabel: "Activități",
    description: "Mementouri pentru activitățile create de tine sau atribuite ție",
    boxStyle: "bg-brand-gold/15 text-brand-gold border border-brand-gold/30",
    badgeStyle: "border-brand-gold/30 bg-brand-gold/10 text-brand-navy",
    iconColorClass: "text-brand-gold",
  },
  documente: {
    id: "documente",
    label: "Documente",
    shortLabel: "Documente",
    description: "Notificări când fiecare parte a semnat un document",
    boxStyle: "bg-sky-50 text-sky-700 border border-sky-200",
    badgeStyle: "border-sky-200 bg-sky-50 text-sky-700",
    iconColorClass: "text-sky-700",
  },
  inchirieri: {
    id: "inchirieri",
    label: "Închirieri",
    shortLabel: "Închirieri",
    description: "Când un lead, o cerere sau o proprietate de închiriere îți este atribuită",
    boxStyle: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    badgeStyle: "border-emerald-200 bg-emerald-50 text-emerald-700",
    iconColorClass: "text-emerald-700",
  },
  vanzari: {
    id: "vanzari",
    label: "Vânzări",
    shortLabel: "Vânzări",
    description: "Când un lead, o cerere sau o proprietate de vânzare îți este atribuită",
    boxStyle: "bg-amber-50 text-amber-700 border border-amber-200",
    badgeStyle: "border-amber-200 bg-amber-50 text-amber-700",
    iconColorClass: "text-amber-700",
  },
};

function stripDiacriticsLower(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizeNotificationCategory(notification: {
  type?: string | null;
  title?: string | null;
  message?: string | null;
  transactionType?: string | null;
  targetType?: string | null;
}): NotificationCategory {
  const rawType = stripDiacriticsLower(notification.type);

  if (
    rawType === "platforma" ||
    rawType === "agentie" ||
    rawType === "activitati" ||
    rawType === "documente" ||
    rawType === "inchirieri" ||
    rawType === "vanzari"
  ) {
    return rawType;
  }

  if (rawType === "viewing" || rawType === "activity" || notification.targetType === "viewing" || notification.targetType === "activity") {
    return "activitati";
  }

  if (rawType === "document" || notification.targetType === "document") {
    return "documente";
  }

  if (rawType === "system" || !rawType) {
    return "platforma";
  }

  // Legacy 'lead' | 'cerere' | 'proprietate' -> split between Închirieri / Vânzări
  const txText = stripDiacriticsLower(
    `${notification.transactionType || ""} ${notification.title || ""} ${notification.message || ""}`
  );
  if (
    txText.includes("inchir") ||
    txText.includes("chirias") ||
    /#(rl|rr|rp|lr|pr)\d+/i.test(`${notification.title || ""} ${notification.message || ""}`)
  ) {
    return "inchirieri";
  }
  return "vanzari";
}

export interface ActivityReminderOption {
  key: string;
  label: string;
  offsetMinutes: number;
  phraseBefore: string;
}

export const ACTIVITY_REMINDER_OPTIONS: ActivityReminderOption[] = [
  { key: "1mo", label: "1 lună înainte", offsetMinutes: 30 * 24 * 60, phraseBefore: "peste 1 lună" },
  { key: "1w", label: "1 săptămână înainte", offsetMinutes: 7 * 24 * 60, phraseBefore: "peste 1 săptămână" },
  { key: "3d", label: "3 zile înainte", offsetMinutes: 3 * 24 * 60, phraseBefore: "peste 3 zile" },
  { key: "2d", label: "2 zile înainte", offsetMinutes: 2 * 24 * 60, phraseBefore: "peste 2 zile" },
  { key: "24h", label: "24 ore înainte", offsetMinutes: 24 * 60, phraseBefore: "peste 24 de ore" },
  { key: "12h", label: "12 ore înainte", offsetMinutes: 12 * 60, phraseBefore: "peste 12 ore" },
  { key: "6h", label: "6 ore înainte", offsetMinutes: 6 * 60, phraseBefore: "peste 6 ore" },
  { key: "3h", label: "3 ore înainte", offsetMinutes: 3 * 60, phraseBefore: "peste 3 ore" },
  { key: "2h", label: "2 ore înainte", offsetMinutes: 2 * 60, phraseBefore: "peste 2 ore" },
  { key: "1h", label: "1 oră înainte", offsetMinutes: 60, phraseBefore: "peste 1 oră" },
  { key: "0m", label: "La ora activității", offsetMinutes: 0, phraseBefore: "acum" },
];

export const ACTIVITY_REMINDER_LABELS: string[] = ACTIVITY_REMINDER_OPTIONS.map((o) => o.label);

const MAJOR_ACTIVITY_DEFAULT_REMINDERS = [
  "24 ore înainte",
  "3 ore înainte",
  "La ora activității",
];

const QUICK_ACTIVITY_DEFAULT_REMINDERS = [
  "3 ore înainte",
  "La ora activității",
];

/**
 * Returns the default reminder intervals for a given activity type:
 * - Vizionare, Întâlnire, Evaluare, Semnare (and Semnare Contract): 24h before, 3h before, at activity time
 * - Apel, Notă, Altele: 3h before, at activity time
 */
export function getDefaultActivityReminders(activityType?: string | null): string[] {
  const norm = stripDiacriticsLower(activityType);
  if (
    norm === "vizionare" ||
    norm === "intalnire" ||
    norm === "evaluare" ||
    norm === "semnare" ||
    norm === "semnare contract"
  ) {
    return [...MAJOR_ACTIVITY_DEFAULT_REMINDERS];
  }
  return [...QUICK_ACTIVITY_DEFAULT_REMINDERS];
}

export function resolveActivityReminderOption(value: string): ActivityReminderOption | undefined {
  const norm = stripDiacriticsLower(value);
  return ACTIVITY_REMINDER_OPTIONS.find(
    (opt) =>
      opt.key === norm ||
      stripDiacriticsLower(opt.label) === norm ||
      (norm === "1 zi inainte" && opt.key === "24h") ||
      (norm === "1 day before" && opt.key === "24h")
  );
}

/**
 * Determines whether a lead, cerere, or proprietate belongs to 'inchirieri' or 'vanzari'.
 */
export function resolveRecordNotificationCategory(record: Record<string, any>): "inchirieri" | "vanzari" {
  const leadTypeNorm = stripDiacriticsLower(
    record.leadType || record.role || record.clientType || record.tipLead
  );
  if (leadTypeNorm.includes("chirias") || leadTypeNorm === "renter") {
    return "inchirieri";
  }
  if (leadTypeNorm.includes("cumparator") || leadTypeNorm === "buyer") {
    return "vanzari";
  }

  const txNorm = stripDiacriticsLower(
    record.transactionType || record.extractedData?.crmData?.detaliiGenerale?.tranzactie
  );
  if (txNorm.includes("inchir")) {
    return "inchirieri";
  }
  if (txNorm.includes("vanz") || txNorm.includes("cump")) {
    return "vanzari";
  }

  const code = String(record.propertyId || "").trim().toUpperCase();
  if (/^(RL|RR|RP|LR|PR)\d+/i.test(code)) {
    return "inchirieri";
  }
  return "vanzari";
}

/**
 * Returns the Romanian label ('Lead', 'Cerere', or 'Proprietate') for a CRM record.
 */
export function resolveRecordEntityKindLabel(record: Record<string, any>): {
  kind: "lead" | "cerere" | "property";
  label: string;
  assignedArticle: string;
} {
  const explicit = stripDiacriticsLower(record.entityKind);
  if (explicit === "cerere") {
    return { kind: "cerere", label: "Cerere", assignedArticle: "o cerere" };
  }
  if (explicit === "property" || explicit === "proprietate") {
    return { kind: "property", label: "Proprietate", assignedArticle: "o proprietate" };
  }
  if (explicit === "lead") {
    return { kind: "lead", label: "Lead", assignedArticle: "un lead" };
  }

  const code = String(record.propertyId || "").trim().toUpperCase();
  if (/^(RR|SR|RB)\d+/i.test(code)) {
    return { kind: "cerere", label: "Cerere", assignedArticle: "o cerere" };
  }
  if (/^(RP|SP|PR|PS|P)\d+/i.test(code)) {
    return { kind: "property", label: "Proprietate", assignedArticle: "o proprietate" };
  }
  return { kind: "lead", label: "Lead", assignedArticle: "un lead" };
}
