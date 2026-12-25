import type { CallCenterMainSourceCategory } from "./cfg_social-media-platforms";
import type { AgentReportTransactionTab } from "./utl_agent-reports-aggregator";

export interface CallCenterEvolutionPoint {
  key: string;
  label: string;
  portals: number;
  socialMedia: number;
  otherSources: number;
  total: number;
}

export interface CallCenterEvolutionSeries {
  current: CallCenterEvolutionPoint[];
  previous: CallCenterEvolutionPoint[];
  canCompare: boolean;
  previousPeriodLabel: string;
}

export interface CallCenterEvolutionByTransaction {
  total: CallCenterEvolutionSeries;
  rent: CallCenterEvolutionSeries;
  sale: CallCenterEvolutionSeries;
}

export interface CategorizedTimeSample {
  day: string;
  hour: number;
  tx: AgentReportTransactionTab;
  category: CallCenterMainSourceCategory;
}

const RO_MONTH_SHORT = [
  "Ian",
  "Feb",
  "Mar",
  "Apr",
  "Mai",
  "Iun",
  "Iul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function parseIsoDayUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y || 2025, (m || 1) - 1, d || 1, 12, 0, 0));
}

export function formatUtcIsoDay(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addUtcDaysIso(iso: string, deltaDays: number): string {
  const d = parseIsoDayUtc(iso);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUtcIsoDay(d);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = parseIsoDayUtc(startIso).getTime();
  const end = parseIsoDayUtc(endIso).getTime();
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

function getMondayOfIsoWeek(iso: string): string {
  const d = parseIsoDayUtc(iso);
  const dow = d.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offset);
  return formatUtcIsoDay(d);
}

function formatShortDayRo(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
}

function formatFullDayRo(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

function formatShortMonthRo(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const monthLabel = RO_MONTH_SHORT[(m || 1) - 1] || String(m);
  return `${monthLabel} ${String(y).slice(-2)}`;
}

export function computePreviousPeriodRange(
  dateFrom: string,
  dateTo: string
): { prevFrom: string; prevTo: string; label: string } | null {
  if (!dateFrom || !dateTo) return null;
  const spanDays = diffDaysInclusive(dateFrom, dateTo);
  const prevTo = addUtcDaysIso(dateFrom, -1);
  const prevFrom = addUtcDaysIso(dateFrom, -spanDays);
  const label =
    prevFrom === prevTo
      ? formatFullDayRo(prevFrom)
      : `${formatShortDayRo(prevFrom)} – ${formatShortDayRo(prevTo)}`;
  return { prevFrom, prevTo, label };
}

function addSampleToPoint(
  pt: CallCenterEvolutionPoint,
  category: CallCenterMainSourceCategory
): void {
  pt.total++;
  if (category === "portals") pt.portals++;
  else if (category === "socialMedia") pt.socialMedia++;
  else pt.otherSources++;
}

function buildCategorizedBucketsForRange(
  samples: CategorizedTimeSample[],
  startDay: string,
  endDay: string,
  forcedGranularity?: "4h" | "day" | "week" | "month"
): { points: CallCenterEvolutionPoint[]; granularity: "4h" | "day" | "week" | "month" } {
  if (!startDay || !endDay) {
    return { points: [], granularity: forcedGranularity || "day" };
  }

  let sDay = startDay;
  let eDay = endDay;
  if (sDay > eDay) {
    const tmp = sDay;
    sDay = eDay;
    eDay = tmp;
  }

  const spanDays = diffDaysInclusive(sDay, eDay);
  const granularity =
    forcedGranularity ||
    (sDay === eDay ? "4h" : spanDays <= 31 ? "day" : spanDays <= 120 ? "week" : "month");

  if (granularity === "4h") {
    const slots = [0, 4, 8, 12, 16, 20];
    const buckets = new Map<string, CallCenterEvolutionPoint>();
    for (const h of slots) {
      const key = `${sDay}-${String(h).padStart(2, "0")}`;
      buckets.set(key, {
        key,
        label: `${String(h).padStart(2, "0")}:00`,
        portals: 0,
        socialMedia: 0,
        otherSources: 0,
        total: 0,
      });
    }
    for (const sample of samples) {
      if (sample.day !== sDay) continue;
      const slotHour = Math.floor(sample.hour / 4) * 4;
      const pt = buckets.get(`${sDay}-${String(slotHour).padStart(2, "0")}`);
      if (pt) addSampleToPoint(pt, sample.category);
    }
    return { points: Array.from(buckets.values()), granularity };
  }

  if (granularity === "day") {
    const buckets = new Map<string, CallCenterEvolutionPoint>();
    const cur = parseIsoDayUtc(sDay);
    const end = parseIsoDayUtc(eDay);
    while (cur.getTime() <= end.getTime()) {
      const iso = formatUtcIsoDay(cur);
      buckets.set(iso, {
        key: iso,
        label: formatShortDayRo(iso),
        portals: 0,
        socialMedia: 0,
        otherSources: 0,
        total: 0,
      });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    for (const sample of samples) {
      const pt = buckets.get(sample.day);
      if (pt) addSampleToPoint(pt, sample.category);
    }
    return { points: Array.from(buckets.values()), granularity };
  }

  if (granularity === "week") {
    const buckets = new Map<string, CallCenterEvolutionPoint>();
    const firstMonday = getMondayOfIsoWeek(sDay);
    const lastMonday = getMondayOfIsoWeek(eDay);
    const cur = parseIsoDayUtc(firstMonday);
    const end = parseIsoDayUtc(lastMonday);
    while (cur.getTime() <= end.getTime()) {
      const weekIso = formatUtcIsoDay(cur);
      buckets.set(weekIso, {
        key: weekIso,
        label: formatShortDayRo(weekIso),
        portals: 0,
        socialMedia: 0,
        otherSources: 0,
        total: 0,
      });
      cur.setUTCDate(cur.getUTCDate() + 7);
    }
    for (const sample of samples) {
      if (sample.day < sDay || sample.day > eDay) continue;
      const weekIso = getMondayOfIsoWeek(sample.day);
      const pt = buckets.get(weekIso);
      if (pt) addSampleToPoint(pt, sample.category);
    }
    return { points: Array.from(buckets.values()), granularity };
  }

  // Monthly buckets (capped to last 24 months)
  const [startY, startM] = sDay.split("-").map(Number);
  const [endY, endM] = eDay.split("-").map(Number);
  const allMonths: string[] = [];
  let y = startY || 2025;
  let m = startM || 1;
  const targetY = endY || y;
  const targetM = endM || m;
  let guard = 0;
  while ((y < targetY || (y === targetY && m <= targetM)) && guard < 120) {
    allMonths.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    guard++;
  }
  const visibleMonths = allMonths.length > 24 ? allMonths.slice(-24) : allMonths;
  const buckets = new Map<string, CallCenterEvolutionPoint>();
  for (const ym of visibleMonths) {
    buckets.set(ym, {
      key: ym,
      label: formatShortMonthRo(ym),
      portals: 0,
      socialMedia: 0,
      otherSources: 0,
      total: 0,
    });
  }
  for (const sample of samples) {
    if (sample.day < sDay || sample.day > eDay) continue;
    const pt = buckets.get(sample.day.slice(0, 7));
    if (pt) addSampleToPoint(pt, sample.category);
  }
  return { points: Array.from(buckets.values()), granularity };
}

function alignPreviousToCurrentLength(
  previous: CallCenterEvolutionPoint[],
  targetLength: number
): CallCenterEvolutionPoint[] {
  if (targetLength === 0) return [];
  if (previous.length === targetLength) return previous;
  if (previous.length > targetLength) return previous.slice(-targetLength);
  const padCount = targetLength - previous.length;
  const padded: CallCenterEvolutionPoint[] = [];
  for (let i = 0; i < padCount; i++) {
    padded.push({
      key: `pad-${i}`,
      label: "—",
      portals: 0,
      socialMedia: 0,
      otherSources: 0,
      total: 0,
    });
  }
  return [...padded, ...previous];
}

function buildSingleTransactionEvolution(
  currentSamples: CategorizedTimeSample[],
  previousSamples: CategorizedTimeSample[],
  dateFrom: string,
  dateTo: string
): CallCenterEvolutionSeries {
  const validCurrent = currentSamples.filter((s) => Boolean(s.day));

  let startDay = dateFrom;
  let endDay = dateTo;
  if (!startDay || !endDay) {
    if (validCurrent.length === 0) {
      return { current: [], previous: [], canCompare: false, previousPeriodLabel: "" };
    }
    let minDay = validCurrent[0].day;
    let maxDay = validCurrent[0].day;
    for (const s of validCurrent) {
      if (s.day < minDay) minDay = s.day;
      if (s.day > maxDay) maxDay = s.day;
    }
    if (!startDay) startDay = minDay;
    if (!endDay) endDay = maxDay;
  }

  const { points: currentPoints, granularity } = buildCategorizedBucketsForRange(
    validCurrent,
    startDay,
    endDay
  );

  const prevRange = computePreviousPeriodRange(dateFrom, dateTo);
  if (!prevRange) {
    return {
      current: currentPoints,
      previous: [],
      canCompare: false,
      previousPeriodLabel: "",
    };
  }

  const validPrev = previousSamples.filter((s) => Boolean(s.day));
  const { points: rawPrevPoints } = buildCategorizedBucketsForRange(
    validPrev,
    prevRange.prevFrom,
    prevRange.prevTo,
    granularity
  );

  return {
    current: currentPoints,
    previous: alignPreviousToCurrentLength(rawPrevPoints, currentPoints.length),
    canCompare: true,
    previousPeriodLabel: prevRange.label,
  };
}

export function buildCallCenterEvolutionBundle(params: {
  currentSamples: CategorizedTimeSample[];
  previousSamples: CategorizedTimeSample[];
  dateFrom: string;
  dateTo: string;
}): CallCenterEvolutionByTransaction {
  const { currentSamples, previousSamples, dateFrom, dateTo } = params;
  return {
    total: buildSingleTransactionEvolution(currentSamples, previousSamples, dateFrom, dateTo),
    rent: buildSingleTransactionEvolution(
      currentSamples.filter((s) => s.tx === "Inchiriere"),
      previousSamples.filter((s) => s.tx === "Inchiriere"),
      dateFrom,
      dateTo
    ),
    sale: buildSingleTransactionEvolution(
      currentSamples.filter((s) => s.tx === "Vanzare"),
      previousSamples.filter((s) => s.tx === "Vanzare"),
      dateFrom,
      dateTo
    ),
  };
}
