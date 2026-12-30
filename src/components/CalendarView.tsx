import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import {
  Building2,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  MapPin,
  MessageSquare,
  Compass,
} from "lucide-react";
import {
  format,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  addDays,
  subDays,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  eachDayOfInterval,
  parseISO,
} from "date-fns";
import { ro } from "date-fns/locale";
import { viewingsService, Viewing } from "../services/viewingsService";
import { activityService, Activity, ActivityType, ActivityStatus } from "../services/activityService";
import { Lead } from "../services/leadsService";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { AtmPrimaryActionButton } from "../ui/atoms/common/atm_primary-action-button";
import { AtmCalendarViewModeSelect } from "../ui/atoms/common/atm_calendar-view-mode-select";
import { MolPageHeaderBar } from "../ui/molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs } from "../ui/molecules/common/mol_submenu-tabs";
import { MolFilterTriggerButton } from "../ui/molecules/common/mol_filter-trigger-button";
import { ActiveFilterTagsBar } from "./ActiveFilterTagsBar";
import {
  CalendarFilterDrawer,
  type CalendarFilters,
  DEFAULT_CALENDAR_FILTERS,
  countActiveCalendarFilters,
  buildCalendarActiveFilterTags,
} from "./CalendarFilterDrawer";
import { normalizeRoText } from "../utils/olxFilterUtils";
import { auth } from "../lib/firebase";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../core/crm/ctx_entity-navigation";
import { resolveSyncedCurrentUserProfile } from "../utils/userProfileSync";

function getCurrentHalfHourSlot(): string {
  const now = new Date();
  const hStr = now.getHours().toString().padStart(2, "0");
  const mStr = now.getMinutes() >= 30 ? "30" : "00";
  return `${hStr}:${mStr}`;
}

const ViewingDetailsModal = lazyWithRetry(() =>
  import("./ViewingDetailsModal").then((m) => ({ default: m.ViewingDetailsModal }))
);

export type CalendarViewMode = "month" | "week" | "day";

export interface CalendarDeepLinkTarget {
  activityId?: string;
  date?: string;
  hour?: string;
}

interface CalendarViewProps {
  leads?: Lead[];
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  activeViewMode?: CalendarViewMode;
  onViewModeChange?: (mode: CalendarViewMode) => void;
  calendarResetSignal?: number;
  focusedTarget?: CalendarDeepLinkTarget | null;
  onConsumeFocusedTarget?: () => void;
  onAddActivityClick?: (defaultDate?: string, defaultHour?: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  leads = [],
  contacts = [],
  staffMembers = [],
  activeViewMode,
  onViewModeChange,
  calendarResetSignal,
  focusedTarget = null,
  onConsumeFocusedTarget,
  onAddActivityClick,
}) => {
  const { tenant, membership, tenantContext } = useTenantContext();
  const entityNav = useEntityNavigation();
  const [internalViewMode, setInternalViewMode] = useState<CalendarViewMode>(
    activeViewMode || "month"
  );
  const viewMode = activeViewMode ?? internalViewMode;
  const setViewMode = (nextMode: CalendarViewMode) => {
    setInternalViewMode(nextMode);
    onViewModeChange?.(nextMode);
  };
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const prevResetSignalRef = useRef<number | undefined>(calendarResetSignal);

  useEffect(() => {
    if (
      calendarResetSignal !== undefined &&
      calendarResetSignal !== prevResetSignalRef.current
    ) {
      prevResetSignalRef.current = calendarResetSignal;
      setCurrentDate(new Date());
    }
  }, [calendarResetSignal]);

  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [filters, setFilters] = useState<CalendarFilters>({ ...DEFAULT_CALENDAR_FILTERS });
  const [activeStatusTab, setActiveStatusTab] = useState<ActivityStatus>("Programată");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedViewing, setSelectedViewing] = useState<Viewing | null>(null);
  const [isViewingDetailsOpen, setIsViewingDetailsOpen] = useState(false);
  const [viewingDetailsReady, setViewingDetailsReady] = useState(false);
  const [currentIntervalSlot, setCurrentIntervalSlot] = useState<string>(() =>
    getCurrentHalfHourSlot()
  );
  const currentIntervalSlotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCurrentIntervalSlot(getCurrentHalfHourSlot());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (viewMode !== "day") return;
    setCurrentIntervalSlot(getCurrentHalfHourSlot());
    const frame = requestAnimationFrame(() => {
      currentIntervalSlotRef.current?.scrollIntoView({ behavior: "auto", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [viewMode, currentDate]);

  const currentUserProfile = useMemo(
    () =>
      resolveSyncedCurrentUserProfile({
        user: auth.currentUser,
        tenantContext,
        membership,
        tenant,
      }),
    [tenantContext, membership, tenant]
  );

  // Build list of selectable agents from staffMembers + current user
  const selectableAgents = useMemo(() => {
    const byNorm = new Map<string, { key: string; name: string; staffId?: string; userId?: string }>();
    for (const member of staffMembers) {
      const displayName = (member.name || `${member.firstName || ""} ${member.lastName || ""}`).trim();
      if (!displayName) continue;
      const norm = normalizeRoText(displayName);
      if (!byNorm.has(norm)) {
        byNorm.set(norm, {
          key: displayName,
          name: displayName,
          staffId: member.staffId || member.id,
          userId: member.userId,
        });
      }
    }
    const selfName = (currentUserProfile.fullName || "").trim();
    if (selfName && !byNorm.has(normalizeRoText(selfName))) {
      byNorm.set(normalizeRoText(selfName), {
        key: selfName,
        name: selfName,
        userId: currentUserProfile.uid || auth.currentUser?.uid,
      });
    }
    return Array.from(byNorm.values()).sort((a, b) => a.name.localeCompare(b.name, "ro"));
  }, [staffMembers, currentUserProfile.fullName, currentUserProfile.uid]);

  // Default selected agent to the currently logged-in agent
  const defaultAgentKey = useMemo(() => {
    const uid = currentUserProfile.uid || auth.currentUser?.uid || "";
    const email = (currentUserProfile.email || auth.currentUser?.email || "").trim().toLowerCase();
    const selfNameNorm = normalizeRoText(currentUserProfile.fullName || "");

    const matchedMember = staffMembers.find(
      (m) =>
        (uid && m.userId && m.userId === uid) ||
        (email && m.email && m.email.trim().toLowerCase() === email) ||
        (selfNameNorm && normalizeRoText(m.name || "") === selfNameNorm)
    );
    if (matchedMember?.name?.trim()) return matchedMember.name.trim();
    if (currentUserProfile.fullName?.trim()) return currentUserProfile.fullName.trim();
    return selectableAgents[0]?.key || "all";
  }, [currentUserProfile, staffMembers, selectableAgents]);

  const [selectedAgentKey, setSelectedAgentKey] = useState<string>("");
  const activeAgentKey = selectedAgentKey || defaultAgentKey;

  // Compute exact visible ISO date window [rangeStart, rangeEnd] for monthly / weekly / daily view
  const visibleDateWindow = useMemo(() => {
    if (viewMode === "month") {
      const monthStart = startOfMonth(currentDate);
      const monthEnd = endOfMonth(monthStart);
      return {
        start: format(startOfWeek(monthStart, { weekStartsOn: 1 }), "yyyy-MM-dd"),
        end: format(endOfWeek(monthEnd, { weekStartsOn: 1 }), "yyyy-MM-dd"),
      };
    }
    if (viewMode === "week") {
      return {
        start: format(startOfWeek(currentDate, { weekStartsOn: 1 }), "yyyy-MM-dd"),
        end: format(endOfWeek(currentDate, { weekStartsOn: 1 }), "yyyy-MM-dd"),
      };
    }
    const dayStr = format(currentDate, "yyyy-MM-dd");
    return { start: dayStr, end: dayStr };
  }, [viewMode, currentDate]);

  // Refresh when local mutations create/update/delete a viewing or activity
  useEffect(() => {
    const onCollectionUpdate = (ev: Event) => {
      const col = (ev as CustomEvent<{ collection?: string }>).detail?.collection;
      if (col === "viewings" || col === "activities") {
        setRefreshTick((t) => t + 1);
      }
    };
    window.addEventListener("brokr:crm-collection-updated", onCollectionUpdate);
    return () => window.removeEventListener("brokr:crm-collection-updated", onCollectionUpdate);
  }, []);

  // Fetch ONLY viewings and activities inside the active visible period (zero unbounded listeners)
  useEffect(() => {
    let active = true;
    const loadWindowEvents = async () => {
      setIsLoadingEvents(true);
      try {
        const [windowViewings, windowActivities] = await Promise.all([
          viewingsService.fetchViewingsInDateRange(visibleDateWindow.start, visibleDateWindow.end, {
            limit: 120,
          }),
          activityService.fetchActivitiesInDateRange(visibleDateWindow.start, visibleDateWindow.end, {
            limit: 120,
          }),
        ]);
        if (!active) return;
        setViewings(windowViewings);
        setActivities(windowActivities);
      } finally {
        if (active) setIsLoadingEvents(false);
      }
    };
    void loadWindowEvents();
    return () => {
      active = false;
    };
  }, [visibleDateWindow.start, visibleDateWindow.end, tenant?.id, refreshTick]);

  // Deep-link from Calendar notification: jump to date and open matching activity/viewing modal
  useEffect(() => {
    if (!focusedTarget) return;
    if (focusedTarget.date) {
      const parsed = parseISO(focusedTarget.date);
      if (!Number.isNaN(parsed.getTime()) && !isSameDay(parsed, currentDate)) {
        setCurrentDate(parsed);
        setViewMode("day");
        return;
      }
    }
    if (isLoadingEvents) return;

    const targetId = (focusedTarget.activityId || "").trim();
    const matchedViewing =
      viewings.find(
        (v) =>
          (targetId && (v.id === targetId || v.id === `view_${targetId}`)) ||
          (focusedTarget.date &&
            focusedTarget.hour &&
            v.date === focusedTarget.date &&
            v.hour === focusedTarget.hour)
      ) || null;

    if (matchedViewing) {
      setSelectedViewing(matchedViewing);
      setViewingDetailsReady(true);
      setIsViewingDetailsOpen(true);
      onConsumeFocusedTarget?.();
      return;
    }

    const matchedActivity =
      activities.find(
        (a) =>
          (targetId && (a.id === targetId || a.activityId === targetId)) ||
          (focusedTarget.date &&
            focusedTarget.hour &&
            a.date === focusedTarget.date &&
            a.hour === focusedTarget.hour)
      ) || null;

    if (matchedActivity) {
      const synthesized: Viewing = {
        id: matchedActivity.id || targetId,
        activityId: matchedActivity.activityId,
        propertyId: matchedActivity.propertyId || matchedActivity.propertyIds?.[0] || "",
        contactId: matchedActivity.clientId || matchedActivity.contacts?.[0]?.id || "",
        contactName: matchedActivity.clientName || matchedActivity.contacts?.[0]?.name || "Client",
        agentId: matchedActivity.staffId || matchedActivity.assignedUserId,
        agentName: matchedActivity.staffName,
        date: matchedActivity.date,
        hour: matchedActivity.hour,
        createdAt: matchedActivity.createdAt ?? null,
        updatedAt: matchedActivity.updatedAt ?? null,
      };
      setSelectedViewing(synthesized);
      setViewingDetailsReady(true);
      setIsViewingDetailsOpen(true);
    }
    onConsumeFocusedTarget?.();
  }, [focusedTarget, currentDate, isLoadingEvents, viewings, activities, onConsumeFocusedTarget]);

  // Navigation handlers
  const handlePrev = () => {
    if (viewMode === "month") {
      setCurrentDate((prev) => subMonths(prev, 1));
    } else if (viewMode === "week") {
      setCurrentDate((prev) => subWeeks(prev, 1));
    } else {
      setCurrentDate((prev) => subDays(prev, 1));
    }
  };

  const handleNext = () => {
    if (viewMode === "month") {
      setCurrentDate((prev) => addMonths(prev, 1));
    } else if (viewMode === "week") {
      setCurrentDate((prev) => addWeeks(prev, 1));
    } else {
      setCurrentDate((prev) => addDays(prev, 1));
    }
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Title for current view
  const currentPeriodLabel = useMemo(() => {
    if (viewMode === "month") {
      return format(currentDate, "MMMM yyyy", { locale: ro });
    }
    if (viewMode === "week") {
      const start = startOfWeek(currentDate, { weekStartsOn: 1 });
      const end = endOfWeek(currentDate, { weekStartsOn: 1 });
      if (isSameMonth(start, end)) {
        return `${format(start, "d")} – ${format(end, "d MMMM yyyy", { locale: ro })}`;
      }
      return `${format(start, "d MMM", { locale: ro })} – ${format(end, "d MMM yyyy", { locale: ro })}`;
    }
    return format(currentDate, "EEEE, d MMMM yyyy", { locale: ro });
  }, [viewMode, currentDate]);

  // Activity click handler
  const handleActivityClick = (viewing: Viewing, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedViewing(viewing);
    setViewingDetailsReady(true);
    setIsViewingDetailsOpen(true);
  };

  // O(1) lookup maps for leads and contacts to avoid repeated linear scans per calendar event
  const leadsByKey = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const lead of leads) {
      if (lead.id) map.set(lead.id, lead);
      if (lead.propertyId) map.set(lead.propertyId, lead);
    }
    return map;
  }, [leads]);

  const contactsByFullName = useMemo(() => {
    const map = new Map<string, Contact>();
    for (const contact of contacts) {
      const fullName = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
      if (fullName && !map.has(fullName)) {
        map.set(fullName, contact);
      }
    }
    return map;
  }, [contacts]);

  // O(1) lookup map from mirrored viewing id / activityId to full Activity metadata
  const activitiesByKey = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const act of activities) {
      if (act.id) {
        map.set(act.id, act);
        map.set(`view_${act.id}`, act);
      }
      if (act.activityId) {
        map.set(act.activityId, act);
      }
    }
    return map;
  }, [activities]);

  // Unified calendar entries: all viewings + any standalone activities not mirrored as viewings
  const allCalendarItems = useMemo<Viewing[]>(() => {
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

    return merged;
  }, [viewings, activities]);

  // Helper to resolve lead / property / contact / activity metadata in O(1)
  const getViewingMeta = (viewing: Viewing) => {
    const linkedActivity =
      (viewing.id ? activitiesByKey.get(viewing.id) : undefined) ||
      (viewing.id?.startsWith("view_") ? activitiesByKey.get(viewing.id.slice(5)) : undefined) ||
      (viewing.activityId ? activitiesByKey.get(viewing.activityId) : undefined);

    const effectivePropertyId = viewing.propertyId || linkedActivity?.propertyId || "";
    const lead = effectivePropertyId ? leadsByKey.get(effectivePropertyId) : undefined;
    const contactKey = (viewing.contactName || linkedActivity?.clientName || "").trim();
    const contact = contactKey ? contactsByFullName.get(contactKey) : undefined;
    const loc = lead?.extractedData?.crmData?.detaliiGenerale?.localizare;
    const address = loc ? `${loc.strada || ""} ${loc.numar || ""}`.trim() : lead?.zone || "";
    const propertyId = lead?.propertyId || effectivePropertyId;
    const activityType: ActivityType = linkedActivity?.type || "Vizionare";
    const activityStatus: ActivityStatus = linkedActivity?.status || "Programată";
    const clientPhone = linkedActivity?.clientPhone || contact?.phone || "";
    const staffName = (viewing.agentName || linkedActivity?.staffName || "").trim();
    const notes = linkedActivity?.notes || "";

    return {
      lead,
      contact,
      address,
      propertyId,
      activityType,
      activityStatus,
      clientPhone,
      staffName,
      notes,
    };
  };

  const hasCustomAgentSelection = Boolean(
    activeAgentKey && defaultAgentKey && activeAgentKey !== defaultAgentKey
  );
  const activeFilterCount = useMemo(
    () => countActiveCalendarFilters(filters) + (hasCustomAgentSelection ? 1 : 0),
    [filters, hasCustomAgentSelection]
  );
  const activeFilterTags = useMemo(() => {
    const baseTags = buildCalendarActiveFilterTags(filters);
    if (!hasCustomAgentSelection) return baseTags;
    const agentLabel =
      activeAgentKey === "all"
        ? "Toți agenții"
        : selectableAgents.find((a) => a.key === activeAgentKey)?.name || activeAgentKey;
    return [
      {
        id: "calendarAgent",
        label: `Agent: ${agentLabel}`,
        remove: (prev: CalendarFilters) => prev,
      },
      ...baseTags,
    ];
  }, [filters, hasCustomAgentSelection, activeAgentKey, selectableAgents]);

  const baseFilteredViewings = useMemo(() => {
    const q = normalizeRoText(filters.searchText);
    const clientNameQuery = normalizeRoText(filters.clientName);
    const clientPhoneDigits = filters.clientPhone.replace(/\D/g, "");
    const clientPhoneRaw = filters.clientPhone.trim().toLowerCase();
    const propertyQuery = normalizeRoText(filters.propertyId).replace(/^#/, "");
    const notesQuery = normalizeRoText(filters.notes);

    const selectedAgentRecord = selectableAgents.find((a) => a.key === activeAgentKey);
    const activeAgentNorm =
      activeAgentKey && activeAgentKey !== "all" ? normalizeRoText(activeAgentKey) : "";

    return allCalendarItems.filter((v) => {
      const meta = getViewingMeta(v);

      // Selected Agent scope (default: logged-in agent)
      if (activeAgentNorm) {
        const eventAgentNameNorm = normalizeRoText(meta.staffName);
        const eventAgentId = (v.agentId || "").trim();
        const matchesId = Boolean(
          selectedAgentRecord &&
            eventAgentId &&
            (eventAgentId === selectedAgentRecord.staffId || eventAgentId === selectedAgentRecord.userId)
        );
        const matchesName = Boolean(
          eventAgentNameNorm &&
            (eventAgentNameNorm === activeAgentNorm ||
              eventAgentNameNorm.includes(activeAgentNorm) ||
              activeAgentNorm.includes(eventAgentNameNorm))
        );
        if (!matchesId && !matchesName) return false;
      }

      // Free-text top search
      if (q) {
        const hay = normalizeRoText(
          [
            v.activityId,
            v.contactName,
            meta.staffName,
            meta.activityType,
            meta.clientPhone,
            meta.notes,
            v.hour,
            v.date,
            meta.address,
            meta.propertyId,
          ]
            .filter(Boolean)
            .join(" ")
        );
        if (!hay.includes(q)) return false;
      }

      // 1. Tip Activitate
      if (filters.types.length > 0) {
        const matchesType = filters.types.some((selectedType) => {
          if (selectedType === meta.activityType) return true;
          if (selectedType === "Semnare" && meta.activityType === "Semnare Contract") return true;
          return false;
        });
        if (!matchesType) return false;
      }

      // 2. Nume Client
      if (clientNameQuery) {
        if (!normalizeRoText(v.contactName || "").includes(clientNameQuery)) return false;
      }

      // 3. Telefon Client
      if (clientPhoneRaw) {
        const phoneDigits = meta.clientPhone.replace(/\D/g, "");
        const phoneLower = meta.clientPhone.toLowerCase();
        const matchesDigits = clientPhoneDigits.length > 0 && phoneDigits.includes(clientPhoneDigits);
        const matchesRaw = phoneLower.includes(clientPhoneRaw);
        if (!matchesDigits && !matchesRaw) return false;
      }

      // 4. ID Proprietate
      if (propertyQuery) {
        const propHay = normalizeRoText(
          `${meta.propertyId} ${v.propertyId || ""} ${meta.lead?.title || ""} ${meta.address}`
        );
        if (!propHay.includes(propertyQuery)) return false;
      }

      // Data (interval)
      if (filters.dateFrom && (v.date || "") < filters.dateFrom) return false;
      if (filters.dateTo && (v.date || "") > filters.dateTo) return false;

      // 7. Ora (interval)
      if (filters.hourFrom && (v.hour || "") < filters.hourFrom) return false;
      if (filters.hourTo && (v.hour || "") > filters.hourTo) return false;

      // 8. Observații / Detalii
      if (notesQuery) {
        if (!normalizeRoText(meta.notes).includes(notesQuery)) return false;
      }

      return true;
    });
  }, [allCalendarItems, filters, leadsByKey, contactsByFullName, activitiesByKey, activeAgentKey, selectableAgents]);

  const filteredViewings = useMemo(() => {
    return baseFilteredViewings.filter((v) => {
      const meta = getViewingMeta(v);
      if (filters.statuses.length > 0) {
        return filters.statuses.includes(meta.activityStatus);
      }
      return meta.activityStatus === activeStatusTab;
    });
  }, [baseFilteredViewings, filters.statuses, activeStatusTab, leadsByKey, contactsByFullName, activitiesByKey]);

  const statusTabs = useMemo(() => {
    const counts: Record<ActivityStatus, number> = {
      Programată: 0,
      Realizată: 0,
      Anulată: 0,
    };
    for (const v of baseFilteredViewings) {
      const status = getViewingMeta(v).activityStatus;
      if (status in counts) {
        counts[status] += 1;
      }
    }
    return [
      { id: "Programată" as ActivityStatus, label: "Programată", count: counts["Programată"] },
      { id: "Realizată" as ActivityStatus, label: "Realizată", count: counts["Realizată"] },
      { id: "Anulată" as ActivityStatus, label: "Anulată", count: counts["Anulată"] },
    ];
  }, [baseFilteredViewings, leadsByKey, contactsByFullName, activitiesByKey]);

  // Shared mobile (<768px) vertical day-row layout: Heading (left) -> Activities Box (middle) -> + Icon-only Button (right)
  const renderMobileDayRows = (rowDays: Date[]) => (
    <div className="min-[768px]:hidden flex-1 min-h-0 overflow-y-auto divide-y divide-gray-200 bg-white custom-scrollbar">
      {rowDays.map((day) => {
        const dayViewings = filteredViewings
          .filter((v) => {
            try {
              return isSameDay(parseISO(v.date), day);
            } catch {
              return false;
            }
          })
          .sort((a, b) => (a.hour || "").localeCompare(b.hour || ""));

        const isToday = isSameDay(day, new Date());

        return (
          <div
            key={day.toISOString()}
            className={`flex items-stretch gap-2.5 p-2.5 transition-colors ${
              isToday ? "bg-[#FDF9F3]" : "bg-white"
            }`}
          >
            {/* Leftmost: Day Heading */}
            <button
              type="button"
              onClick={() => {
                setCurrentDate(day);
                setViewMode("day");
              }}
              className={`w-13 shrink-0 flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border transition-colors cursor-pointer ${
                isToday
                  ? "bg-brand-gold/[0.12] border-brand-gold/40"
                  : "bg-gray-50/90 border-gray-200/80 hover:bg-gray-100"
              }`}
              title={`Deschide ziua ${format(day, "d MMMM yyyy", { locale: ro })}`}
            >
              <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 uppercase tracking-wider leading-none">
                {format(day, "EEE", { locale: ro })}
              </span>
              <span
                className={`text-[13px] sm:text-xs font-normal tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-md mt-1 ${
                  isToday ? "bg-brand-navy text-white shadow-xs" : "text-gray-900"
                }`}
              >
                {format(day, "d")}
              </span>
            </button>

            {/* Middle: Activities Box */}
            <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
              {dayViewings.length > 0 ? (
                dayViewings.map((viewing, idx) => {
                  const { address, propertyId, contact, activityType } = getViewingMeta(viewing);
                  return (
                    <div
                      key={viewing.id || idx}
                      onClick={() => handleActivityClick(viewing)}
                      className="p-2 rounded-lg bg-white border border-gray-200 hover:border-brand-navy/30 hover:shadow-xs transition-all cursor-pointer text-left group"
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-0.5">
                        <span className="text-[12px] sm:text-[10px] font-sans tabular-nums font-normal text-brand-gold flex items-center gap-1 shrink-0">
                          <Clock size={10} />
                          {viewing.hour}
                        </span>
                        <div className="flex items-center gap-1 min-w-0">
                          {viewing.activityId && (
                            <span className="inline-flex items-center gap-1 text-[11px] sm:text-[9px] font-sans tabular-nums font-normal px-1 rounded bg-brand-gold/10 text-brand-navy border border-brand-gold/25">
                              <CalendarIcon size={9} className="text-brand-gold shrink-0" />
                              <span>{viewing.activityId.replace(/^#+/, "")}</span>
                            </span>
                          )}
                          {propertyId && (
                            <span className="inline-flex items-center gap-1 text-[11px] sm:text-[9px] font-sans tabular-nums font-normal px-1 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15">
                              <Building2 size={9} className="text-gray-400 shrink-0" />
                              <span>{propertyId.replace(/^#+/, "")}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {entityNav.isAvailable && (contact || isMeaningfulPersonLabel(viewing.contactName)) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            entityNav.openContact({
                              contact,
                              id: viewing.contactId,
                              name: viewing.contactName,
                              phone: contact?.phone,
                              recordId: viewing.propertyId,
                              roleHint: "client",
                            });
                          }}
                          className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-900 hover:text-brand-navy hover:underline leading-tight truncate text-left cursor-pointer max-w-full block"
                          title={`Deschide detalii contact: ${viewing.contactName}`}
                        >
                          {viewing.contactName}
                        </button>
                      ) : (
                        <h4 className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-900 leading-tight group-hover:text-brand-navy truncate">
                          {viewing.contactName || "Activitate"}
                        </h4>
                      )}

                      {address && (
                        <p className="text-[12px] sm:text-[10px] font-normal text-gray-500 truncate mt-0.5">
                          {address}
                        </p>
                      )}

                      <div className="mt-1.5 pt-1.5 border-t border-gray-100 flex items-center justify-between text-[11px] sm:text-[9px] text-gray-400">
                        <span className="font-semibold text-gray-600">{activityType}</span>
                        {contact?.phone && (
                          <span className="text-emerald-700 font-sans">WhatsApp</span>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="min-h-[46px] px-2.5 py-2 rounded-lg border border-gray-100 bg-gray-50/60 flex items-center text-[13px] sm:text-[11px] text-gray-400">
                  Fără activități
                </div>
              )}
            </div>

            {/* Rightmost: + Add Icon-Only Button */}
            <div className="shrink-0 flex items-center">
              <button
                type="button"
                onClick={() => onAddActivityClick?.(format(day, "yyyy-MM-dd"))}
                className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md border border-dashed border-gray-300 bg-white hover:border-brand-gold hover:bg-brand-gold/10 text-gray-500 hover:text-brand-navy flex items-center justify-center transition-colors cursor-pointer"
                aria-label={`Adaugă activitate pe ${format(day, "d MMMM yyyy", { locale: ro })}`}
                title="Adaugă activitate"
              >
                <Plus size={15} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  // Render Month View
  const renderMonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const days = eachDayOfInterval({ start: startDate, end: endDate });
    const monthOnlyDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
    const rowCount = Math.max(1, Math.ceil(days.length / 7));

    const weekHeaders = ["Luni", "Marți", "Miercuri", "Joi", "Vineri", "Sâmbătă", "Duminică"];

    return (
      <div className="flex flex-col h-full min-h-0 bg-white overflow-hidden">
        {/* Mobile (<768px): All current month's days stacked top-to-bottom */}
        {renderMobileDayRows(monthOnlyDays)}

        {/* Desktop (>=768px): 7-column calendar grid */}
        <div className="hidden min-[768px]:flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Days of week header */}
          <div className="grid grid-cols-7 gap-px border-b border-gray-200 bg-gray-100 shrink-0">
            {weekHeaders.map((dayName, idx) => (
              <div
                key={idx}
                className="py-2.5 bg-gray-50/95 text-center text-[13px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider"
              >
                <span className="hidden sm:inline">{dayName}</span>
                <span className="sm:hidden">{dayName.slice(0, 2)}</span>
              </div>
            ))}
          </div>

          {/* Days grid - every row shares equal height of container */}
          <div
            className="flex-1 min-h-0 grid grid-cols-7 gap-px bg-gray-100 overflow-hidden"
            style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
          >
            {days.map((day) => {
              const dayViewings = filteredViewings
                .filter((v) => {
                  try {
                    return isSameDay(parseISO(v.date), day);
                  } catch {
                    return false;
                  }
                })
                .sort((a, b) => (a.hour || "").localeCompare(b.hour || ""));
              const isCurrentMonth = isSameMonth(day, monthStart);
              const isToday = isSameDay(day, new Date());

              return (
                <div
                  key={day.toISOString()}
                  onClick={() => {
                    setCurrentDate(day);
                    setViewMode("day");
                  }}
                  className={`h-full min-h-0 min-w-0 p-2 flex flex-col overflow-hidden transition-colors cursor-pointer group ${
                    isToday
                      ? "bg-[#FDF9F3] ring-1 ring-inset ring-brand-gold/40 hover:bg-[#FAF3E8]"
                      : !isCurrentMonth
                      ? "bg-gray-50/95 text-gray-300 hover:bg-gray-100/70"
                      : "bg-white hover:bg-gray-50/80"
                  }`}
                >
                  {/* Day Number Header */}
                  <div className="flex items-center justify-between mb-1 shrink-0">
                    <span
                      className={`text-[13px] sm:text-xs font-normal w-6 h-6 rounded-md flex items-center justify-center transition-all tabular-nums ${
                        isToday
                          ? "bg-brand-navy text-white shadow-xs"
                          : isCurrentMonth
                          ? "text-gray-900 group-hover:text-brand-navy"
                          : "text-gray-300"
                      }`}
                    >
                      {format(day, "d")}
                    </span>

                    {dayViewings.length > 0 && (
                      <span className="text-[12px] sm:text-[10px] font-sans tabular-nums font-normal px-1.5 py-0.5 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 leading-none">
                        {dayViewings.length}
                      </span>
                    )}
                  </div>

                  {/* Day Viewings List */}
                  <div className="flex-1 min-h-0 space-y-1 overflow-y-auto no-scrollbar">
                    {dayViewings.map((viewing, vIdx) => {
                      const { address, contact } = getViewingMeta(viewing);
                      return (
                        <div
                          key={viewing.id || vIdx}
                          onClick={(e) => handleActivityClick(viewing, e)}
                          className="px-1.5 py-1 rounded bg-gray-50 hover:bg-brand-navy/5 border border-gray-200 hover:border-brand-navy/30 text-left transition-colors cursor-pointer truncate"
                          title={`${viewing.hour} - ${viewing.contactName} ${address ? `(${address})` : ""}`}
                        >
                          <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] font-normal text-gray-800 leading-tight truncate">
                            <span className="text-brand-gold font-sans tabular-nums text-[12px] sm:text-[10px] shrink-0">
                              {viewing.hour}
                            </span>
                            {entityNav.isAvailable && (contact || isMeaningfulPersonLabel(viewing.contactName)) ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  entityNav.openContact({
                                    contact,
                                    id: viewing.contactId,
                                    name: viewing.contactName,
                                    phone: contact?.phone,
                                    recordId: viewing.propertyId,
                                    roleHint: "client",
                                  });
                                }}
                                className="truncate hover:text-brand-navy hover:underline cursor-pointer text-left"
                                title={`Deschide detalii contact: ${viewing.contactName}`}
                              >
                                {viewing.contactName}
                              </button>
                            ) : (
                              <span className="truncate">{viewing.contactName || "Activitate"}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // Render Week View
  const renderWeekView = () => {
    const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
    const weekDays = eachDayOfInterval({ start: weekStart, end: weekEnd });

    return (
      <div className="flex flex-col h-full min-h-0 bg-white overflow-hidden">
        {/* Mobile (<768px): Monday to Sunday stacked top-to-bottom */}
        {renderMobileDayRows(weekDays)}

        {/* Desktop (>=768px): 7-column week view */}
        <div className="hidden min-[768px]:flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Days Header */}
          <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50/80 shrink-0">
            {weekDays.map((day) => {
              const isToday = isSameDay(day, new Date());
              return (
                <div
                  key={day.toISOString()}
                  onClick={() => {
                    setCurrentDate(day);
                    setViewMode("day");
                  }}
                  className={`py-2.5 px-2 text-center border-r border-gray-100 last:border-r-0 cursor-pointer hover:bg-gray-100/70 transition-colors ${
                    isToday ? "bg-brand-gold/[0.08]" : ""
                  }`}
                >
                  <div className="text-[13px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                    {format(day, "EEE", { locale: ro })}
                  </div>
                  <div
                    className={`text-[13px] sm:text-xs font-normal tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-md mt-1 ${
                      isToday ? "bg-brand-navy text-white shadow-xs" : "text-gray-900"
                    }`}
                  >
                    {format(day, "d")}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Week Day Columns */}
          <div className="flex-1 grid grid-cols-7 divide-x divide-gray-100 overflow-y-auto custom-scrollbar">
            {weekDays.map((day) => {
              const dayViewings = filteredViewings
                .filter((v) => {
                  try {
                    return isSameDay(parseISO(v.date), day);
                  } catch {
                    return false;
                  }
                })
                .sort((a, b) => (a.hour || "").localeCompare(b.hour || ""));

              const isToday = isSameDay(day, new Date());

              return (
                <div
                  key={day.toISOString()}
                  className={`p-2.5 flex flex-col gap-2 min-h-full ${
                    isToday ? "bg-brand-gold/[0.02]" : "bg-white"
                  }`}
                >
                  {dayViewings.length > 0 ? (
                    <>
                      {dayViewings.map((viewing, idx) => {
                        const { address, propertyId, contact } = getViewingMeta(viewing);
                        return (
                          <div
                            key={viewing.id || idx}
                            onClick={() => handleActivityClick(viewing)}
                            className="p-2.5 rounded-lg bg-white border border-gray-200 hover:border-brand-navy/30 hover:shadow-xs transition-all cursor-pointer text-left group"
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="text-[12px] sm:text-[10px] font-sans tabular-nums font-normal text-brand-gold flex items-center gap-1">
                                <Clock size={10} />
                                {viewing.hour}
                              </span>
                              <div className="flex items-center gap-1">
                                {viewing.activityId && (
                                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-[9px] font-sans tabular-nums font-normal px-1 rounded bg-brand-gold/10 text-brand-navy border border-brand-gold/25">
                                    <CalendarIcon size={9} className="text-brand-gold shrink-0" />
                                    <span>{viewing.activityId.replace(/^#+/, "")}</span>
                                  </span>
                                )}
                                {propertyId && (
                                  <span className="inline-flex items-center gap-1 text-[11px] sm:text-[9px] font-sans tabular-nums font-normal px-1 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15">
                                    <Building2 size={9} className="text-gray-400 shrink-0" />
                                    <span>{propertyId.replace(/^#+/, "")}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {entityNav.isAvailable && (contact || isMeaningfulPersonLabel(viewing.contactName)) ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  entityNav.openContact({
                                    contact,
                                    id: viewing.contactId,
                                    name: viewing.contactName,
                                    phone: contact?.phone,
                                    recordId: viewing.propertyId,
                                    roleHint: "client",
                                  });
                                }}
                                className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-900 hover:text-brand-navy hover:underline leading-tight truncate text-left cursor-pointer max-w-full block"
                                title={`Deschide detalii contact: ${viewing.contactName}`}
                              >
                                {viewing.contactName}
                              </button>
                            ) : (
                              <h4 className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-900 leading-tight group-hover:text-brand-navy truncate">
                                {viewing.contactName}
                              </h4>
                            )}

                            {address && (
                              <p className="text-[12px] sm:text-[10px] font-normal text-gray-500 truncate mt-1">
                                {address}
                              </p>
                            )}

                            <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px] sm:text-[9px] text-gray-400">
                              <span className="font-semibold text-gray-600">{getViewingMeta(viewing).activityType}</span>
                              {contact?.phone && (
                                <span className="text-emerald-700 font-sans">WhatsApp</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => onAddActivityClick?.(format(day, "yyyy-MM-dd"))}
                        className="mt-1 py-1.5 px-2 rounded border border-dashed border-gray-200 hover:border-brand-gold hover:bg-brand-gold/5 text-[12px] sm:text-[10px] text-gray-400 hover:text-gray-700 font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus size={11} />
                        <span>Adaugă</span>
                      </button>
                    </>
                  ) : (
                    <div
                      onClick={() => onAddActivityClick?.(format(day, "yyyy-MM-dd"))}
                      className="flex-1 flex flex-col items-center justify-center p-3 rounded border border-dashed border-gray-200 hover:border-brand-gold hover:bg-brand-gold/5 transition-colors cursor-pointer text-center group"
                    >
                      <Plus size={14} className="text-gray-300 group-hover:text-brand-gold mb-1" />
                      <span className="text-[12px] sm:text-[10px] text-gray-400 group-hover:text-gray-700 font-semibold">
                        Adaugă
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // Render Day View (Full 24-hour half-hour slots)
  const renderDayView = () => {
    const hours: string[] = [];
    for (let h = 0; h <= 23; h++) {
      const hStr = h.toString().padStart(2, "0");
      hours.push(`${hStr}:00`);
      hours.push(`${hStr}:30`);
    }

    const timeToMinutes = (t?: string): number => {
      if (!t) return -1;
      const parts = t.trim().split(":");
      const h = parseInt(parts[0], 10);
      const m = parts[1] ? parseInt(parts[1], 10) : 0;
      if (isNaN(h)) return -1;
      return h * 60 + (isNaN(m) ? 0 : m);
    };

    const dayViewings = filteredViewings.filter((v) => {
      try {
        return isSameDay(parseISO(v.date), currentDate);
      } catch {
        return false;
      }
    });

    const isToday = isSameDay(currentDate, new Date());

    return (
      <div className="flex flex-col h-full bg-white overflow-hidden">
        {/* Day Header Banner */}
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-title text-[14px] sm:text-sm font-semibold text-gray-900 capitalize">
                {format(currentDate, "EEEE, d MMMM yyyy", { locale: ro })}
              </h3>
              {isToday && (
                <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-1 rounded-full bg-brand-navy text-white leading-none">
                  Azi
                </span>
              )}
            </div>
            <p className="text-[13px] sm:text-[11px] text-gray-500 font-normal mt-1">
              {dayViewings.length === 0
                ? "Nicio activitate programată pentru această zi"
                : `${dayViewings.length} ${
                    dayViewings.length === 1 ? "activitate programată" : "activități programate"
                  }`}
            </p>
          </div>
        </div>

        {/* Half-hourly Timeline (Full 24h) */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100 p-4 space-y-2 custom-scrollbar">
          {hours.map((hourSlot) => {
            const isFullHour = hourSlot.endsWith(":00");
            const isCurrentInterval = hourSlot === currentIntervalSlot;
            const slotStartMin = timeToMinutes(hourSlot);
            const slotEndMin = slotStartMin + 30;

            const matchedViewings = dayViewings.filter((v) => {
              const vMin = timeToMinutes(v.hour);
              if (vMin === -1) {
                return (v.hour || "").trim() === hourSlot;
              }
              return vMin >= slotStartMin && vMin < slotEndMin;
            });

            return (
              <div
                key={hourSlot}
                ref={isCurrentInterval ? currentIntervalSlotRef : undefined}
                className={`flex items-start gap-4 transition-colors ${
                  isCurrentInterval
                    ? "bg-gray-100/70 rounded-md px-2 py-1.5 -mx-2"
                    : isFullHour
                      ? "pt-2"
                      : "pt-1"
                }`}
              >
                {/* Time Label */}
                <div className="w-12 text-right shrink-0 pt-1 select-none">
                  <span
                    className={`font-sans tabular-nums text-[13px] sm:text-xs ${
                      isCurrentInterval
                        ? "font-semibold text-brand-navy"
                        : isFullHour
                          ? "font-semibold text-gray-800"
                          : "font-normal text-gray-400 text-[13px] sm:text-[11px]"
                    }`}
                  >
                    {hourSlot}
                  </span>
                </div>

                {/* Timeline Slot Content */}
                <div className="flex-1 min-w-0">
                  {matchedViewings.length > 0 ? (
                    <div className="space-y-2">
                      {matchedViewings.map((viewing, idx) => {
                        const { address, propertyId, contact } = getViewingMeta(viewing);
                        return (
                          <div
                            key={viewing.id || idx}
                            onClick={() => handleActivityClick(viewing)}
                            className="p-3 rounded-lg border border-gray-200 bg-white hover:border-brand-navy/30 hover:shadow-xs transition-all cursor-pointer group"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-gold/15 border border-brand-gold/30 text-brand-gold flex items-center justify-center shrink-0 mt-1">
                                  <Compass size={15} />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {entityNav.isAvailable && (contact || isMeaningfulPersonLabel(viewing.contactName)) ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          entityNav.openContact({
                                            contact,
                                            id: viewing.contactId,
                                            name: viewing.contactName,
                                            phone: contact?.phone,
                                            recordId: viewing.propertyId,
                                            roleHint: "client",
                                          });
                                        }}
                                        className="font-title text-[13px] sm:text-xs font-semibold text-gray-900 hover:text-brand-navy hover:underline truncate text-left cursor-pointer"
                                        title={`Deschide detalii contact: ${viewing.contactName}`}
                                      >
                                        {viewing.contactName}
                                      </button>
                                    ) : (
                                      <h4 className="font-title text-[13px] sm:text-xs font-semibold text-gray-900 group-hover:text-brand-navy truncate">
                                        {viewing.contactName}
                                      </h4>
                                    )}
                                    <span className="text-[12px] sm:text-[10px] font-sans tabular-nums px-2 py-1 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 font-normal leading-none">
                                      {viewing.hour}
                                    </span>
                                    {viewing.activityId && (
                                      <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-sans tabular-nums px-2 py-1 rounded bg-brand-gold/10 text-brand-navy border border-brand-gold/25 font-normal leading-none">
                                        <CalendarIcon size={10} className="text-brand-gold shrink-0" />
                                        <span>{viewing.activityId.replace(/^#+/, "")}</span>
                                      </span>
                                    )}
                                    {propertyId && (
                                      <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-sans tabular-nums px-2 py-1 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15 font-normal leading-none">
                                        <Building2 size={10} className="text-gray-400 shrink-0" />
                                        <span>{propertyId.replace(/^#+/, "")}</span>
                                      </span>
                                    )}
                                  </div>

                                  {address && (
                                    <p className="text-[13px] sm:text-[11px] text-gray-600 flex items-center gap-2 mt-1 font-normal truncate">
                                      <MapPin size={11} className="text-gray-400 shrink-0" />
                                      <span className="truncate">{address}</span>
                                    </p>
                                  )}

                                  {viewing.agentName && (
                                    <p className="text-[12px] sm:text-[10px] text-gray-400 mt-1">
                                      <span className="font-semibold">Agent:</span>{" "}
                                      {entityNav.isAvailable && isMeaningfulPersonLabel(viewing.agentName) ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            entityNav.openStaff({
                                              id: viewing.agentId,
                                              name: viewing.agentName,
                                              recordId: viewing.propertyId,
                                            });
                                          }}
                                          className="text-gray-700 hover:text-brand-navy hover:underline font-normal cursor-pointer"
                                          title={`Deschide detalii agent: ${viewing.agentName}`}
                                        >
                                          {viewing.agentName}
                                        </button>
                                      ) : (
                                        <span className="text-gray-700 font-normal">{viewing.agentName}</span>
                                      )}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {contact?.phone && (
                                <a
                                  href={`https://wa.me/${contact.phone.replace(/[^0-9]/g, "")}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="h-[40px] sm:h-7 px-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[13px] sm:text-[11px] font-semibold flex items-center gap-2 transition-colors shrink-0"
                                  title="Trimite mesaj WhatsApp"
                                >
                                  <MessageSquare size={12} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      onClick={() => onAddActivityClick?.(format(currentDate, "yyyy-MM-dd"), hourSlot)}
                      className={`h-[40px] sm:h-7 px-3 rounded-md border border-dashed flex items-center text-[13px] sm:text-xs font-normal cursor-pointer transition-colors group ${
                        isCurrentInterval
                          ? "border-gray-300 bg-gray-100/70 text-brand-navy"
                          : "border-gray-200 hover:border-brand-navy/30 hover:bg-gray-50 text-gray-400 hover:text-gray-700"
                      }`}
                    >
                      <span
                        className={`${
                          isCurrentInterval ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        } transition-opacity flex items-center gap-2 text-[13px] sm:text-[11px]`}
                      >
                        <Plus size={11} className="text-brand-gold" />
                        Programează activitate la {hourSlot}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      {/* Top Header / Action Bar (matching Cereri / Proprietati / Contacte / Personal) */}
      <MolPageHeaderBar
        icon={<CalendarIcon size={16} className="text-brand-gold shrink-0" />}
        title="Calendar"
        totalCount={filteredViewings.length}
        rightSlot={
          <div className="flex items-center gap-2.5">
            <AtmPrimaryActionButton
              label="Adaugă Activitate"
              onClick={() => onAddActivityClick?.(format(currentDate, "yyyy-MM-dd"))}
            />
          </div>
        }
      />

      {/* Sub-header Filter Tabs & Date Navigation */}
      <MolPageSubmenuBar surface="transparent">
        {/* Left: Activity status tabs */}
        <MolSubmenuTabs<ActivityStatus>
          tabs={statusTabs}
          activeId={activeStatusTab}
          onSelect={(nextStatus) => {
            setActiveStatusTab(nextStatus);
            if (filters.statuses.length > 0) {
              setFilters((prev) => ({ ...prev, statuses: [] }));
            }
          }}
          className="flex items-center gap-2 shrink-0"
          mobileDropdown
          mobileAriaLabel="Filtrează activitățile după status"
        />

        {/* Center/Right: Active Filter Tags + Period Navigation + Main Filter Button (rightmost) */}
        <div className="flex items-center justify-end gap-2 flex-1 min-w-0">
          <ActiveFilterTagsBar
            tags={activeFilterTags}
            onRemoveTag={(tag) => {
              if (tag.id === "calendarAgent") {
                setSelectedAgentKey("");
                return;
              }
              setFilters((prev) => tag.remove(prev));
            }}
            onOpenDrawer={() => setIsFilterOpen(true)}
          />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToday}
              className="h-[32px] sm:h-7 px-3 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-semibold transition-colors cursor-pointer"
            >
              Azi
            </button>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-md">
              <button
                type="button"
                onClick={handlePrev}
                className="h-5 w-6 flex items-center justify-center rounded text-gray-600 hover:bg-white hover:text-brand-navy transition-colors cursor-pointer"
                title="Perioada precedentă"
              >
                <ChevronLeft size={14} />
              </button>

              <span className="text-[13px] sm:text-[11px] font-semibold text-brand-navy px-2 min-w-[140px] text-center capitalize select-none">
                {currentPeriodLabel}
              </span>

              <button
                type="button"
                onClick={handleNext}
                className="h-5 w-6 flex items-center justify-center rounded text-gray-600 hover:bg-white hover:text-brand-navy transition-colors cursor-pointer"
                title="Perioada următoare"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <MolFilterTriggerButton
              size="sm"
              isOpen={isFilterOpen}
              activeCount={activeFilterCount}
              title="Filtrare activități"
              onClick={() => setIsFilterOpen((prev) => !prev)}
            />

            <AtmCalendarViewModeSelect value={viewMode} onChange={setViewMode} size="sm" />
          </div>
        </div>
      </MolPageSubmenuBar>

      {/* Calendar Filter Drawer */}
      <CalendarFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        onReset={() => {
          setFilters({ ...DEFAULT_CALENDAR_FILTERS });
          setSelectedAgentKey("");
        }}
        agents={selectableAgents}
        selectedAgentKey={activeAgentKey}
        defaultAgentKey={defaultAgentKey}
        onAgentChange={setSelectedAgentKey}
        isLoadingAgents={isLoadingEvents}
      />

      {/* Main Calendar Canvas */}
      <div className="flex-1 overflow-hidden p-3 min-[768px]:p-6 min-h-0 flex flex-col">
        <div className="flex-1 bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden flex flex-col min-h-0">
          {viewMode === "month" && renderMonthView()}
          {viewMode === "week" && renderWeekView()}
          {viewMode === "day" && renderDayView()}
        </div>
      </div>

      {/* Activity / Viewing Details Modal (lazy-loaded on first open) */}
      {viewingDetailsReady && (
        <Suspense fallback={null}>
          <ViewingDetailsModal
            isOpen={isViewingDetailsOpen}
            onClose={() => setIsViewingDetailsOpen(false)}
            viewing={selectedViewing}
          />
        </Suspense>
      )}
    </div>
  );
};
