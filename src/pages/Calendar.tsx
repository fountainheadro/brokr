import React, { useState, useEffect, useMemo } from "react";
import { Header } from "../components/Header";
import { Sidebar } from "../components/Sidebar";
import { viewingsService, Viewing } from "../services/viewingsService";
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  eachDayOfInterval,
  parseISO
} from "date-fns";
import { ro } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Clock, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { useNavigate } from "react-router-dom";
import { ViewingDetailsModal } from "../components/ViewingDetailsModal";
import { NotificationsModal } from "../components/NotificationsModal";
import { CalendarAgentDropdown } from "../components/CalendarAgentDropdown";
import { notificationsService, Notification as CrmNotification } from "../services/notificationsService";
import { staffService, StaffMember } from "../services/staffService";
import { auth } from "../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { resolveSyncedCurrentUserProfile } from "../utils/userProfileSync";
import { normalizeRoText } from "../utils/olxFilterUtils";

export const Calendar: React.FC = () => {
  const { tenant, membership, tenantContext } = useTenantContext();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [viewings, setViewings] = useState<Viewing[]>([]);
  const [personal, setPersonal] = useState<StaffMember[]>([]);
  const [selectedAgentKey, setSelectedAgentKey] = useState<string>("");
  const [selectedViewing, setSelectedViewing] = useState<Viewing | null>(null);
  const [isViewingDetailsOpen, setIsViewingDetailsOpen] = useState(false);
  const [notifications, setNotifications] = useState<CrmNotification[]>([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const navigate = useNavigate();
  const todayRef = React.useRef<HTMLDivElement>(null);
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      if (!u) {
        navigate("/");
      }
    });
    return () => unsubAuth();
  }, [navigate]);

  const currentUserProfile = useMemo(
    () =>
      resolveSyncedCurrentUserProfile({
        user,
        tenantContext,
        membership,
        tenant,
      }),
    [user, tenantContext, membership, tenant]
  );

  const selectableAgents = useMemo(() => {
    const byNorm = new Map<string, { key: string; name: string; staffId?: string; userId?: string }>();
    for (const member of personal) {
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
        userId: currentUserProfile.uid || user?.uid,
      });
    }
    return Array.from(byNorm.values()).sort((a, b) => a.name.localeCompare(b.name, "ro"));
  }, [personal, currentUserProfile.fullName, currentUserProfile.uid, user?.uid]);

  const defaultAgentKey = useMemo(() => {
    const uid = currentUserProfile.uid || user?.uid || "";
    const email = (currentUserProfile.email || user?.email || "").trim().toLowerCase();
    const selfNameNorm = normalizeRoText(currentUserProfile.fullName || "");
    const matched = personal.find(
      (m) =>
        (uid && m.userId && m.userId === uid) ||
        (email && m.email && m.email.trim().toLowerCase() === email) ||
        (selfNameNorm && normalizeRoText(m.name || "") === selfNameNorm)
    );
    if (matched?.name?.trim()) return matched.name.trim();
    if (currentUserProfile.fullName?.trim()) return currentUserProfile.fullName.trim();
    return selectableAgents[0]?.key || "all";
  }, [currentUserProfile, user, personal, selectableAgents]);

  const activeAgentKey = selectedAgentKey || defaultAgentKey;

  const visibleMonthRange = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    return {
      start: format(startOfWeek(monthStart, { weekStartsOn: 1 }), "yyyy-MM-dd"),
      end: format(endOfWeek(monthEnd, { weekStartsOn: 1 }), "yyyy-MM-dd"),
    };
  }, [currentMonth]);

  // Bounded lightweight subscriptions (staff + recent notifications only; zero leads/contacts scans)
  useEffect(() => {
    if (!user) {
      setPersonal([]);
      setNotifications([]);
      return;
    }

    const unsubPersonal = staffService.subscribeToStaff(
      (p) => setPersonal(p),
      { limit: 50 }
    );
    const unsubNotifications = notificationsService.getNotifications((n) => {
      setNotifications(n);
    });
    return () => {
      unsubPersonal();
      unsubNotifications();
    };
  }, [user, tenant?.id]);

  // Fetch ONLY viewings inside the visible month range
  useEffect(() => {
    if (!user) {
      setViewings([]);
      return;
    }
    let active = true;
    const loadMonthViewings = async () => {
      const items = await viewingsService.fetchViewingsInDateRange(
        visibleMonthRange.start,
        visibleMonthRange.end,
        { limit: 120 }
      );
      if (active) setViewings(items);
    };
    void loadMonthViewings();
    return () => {
      active = false;
    };
  }, [user, tenant?.id, visibleMonthRange.start, visibleMonthRange.end]);

  const scopedViewings = useMemo(() => {
    if (!activeAgentKey || activeAgentKey === "all") return viewings;
    const agentRecord = selectableAgents.find((a) => a.key === activeAgentKey);
    const activeNorm = normalizeRoText(activeAgentKey);
    return viewings.filter((v) => {
      const eventAgentNameNorm = normalizeRoText(v.agentName || "");
      const eventAgentId = (v.agentId || "").trim();
      const matchesId = Boolean(
        agentRecord &&
          eventAgentId &&
          (eventAgentId === agentRecord.staffId || eventAgentId === agentRecord.userId)
      );
      const matchesName = Boolean(
        eventAgentNameNorm &&
          (eventAgentNameNorm === activeNorm ||
            eventAgentNameNorm.includes(activeNorm) ||
            activeNorm.includes(eventAgentNameNorm))
      );
      return matchesId || matchesName;
    });
  }, [viewings, activeAgentKey, selectableAgents]);

  useEffect(() => {
    if (todayRef.current) {
      todayRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [scopedViewings, currentMonth]);

  const renderHeader = () => {
    return (
      <div className="flex flex-col md:flex-row items-center justify-between px-4 md:px-8 py-6 bg-white border-b border-gray-50 gap-4">
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <h1 className="font-title text-[24px] sm:text-[20px] md:text-[28px] font-semibold text-gray-900 tracking-tight leading-none mb-1">Calendar Activități</h1>
          <p className="text-[14px] sm:text-[12px] md:text-[13px] text-gray-400 font-normal italic">Gestionează vizionările și activitățile tale cu clienții</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-center">
          <CalendarAgentDropdown
            agents={selectableAgents}
            value={activeAgentKey}
            onChange={setSelectedAgentKey}
            size="md"
          />
          <div className="flex items-center gap-2 md:gap-4 bg-gray-50 p-1 md:p-2 rounded-[16px] border border-gray-100">
            <button 
              onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white text-gray-600 hover:bg-gray-100 transition-colors shadow-sm"
            >
              <ChevronLeft size={20} className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <span className="text-[15px] sm:text-[13px] md:text-[15px] font-semibold text-gray-900 px-2 md:px-4 min-w-[120px] md:min-w-[150px] text-center capitalize">
              {format(currentMonth, "MMMM yyyy", { locale: ro })}
            </span>
            <button 
              onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 md:w-10 md:h-10 flex items-center justify-center rounded-xl bg-white text-gray-600 hover:bg-gray-100 transition-colors shadow-sm"
            >
              <ChevronRight size={20} className="w-4 h-4 md:w-5 md:h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderDaysHeader = () => {
    const days = ["L", "M", "Mi", "J", "V", "S", "D"];
    return (
      <div className="hidden md:grid grid-cols-7 bg-gray-50/50 border-b border-gray-100">
        {days.map((day, i) => (
          <div key={i} className="py-4 text-center text-[13px] sm:text-[11px] font-semibold text-gray-400 uppercase tracking-[0.2em]">
            {day}
          </div>
        ))}
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const calendarDays = eachDayOfInterval({
      start: startDate,
      end: endDate,
    });

    return (
      <div className="flex flex-col md:grid md:grid-cols-7 border-l md:border-t border-gray-100">
        {calendarDays.map((day) => {
          const dayViewings = scopedViewings.filter((v) => {
            try {
              return isSameDay(parseISO(v.date), day);
            } catch {
              return false;
            }
          });
          const isCurrentMonth = isSameMonth(day, monthStart);
          const isToday = isSameDay(day, new Date());

          return (
            <div 
              key={day.toISOString()} 
              ref={isToday ? todayRef : null}
              className={`min-h-[100px] md:min-h-[160px] p-2 md:p-1 border-r border-b border-gray-100 transition-colors ${
                !isCurrentMonth ? 'bg-gray-50/30' : 'bg-white'
              } ${isToday ? 'ring-1 ring-inset ring-[--color-accent]/30 bg-[--color-accent]/[0.02]' : ''}`}
            >
              <div className="flex justify-between items-center mb-1 px-1">
                <span className={`text-[14px] sm:text-[12px] font-normal tabular-nums w-[40px] sm:w-7 h-[40px] sm:h-7 flex items-center justify-center rounded-full ${
                  isToday 
                    ? 'bg-[--color-accent] text-white shadow-lg shadow-[--color-accent]/20' 
                    : isCurrentMonth ? 'text-gray-900' : 'text-gray-300'
                }`}>
                  {format(day, "d")}
                </span>
                <span className="md:hidden text-[12px] sm:text-[10px] font-semibold text-gray-300 uppercase tracking-widest">
                  {format(day, "EEEE", { locale: ro })}
                </span>
              </div>
              <div className="space-y-1 overflow-y-auto max-h-[120px] no-scrollbar">
                {dayViewings.map((viewing, idx) => {
                  const address = viewing.propertyId ? `#${viewing.propertyId}` : viewing.contactName;

                  return (
                    <motion.div
                      key={viewing.id || `${viewing.date}-${viewing.hour}-${viewing.contactName}-${idx}`}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      onClick={() => {
                        setSelectedViewing(viewing);
                        setIsViewingDetailsOpen(true);
                      }}
                      className="p-2 rounded-[8px] bg-white border border-gray-100 shadow-sm cursor-pointer hover:border-[--color-accent] hover:shadow-md transition-all overflow-hidden group"
                    >
                      <div className="flex items-center gap-2 text-[11px] sm:text-[9px] font-normal tabular-nums text-[--color-accent] mb-1">
                        <Clock size={10} strokeWidth={3} />
                        {viewing.hour}
                      </div>
                      <div className="text-[13px] sm:text-[11px] font-normal text-gray-900 truncate leading-tight group-hover:text-[--color-accent] transition-colors">
                        {address || viewing.contactName}
                      </div>
                      <div className="text-[11px] sm:text-[9px] font-normal text-gray-400 truncate">
                        {viewing.contactName}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  if (authLoading) {
    return (
      <div className="h-screen bg-white flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-[#f44336]" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="h-full w-full flex flex-row overflow-hidden bg-[#fbfbfb]">
      <Sidebar 
        leads={[]}
        contacts={[]}
        personal={personal}
        onSelectSection={(transactionSection, subItem) => {
          navigate('/', { state: { sidebarNav: { transactionSection, subItem } } });
        }}
        onSelectMatching={(matchingSection) => {
          navigate('/', { state: { sidebarNav: { matchingSection } } });
        }}
        onSelectMarketRadar={(marketRadarSection) => {
          navigate('/', { state: { sidebarNav: { marketRadarSection } } });
        }}
        onSelectCalendarView={(calendarViewMode) => {
          navigate('/', { state: { sidebarNav: { calendarViewMode } } });
        }}
        onSelectItem={(subItem) => {
          navigate('/', { state: { sidebarNav: { subItem } } });
        }}
        onSelectContractSubTab={(contractSubTab) => {
          navigate('/', { state: { sidebarNav: { contractSubTab } } });
        }}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Header 
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onAddClick={() => navigate('/')} 
          onAddLeadClick={() => navigate('/')}
          onAddContactClick={() => navigate('/')}
          onAddClientClick={() => navigate('/')}
          onAddPersonalClick={() => navigate('/')}
          onAddStaffClick={() => navigate('/')}
          onAddDocumentClick={() => navigate('/')}
          onAddActivityClick={() => navigate('/')}
          onAddTourClick={() => navigate('/')}
          onNotificationsClick={() => setIsNotificationsOpen(true)} 
        />
        <main className="flex-1 overflow-hidden flex flex-col p-4">
          <div className="flex-1 bg-white rounded-[16px] shadow-sm border border-gray-100 overflow-hidden flex flex-col">
            {renderHeader()}
            <div className="flex-1 overflow-y-auto custom-scrollbar no-scrollbar-mobile">
              {renderDaysHeader()}
              {renderCells()}
            </div>
          </div>
        </main>
      </div>

      <NotificationsModal 
        isOpen={isNotificationsOpen} 
        onClose={() => setIsNotificationsOpen(false)} 
        notifications={notifications}
        onSelectNotification={(notif) => {
          if (notif.type === "calendar") {
            const matched = viewings.find(
              (v) =>
                (notif.activityId && (v.id === notif.activityId || v.id === `view_${notif.activityId}`)) ||
                (notif.entityId && v.id === notif.entityId)
            );
            if (matched) {
              setSelectedViewing(matched);
              setIsViewingDetailsOpen(true);
            }
            return;
          }
          if (notif.type === "matching" && (notif.cerereId || notif.entityId)) {
            const scope = notif.matchingScope === "sale" || notif.subtype === "matching_vanzari" ? "sale" : "rent";
            navigate(`/matching/${scope}/${encodeURIComponent(notif.cerereId || notif.entityId || "")}`);
            return;
          }
          if ((notif.type === "inchirieri" || notif.type === "vanzari") && notif.entityId) {
            const prefix =
              notif.targetType === "cerere"
                ? "/cereri"
                : notif.targetType === "proprietate"
                  ? "/proprietati"
                  : "/leads";
            navigate(`${prefix}/${encodeURIComponent(notif.entityId)}`);
            return;
          }
          navigate("/");
        }}
      />

      <ViewingDetailsModal 
        isOpen={isViewingDetailsOpen}
        onClose={() => setIsViewingDetailsOpen(false)}
        viewing={selectedViewing}
      />
    </div>
  );
};
