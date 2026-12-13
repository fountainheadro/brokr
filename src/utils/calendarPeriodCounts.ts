import {
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { Activity } from "../services/activityService";
import type { Viewing } from "../services/viewingsService";
import type { StaffMember } from "../services/staffService";
import { normalizeRoText } from "./olxFilterUtils";

export interface CalendarPeriodCounts {
  day: number;
  week: number;
  month: number;
}

export interface CalendarPeriodRanges {
  today: string;
  weekStart: string;
  weekEnd: string;
  monthStart: string;
  monthEnd: string;
  fetchStart: string;
  fetchEnd: string;
}

export interface CalendarAgentIdentity {
  uid?: string;
  email?: string;
  fullName?: string;
}

export function getCalendarPeriodRanges(now: Date = new Date()): CalendarPeriodRanges {
  const today = format(now, "yyyy-MM-dd");
  const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const monthStart = format(startOfMonth(now), "yyyy-MM-dd");
  const monthEnd = format(endOfMonth(now), "yyyy-MM-dd");

  return {
    today,
    weekStart,
    weekEnd,
    monthStart,
    monthEnd,
    fetchStart: weekStart < monthStart ? weekStart : monthStart,
    fetchEnd: weekEnd > monthEnd ? weekEnd : monthEnd,
  };
}

/**
 * Computes deduplicated activity counts for Azi (current day), Săptămână (current Mon–Sun week),
 * and Lună (current calendar month) using the exact same viewing+activity merge and default
 * logged-in agent scope as `CalendarView`.
 */
export function computeCalendarPeriodCounts(params: {
  viewings: readonly Viewing[];
  activities: readonly Activity[];
  staffMembers: readonly StaffMember[];
  currentUserProfile: CalendarAgentIdentity;
  ranges?: CalendarPeriodRanges;
}): CalendarPeriodCounts {
  const { viewings, activities, staffMembers, currentUserProfile } = params;
  const ranges = params.ranges || getCalendarPeriodRanges();

  // Build O(1) lookup from viewing id / activityId to Activity metadata
  const activitiesByKey = new Map<string, Activity>();
  for (const act of activities) {
    if (act.id) {
      activitiesByKey.set(act.id, act);
      activitiesByKey.set(`view_${act.id}`, act);
    }
    if (act.activityId) {
      activitiesByKey.set(act.activityId, act);
    }
  }

  // Merge viewings + standalone activities without double-counting mirrored entries
  const merged: Viewing[] = [];
  const seenIds = new Set<string>();
  const seenActivityIds = new Set<string>();

  for (const v of viewings) {
    const rawId = v.id ? String(v.id).trim() : "";
    const canonicalId = rawId.startsWith("view_") ? rawId.slice(5) : rawId;
    const actCode = v.activityId ? String(v.activityId).trim() : "";
    if (
      (rawId && seenIds.has(rawId)) ||
      (canonicalId && seenIds.has(canonicalId)) ||
      (actCode && seenActivityIds.has(actCode))
    ) {
      continue;
    }
    if (rawId) seenIds.add(rawId);
    if (canonicalId) {
      seenIds.add(canonicalId);
      seenIds.add(`view_${canonicalId}`);
    }
    if (actCode) seenActivityIds.add(actCode);
    merged.push(v);
  }

  for (const act of activities) {
    const rawId = act.id ? String(act.id).trim() : "";
    const actCode = act.activityId ? String(act.activityId).trim() : "";
    const alreadyPresent =
      (rawId && (seenIds.has(rawId) || seenIds.has(`view_${rawId}`))) ||
      (actCode && seenActivityIds.has(actCode));
    if (!alreadyPresent) {
      if (rawId) {
        seenIds.add(rawId);
        seenIds.add(`view_${rawId}`);
      }
      if (actCode) seenActivityIds.add(actCode);
      merged.push({
        id: rawId ? `view_${rawId}` : undefined,
        activityId: act.activityId,
        propertyId: act.propertyId || "",
        contactId: act.clientId || act.activityId || "",
        contactName: act.clientName || "Client",
        agentId: act.staffId,
        agentName: act.staffName,
        date: act.date,
        hour: act.hour,
        createdAt: act.createdAt,
        updatedAt: act.updatedAt,
      });
    }
  }

  // Resolve default logged-in agent scope identically to CalendarView
  const uid = (currentUserProfile.uid || "").trim();
  const email = (currentUserProfile.email || "").trim().toLowerCase();
  const selfNameNorm = normalizeRoText(currentUserProfile.fullName || "");

  const matchedMember = staffMembers.find(
    (m) =>
      (uid && m.userId && m.userId === uid) ||
      (email && m.email && m.email.trim().toLowerCase() === email) ||
      (selfNameNorm && normalizeRoText(m.name || "") === selfNameNorm)
  );

  const defaultAgentName =
    matchedMember?.name?.trim() || currentUserProfile.fullName?.trim() || "";
  const activeAgentNorm = defaultAgentName ? normalizeRoText(defaultAgentName) : "";
  const activeAgentIds = new Set<string>(
    [uid, matchedMember?.staffId, matchedMember?.id, matchedMember?.userId]
      .map((id) => String(id || "").trim())
      .filter(Boolean)
  );

  let day = 0;
  let week = 0;
  let month = 0;

  for (const item of merged) {
    const dateStr = typeof item.date === "string" ? item.date.trim() : "";
    if (!dateStr) continue;

    if (activeAgentNorm) {
      const linkedActivity =
        (item.id ? activitiesByKey.get(item.id) : undefined) ||
        (item.id?.startsWith("view_") ? activitiesByKey.get(item.id.slice(5)) : undefined) ||
        (item.activityId ? activitiesByKey.get(item.activityId) : undefined);

      const staffName = (item.agentName || linkedActivity?.staffName || "").trim();
      const eventAgentNameNorm = normalizeRoText(staffName);
      const eventAgentId = (
        item.agentId ||
        linkedActivity?.staffId ||
        linkedActivity?.assignedUserId ||
        ""
      ).trim();

      const matchesId = Boolean(eventAgentId && activeAgentIds.has(eventAgentId));
      const matchesName = Boolean(
        eventAgentNameNorm &&
          (eventAgentNameNorm === activeAgentNorm ||
            eventAgentNameNorm.includes(activeAgentNorm) ||
            activeAgentNorm.includes(eventAgentNameNorm))
      );

      if (!matchesId && !matchesName) continue;
    }

    if (dateStr === ranges.today) {
      day += 1;
    }
    if (dateStr >= ranges.weekStart && dateStr <= ranges.weekEnd) {
      week += 1;
    }
    if (dateStr >= ranges.monthStart && dateStr <= ranges.monthEnd) {
      month += 1;
    }
  }

  return { day, week, month };
}
