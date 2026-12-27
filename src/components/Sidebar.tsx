import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Building2,
  Calendar,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Columns3,
  FileSignature,
  GitCompareArrows,
  GraduationCap,
  Inbox,
  KeyRound,
  LayoutDashboard,
  MessageSquare,
  MessagesSquare,
  NotepadTextDashed,
  PanelLeftClose,
  Radar,
  Rows4,
  Signature,
  Tag,
  Users,
  X,
} from "lucide-react";
import {
  Lead,
  TransactionSection,
  isClientLeadRecord,
  isCerereRecord,
  isPropertyRecord,
  getRecordTransactionSection,
} from "../services/leadsService";
import { Contact } from "../services/contactsService";
import { StaffMember } from "../services/staffService";
import { VersionFooterBadge } from "./VersionFooterBadge";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { canAccessCrmSection } from "../core/tenancy/svc_rbac";
import type { WorkspaceCounts } from "../utils/homeWorkspaceUtils";
import type { SidebarUnseenIndicators } from "../hooks/useSidebarUnseenIndicators";
import { MolWorkspaceAreaSwitcher } from "../ui/molecules/common/mol_workspace-area-switcher";

export type NavSubItem =
  | "Dashboard"
  | "Lead-uri"
  | "Cereri"
  | "Proprietati"
  | "Imobile"
  | "Proprietăți"
  | "Matching"
  | "Radar piata"
  | "Calendar"
  | "Contacte"
  | "Clienți"
  | "Personal"
  | "Contracte"
  | "Chat"
  | "Academie";
export type NavTransactionType = "Închiriere" | "Vânzare";
export type CrmEntityNavItem = "Lead-uri" | "Cereri" | "Proprietati";
export type ContractSubTab = "Toate" | "Modele" | "Documente generate";
export type MatchingStatusTab = "Noi" | "Propuse" | "Vizionare" | "Respinse";
export type CalendarNavViewMode = "day" | "week" | "month";

interface SidebarProps {
  activeType?: NavTransactionType | "Toate";
  activeTransactionSection?: TransactionSection;
  activeMatchingSection?: TransactionSection;
  activeMarketRadarSection?: TransactionSection;
  activeCalendarViewMode?: CalendarNavViewMode;
  activeSubItem?: NavSubItem;
  activeContractSubTab?: ContractSubTab;
  onSelectSection?: (tx: TransactionSection, subItem: CrmEntityNavItem) => void;
  onSelectMatching?: (tx: TransactionSection) => void;
  onSelectMarketRadar?: (tx: TransactionSection) => void;
  onSelectCalendarView?: (mode: CalendarNavViewMode) => void;
  onSelectItem?: (subItem: NavSubItem) => void;
  onSelectContractSubTab?: (subTab: ContractSubTab) => void;
  onSelectNav?: (type: any, subItem: NavSubItem) => void;
  leads?: Lead[];
  contacts?: Contact[];
  personal?: StaffMember[];
  workspaceCounts?: WorkspaceCounts;
  matchingRentCount?: number;
  matchingSaleCount?: number;
  calendarCounts?: { day: number; week: number; month: number };
  contractTemplatesCount?: number;
  generatedContractsCount?: number;
  academyCount?: number;
  chatUnreadCount?: number;
  unseenIndicators?: SidebarUnseenIndicators;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTransactionSection = "Inchiriere",
  activeMatchingSection = "Inchiriere",
  activeMarketRadarSection = "Inchiriere",
  activeCalendarViewMode = "month",
  activeSubItem,
  activeContractSubTab = "Toate",
  onSelectSection,
  onSelectMatching,
  onSelectMarketRadar,
  onSelectCalendarView,
  onSelectItem,
  onSelectContractSubTab,
  onSelectNav,
  leads = [],
  contacts = [],
  workspaceCounts,
  matchingRentCount = 0,
  matchingSaleCount = 0,
  calendarCounts = { day: 0, week: 0, month: 0 },
  contractTemplatesCount = 0,
  generatedContractsCount = 0,
  academyCount = 0,
  chatUnreadCount = 0,
  unseenIndicators,
  isCollapsed: controlledCollapsed,
  onToggleCollapse: controlledToggle,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenantContext, hasModule } = useTenantContext();
  const currentRole = tenantContext?.role;
  const canSeeLeads = canAccessCrmSection(currentRole, "Lead-uri");
  const canSeeCereri = canAccessCrmSection(currentRole, "Cereri");
  const canSeeProprietati = canAccessCrmSection(currentRole, "Proprietati");
  const canSeeAnyTransactionGroup = canSeeLeads || canSeeCereri || canSeeProprietati;
  const canSeeInchirieri = canSeeAnyTransactionGroup && hasModule("mod_rentals");
  const canSeeVanzari = canSeeAnyTransactionGroup && hasModule("mod_sales");
  const canSeeMatchingRentals = hasModule("mod_rentals");
  const canSeeMatchingSales = hasModule("mod_sales");
  const canSeeMatching =
    canAccessCrmSection(currentRole, "Matching") &&
    hasModule("mod_matching") &&
    (canSeeMatchingRentals || canSeeMatchingSales);
  const canSeeRadarPiata =
    canAccessCrmSection(currentRole, "Radar piata") &&
    (canSeeMatchingRentals || canSeeMatchingSales);
  const canSeeCalendar = canAccessCrmSection(currentRole, "Calendar") && hasModule("mod_calendar");
  const canSeeContracte = canAccessCrmSection(currentRole, "Contracte") && hasModule("mod_documents");
  const canSeeContacte = canAccessCrmSection(currentRole, "Contacte") && hasModule("mod_contacts");
  const canSeeChat = canAccessCrmSection(currentRole, "Chat");
  const canSeeAcademie = canAccessCrmSection(currentRole, "Academie") && hasModule("mod_knowledge_base");
  const canSeeComunicare = canSeeChat || canSeeAcademie;

  const defaultEntitySubItem: CrmEntityNavItem = canSeeLeads
    ? "Lead-uri"
    : canSeeCereri
      ? "Cereri"
      : "Proprietati";

  const defaultMatchingTx: TransactionSection = canSeeMatchingRentals ? "Inchiriere" : "Vanzare";

  const collapsedGroupsStorageKey = tenantContext?.userId
    ? `brokr_sidebar_collapsed_groups::${tenantContext.userId}`
    : "brokr_sidebar_collapsed_groups";

  const [internalCollapsed, setInternalCollapsed] = useState(() => {
    try {
      return localStorage.getItem("brokr_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  type SidebarCollapsedGroups = {
    inchirieri: boolean;
    vanzari: boolean;
    matching: boolean;
    radarPiata: boolean;
    calendar: boolean;
    contracte: boolean;
    comunicare: boolean;
  };

  const readSavedCollapsedGroups = (storageKey: string): SidebarCollapsedGroups => {
    const defaults: SidebarCollapsedGroups = {
      inchirieri: false,
      vanzari: false,
      matching: false,
      radarPiata: false,
      calendar: false,
      contracte: false,
      comunicare: false,
    };
    try {
      const raw =
        localStorage.getItem(storageKey) ||
        localStorage.getItem("brokr_sidebar_collapsed_groups");
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<SidebarCollapsedGroups>;
      return {
        inchirieri: Boolean(parsed.inchirieri),
        vanzari: Boolean(parsed.vanzari),
        matching: Boolean(parsed.matching),
        radarPiata: Boolean(parsed.radarPiata),
        calendar: Boolean(parsed.calendar),
        contracte: Boolean(parsed.contracte),
        comunicare: Boolean(parsed.comunicare),
      };
    } catch {
      return defaults;
    }
  };

  const [collapsedGroups, setCollapsedGroups] = useState<SidebarCollapsedGroups>(() =>
    readSavedCollapsedGroups(collapsedGroupsStorageKey)
  );

  useEffect(() => {
    setCollapsedGroups(readSavedCollapsedGroups(collapsedGroupsStorageKey));
  }, [collapsedGroupsStorageKey]);

  const updateCollapsedGroups = (
    updater: (prev: SidebarCollapsedGroups) => SidebarCollapsedGroups
  ) => {
    setCollapsedGroups((prev) => {
      const next = updater(prev);
      try {
        const serialized = JSON.stringify(next);
        localStorage.setItem(collapsedGroupsStorageKey, serialized);
        localStorage.setItem("brokr_sidebar_collapsed_groups", serialized);
      } catch {
        // Ignore storage quota / private mode restrictions
      }
      return next;
    });
  };

  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const handleToggleCollapse = () => {
    if (controlledToggle) {
      controlledToggle();
    } else {
      const next = !internalCollapsed;
      setInternalCollapsed(next);
      localStorage.setItem("brokr_sidebar_collapsed", String(next));
    }
  };

  useEffect(() => {
    if (!isMobileOpen || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseMobile();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const closeMobileIfOpen = () => {
    if (isMobileOpen && onCloseMobile) {
      onCloseMobile();
    }
  };

  const handleItemClick = (subItem: NavSubItem) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    const normalizedItem =
      subItem === "Imobile" || subItem === "Proprietăți"
        ? "Proprietati"
        : subItem === "Clienți"
          ? "Contacte"
          : subItem;
    if (onSelectItem) {
      onSelectItem(normalizedItem);
    } else if (onSelectNav) {
      onSelectNav(undefined, normalizedItem);
    }
  };

  const handleSectionClick = (tx: TransactionSection, subItem: CrmEntityNavItem) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    if (onSelectSection) {
      onSelectSection(tx, subItem);
    } else {
      handleItemClick(subItem);
    }
  };

  const handleContractSubTabClick = (subTab: ContractSubTab) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    if (onSelectContractSubTab) {
      onSelectContractSubTab(subTab);
    } else {
      handleItemClick("Contracte");
    }
  };

  const handleMatchingClick = (tx: TransactionSection) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    if (onSelectMatching) {
      onSelectMatching(tx);
    } else {
      handleItemClick("Matching");
    }
  };

  const handleMarketRadarClick = (tx: TransactionSection) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    if (onSelectMarketRadar) {
      onSelectMarketRadar(tx);
    } else {
      handleItemClick("Radar piata");
    }
  };

  const handleCalendarViewClick = (mode: CalendarNavViewMode) => {
    closeMobileIfOpen();
    if (location.pathname !== "/") {
      navigate("/");
    }
    if (onSelectCalendarView) {
      onSelectCalendarView(mode);
    } else {
      handleItemClick("Calendar");
    }
  };

  const counts = React.useMemo(() => {
    let inchirieriLeads = 0;
    let inchirieriCereri = 0;
    let inchirieriProprietati = 0;
    let vanzariLeads = 0;
    let vanzariCereri = 0;
    let vanzariProprietati = 0;

    if (workspaceCounts) {
      inchirieriLeads = workspaceCounts.inchirieriLeads;
      inchirieriCereri = workspaceCounts.inchirieriCereri;
      inchirieriProprietati = workspaceCounts.inchirieriProprietati;
      vanzariLeads = workspaceCounts.vanzariLeads;
      vanzariCereri = workspaceCounts.vanzariCereri;
      vanzariProprietati = workspaceCounts.vanzariProprietati;
    } else {
      for (const record of leads) {
        const tx = getRecordTransactionSection(record);
        if (isClientLeadRecord(record)) {
          if (tx === "Inchiriere") inchirieriLeads++;
          else vanzariLeads++;
        } else if (isCerereRecord(record)) {
          if (tx === "Inchiriere") inchirieriCereri++;
          else vanzariCereri++;
        } else if (isPropertyRecord(record)) {
          if (tx === "Inchiriere") inchirieriProprietati++;
          else vanzariProprietati++;
        }
      }
    }

    const inchirieriTotal =
      (canSeeLeads ? inchirieriLeads : 0) +
      (canSeeCereri ? inchirieriCereri : 0) +
      (canSeeProprietati ? inchirieriProprietati : 0);
    const vanzariTotal =
      (canSeeLeads ? vanzariLeads : 0) +
      (canSeeCereri ? vanzariCereri : 0) +
      (canSeeProprietati ? vanzariProprietati : 0);

    return {
      inchirieriTotal,
      inchirieriLeads,
      inchirieriCereri,
      inchirieriProprietati,
      vanzariTotal,
      vanzariLeads,
      vanzariCereri,
      vanzariProprietati,
      clienti: workspaceCounts ? workspaceCounts.clienti : contacts.length,
    };
  }, [workspaceCounts, leads, contacts, canSeeLeads, canSeeCereri, canSeeProprietati]);

  const normalizedActiveEntity: CrmEntityNavItem | null =
    location.pathname === "/calendar"
      ? null
      : activeSubItem === "Lead-uri"
        ? "Lead-uri"
        : activeSubItem === "Cereri"
          ? "Cereri"
          : activeSubItem === "Proprietati" ||
              activeSubItem === "Imobile" ||
              activeSubItem === "Proprietăți"
            ? "Proprietati"
            : null;

  const isDashboardActive = activeSubItem === "Dashboard" && location.pathname !== "/calendar";
  const isInchirieriActive =
    normalizedActiveEntity !== null && activeTransactionSection === "Inchiriere";
  const isVanzariActive =
    normalizedActiveEntity !== null && activeTransactionSection === "Vanzare";
  const isMatchingActive = activeSubItem === "Matching" && location.pathname !== "/calendar";
  const isRadarPiataActive = activeSubItem === "Radar piata" && location.pathname !== "/calendar";
  const isCalendarActive = activeSubItem === "Calendar" || location.pathname === "/calendar";
  const isContacteActive =
    (activeSubItem === "Contacte" || activeSubItem === "Clienți") &&
    location.pathname !== "/calendar";
  const isContracteActive = activeSubItem === "Contracte" && location.pathname !== "/calendar";
  const isContracteParentSelected = isContracteActive && activeContractSubTab === "Toate";
  const isChatActive = activeSubItem === "Chat" && location.pathname !== "/calendar";
  const isAcademieActive = activeSubItem === "Academie" && location.pathname !== "/calendar";
  const isComunicareActive = isChatActive || isAcademieActive;

  const calendarSubItems: Array<{
    mode: CalendarNavViewMode;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      mode: "day",
      label: "Azi",
      count: calendarCounts.day,
      icon: <Rows4 size={14} />,
    },
    {
      mode: "week",
      label: "Săptămână",
      count: calendarCounts.week,
      icon: <Columns3 size={14} />,
    },
    {
      mode: "month",
      label: "Lună",
      count: calendarCounts.month,
      icon: <CalendarDays size={14} />,
    },
  ];
  const calendarParentCount = Math.max(
    calendarCounts.month,
    calendarCounts.week,
    calendarCounts.day
  );

  const allMatchingSubItems: Array<{
    tx: TransactionSection;
    label: string;
    count: number;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      tx: "Inchiriere",
      label: "Închirieri",
      count: matchingRentCount,
      icon: <KeyRound size={14} />,
      visible: canSeeMatchingRentals,
    },
    {
      tx: "Vanzare",
      label: "Vânzări",
      count: matchingSaleCount,
      icon: <Tag size={14} />,
      visible: canSeeMatchingSales,
    },
  ];
  const matchingSubItems = allMatchingSubItems.filter((item) => item.visible);
  const matchingTotal =
    (canSeeMatchingRentals ? matchingRentCount : 0) +
    (canSeeMatchingSales ? matchingSaleCount : 0);

  const radarPiataSubItems: Array<{
    tx: TransactionSection;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      tx: "Inchiriere" as TransactionSection,
      label: "Închirieri",
      icon: <KeyRound size={14} />,
      visible: canSeeMatchingRentals,
    },
    {
      tx: "Vanzare" as TransactionSection,
      label: "Vânzări",
      icon: <Tag size={14} />,
      visible: canSeeMatchingSales,
    },
  ].filter((item) => item.visible);

  const buildEntitySubItems = (
    tx: TransactionSection
  ): Array<{
    key: CrmEntityNavItem;
    label: string;
    count: number;
    icon: React.ReactNode;
    visible: boolean;
  }> => [
    {
      key: "Lead-uri",
      label: "Lead-uri",
      count: tx === "Inchiriere" ? counts.inchirieriLeads : counts.vanzariLeads,
      icon: <Inbox size={14} />,
      visible: canSeeLeads,
    },
    {
      key: "Cereri",
      label: "Cereri",
      count: tx === "Inchiriere" ? counts.inchirieriCereri : counts.vanzariCereri,
      icon: <ClipboardList size={14} />,
      visible: canSeeCereri,
    },
    {
      key: "Proprietati",
      label: "Proprietăți",
      count: tx === "Inchiriere" ? counts.inchirieriProprietati : counts.vanzariProprietati,
      icon: <Building2 size={14} />,
      visible: canSeeProprietati,
    },
  ];

  const inchirieriSubItems = buildEntitySubItems("Inchiriere").filter((s) => s.visible);
  const vanzariSubItems = buildEntitySubItems("Vanzare").filter((s) => s.visible);

  const contractSubItems: Array<{
    key: ContractSubTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      key: "Modele",
      label: "Șabloane",
      count: contractTemplatesCount,
      icon: <NotepadTextDashed size={14} />,
    },
    {
      key: "Documente generate",
      label: "Generate",
      count: generatedContractsCount,
      icon: <Signature size={14} />,
    },
  ];

  const renderTransactionGroup = (config: {
    tx: TransactionSection;
    groupKey: "inchirieri" | "vanzari";
    label: string;
    total: number;
    isGroupActive: boolean;
    icon: React.ReactNode;
    subItems: ReturnType<typeof buildEntitySubItems>;
  }) => {
    const isGroupCollapsed = collapsedGroups[config.groupKey];
    const targetSubItem: CrmEntityNavItem =
      normalizedActiveEntity && config.subItems.some((s) => s.key === normalizedActiveEntity)
        ? normalizedActiveEntity
        : defaultEntitySubItem;

    return (
      <div key={config.tx}>
        <div
          className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
            config.isGroupActive
              ? "bg-gray-100/70 text-brand-navy font-semibold border-l-4 border-l-transparent"
              : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (isGroupCollapsed) {
                updateCollapsedGroups((prev) => ({ ...prev, [config.groupKey]: false }));
              }
              handleSectionClick(config.tx, targetSubItem);
            }}
            className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className={config.isGroupActive ? "text-brand-gold" : "text-gray-500"}>
                {config.icon}
              </span>
              <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">{config.label}</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              updateCollapsedGroups((prev) => ({
                ...prev,
                [config.groupKey]: !prev[config.groupKey],
              }))
            }
            className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
            title={isGroupCollapsed ? `Extinde ${config.label}` : `Restrânge ${config.label}`}
            aria-label={isGroupCollapsed ? `Extinde ${config.label}` : `Restrânge ${config.label}`}
            aria-expanded={!isGroupCollapsed}
          >
            <ChevronDown
              size={14}
              className={`transition-transform duration-150 ${isGroupCollapsed ? "-rotate-90" : ""}`}
            />
          </button>
        </div>

        {!isGroupCollapsed && (
          <div className="bg-gray-50/40 border-t border-gray-100/80">
            {config.subItems.map((sub) => {
              const isSubActive = config.isGroupActive && normalizedActiveEntity === sub.key;
              return (
                <button
                  key={`${config.tx}-${sub.key}`}
                  type="button"
                  onClick={() => handleSectionClick(config.tx, sub.key)}
                  className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                    isSubActive
                      ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                      : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                      {sub.icon}
                    </span>
                    <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                  </span>
                  <span
                    className={`text-[13px] sm:text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                      isSubActive ? "bg-brand-navy/10 text-brand-navy font-semibold" : "text-gray-400"
                    }`}
                  >
                    {sub.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const expandedMenuItems = (
    <>
            {/* Dashboard (First Main Menu Section) */}
            <button
              type="button"
              onClick={() => handleItemClick("Dashboard")}
              className={`w-full h-[56px] sm:h-12 pl-5 pr-[40px] rounded-none flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                isDashboardActive
                  ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                  : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <LayoutDashboard
                  size={18}
                  className={isDashboardActive ? "text-brand-gold" : "text-gray-500"}
                />
                <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Dashboard</span>
              </div>
            </button>

            {/* Închirieri (Lead-uri, Cereri, Proprietăți) */}
            {canSeeInchirieri &&
              renderTransactionGroup({
                tx: "Inchiriere",
                groupKey: "inchirieri",
                label: "Închirieri",
                total: counts.inchirieriTotal,
                isGroupActive: isInchirieriActive,
                icon: <KeyRound size={18} />,
                subItems: inchirieriSubItems,
              })}

            {/* Vânzări (Lead-uri, Cereri, Proprietăți) */}
            {canSeeVanzari &&
              renderTransactionGroup({
                tx: "Vanzare",
                groupKey: "vanzari",
                label: "Vânzări",
                total: counts.vanzariTotal,
                isGroupActive: isVanzariActive,
                icon: <Tag size={18} />,
                subItems: vanzariSubItems,
              })}

            {/* Matching (Închirieri, Vânzări) */}
            {canSeeMatching && (
              <div>
                <div
                  className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                    isMatchingActive
                      ? "bg-gray-100/70 text-brand-navy font-semibold border-l-4 border-l-transparent"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsedGroups.matching) {
                        updateCollapsedGroups((prev) => ({ ...prev, matching: false }));
                      }
                      const targetTx = matchingSubItems.some((s) => s.tx === activeMatchingSection)
                        ? activeMatchingSection
                        : defaultMatchingTx;
                      handleMatchingClick(targetTx);
                    }}
                    className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={isMatchingActive ? "text-brand-gold" : "text-gray-500"}>
                        <GitCompareArrows size={18} />
                      </span>
                      <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Matching</span>
                    </div>
                    {unseenIndicators?.matchingAny && (
                      <span
                        className="inline-flex items-center justify-center px-2 py-1 shrink-0"
                        title="Potriviri noi nevăzute"
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-brand-gold animate-pulse" />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCollapsedGroups((prev) => ({
                        ...prev,
                        matching: !prev.matching,
                      }))
                    }
                    className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title={collapsedGroups.matching ? "Extinde Matching" : "Restrânge Matching"}
                    aria-label={collapsedGroups.matching ? "Extinde Matching" : "Restrânge Matching"}
                    aria-expanded={!collapsedGroups.matching}
                  >
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsedGroups.matching ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                </div>

                {!collapsedGroups.matching && (
                  <div className="bg-gray-50/40 border-t border-gray-100/80">
                    {matchingSubItems.map((sub) => {
                      const isSubActive = isMatchingActive && activeMatchingSection === sub.tx;
                      const hasSubUnseen =
                        sub.tx === "Vanzare"
                          ? Boolean(unseenIndicators?.matchingSale)
                          : Boolean(unseenIndicators?.matchingRent);
                      return (
                        <button
                          key={`matching-${sub.tx}`}
                          type="button"
                          onClick={() => handleMatchingClick(sub.tx)}
                          className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                            isSubActive
                              ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                              : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                              {sub.icon}
                            </span>
                            <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            {hasSubUnseen && (
                              <span
                                className="w-2 h-2 rounded-full bg-brand-gold animate-pulse shrink-0"
                                title="Potriviri noi nevăzute"
                              />
                            )}
                            <span
                              className={`text-[13px] sm:text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                                isSubActive
                                  ? "bg-brand-navy/10 text-brand-navy font-semibold"
                                  : "text-gray-400"
                              }`}
                            >
                              {sub.count}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Radar piata (Închirieri, Vânzări) */}
            {canSeeRadarPiata && (
              <div>
                <div
                  className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                    isRadarPiataActive
                      ? "bg-gray-100/70 text-brand-navy font-semibold border-l-4 border-l-transparent"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsedGroups.radarPiata) {
                        updateCollapsedGroups((prev) => ({ ...prev, radarPiata: false }));
                      }
                      const targetTx = radarPiataSubItems.some(
                        (s) => s.tx === activeMarketRadarSection
                      )
                        ? activeMarketRadarSection
                        : defaultMatchingTx;
                      handleMarketRadarClick(targetTx);
                    }}
                    className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={isRadarPiataActive ? "text-brand-gold" : "text-gray-500"}>
                        <Radar size={18} />
                      </span>
                      <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">
                        Radar piata
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCollapsedGroups((prev) => ({
                        ...prev,
                        radarPiata: !prev.radarPiata,
                      }))
                    }
                    className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title={
                      collapsedGroups.radarPiata ? "Extinde Radar piata" : "Restrânge Radar piata"
                    }
                    aria-label={
                      collapsedGroups.radarPiata ? "Extinde Radar piata" : "Restrânge Radar piata"
                    }
                    aria-expanded={!collapsedGroups.radarPiata}
                  >
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsedGroups.radarPiata ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                </div>

                {!collapsedGroups.radarPiata && (
                  <div className="bg-gray-50/40 border-t border-gray-100/80">
                    {radarPiataSubItems.map((sub) => {
                      const isSubActive =
                        isRadarPiataActive && activeMarketRadarSection === sub.tx;
                      return (
                        <button
                          key={`radar-piata-${sub.tx}`}
                          type="button"
                          onClick={() => handleMarketRadarClick(sub.tx)}
                          className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                            isSubActive
                              ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                              : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                              {sub.icon}
                            </span>
                            <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Calendar (Azi, Săptămână, Lună) */}
            {canSeeCalendar && (
              <div>
                <div
                  className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                    isCalendarActive
                      ? "bg-gray-100/70 text-brand-navy font-semibold border-l-4 border-l-transparent"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsedGroups.calendar) {
                        updateCollapsedGroups((prev) => ({ ...prev, calendar: false }));
                      }
                      handleCalendarViewClick(activeCalendarViewMode);
                    }}
                    className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={isCalendarActive ? "text-brand-gold" : "text-gray-500"}>
                        <Calendar size={18} />
                      </span>
                      <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Calendar</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCollapsedGroups((prev) => ({
                        ...prev,
                        calendar: !prev.calendar,
                      }))
                    }
                    className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title={collapsedGroups.calendar ? "Extinde Calendar" : "Restrânge Calendar"}
                    aria-label={collapsedGroups.calendar ? "Extinde Calendar" : "Restrânge Calendar"}
                    aria-expanded={!collapsedGroups.calendar}
                  >
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsedGroups.calendar ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                </div>

                {!collapsedGroups.calendar && (
                  <div className="bg-gray-50/40 border-t border-gray-100/80">
                    {calendarSubItems.map((sub) => {
                      const isSubActive = isCalendarActive && activeCalendarViewMode === sub.mode;
                      return (
                        <button
                          key={`calendar-${sub.mode}`}
                          type="button"
                          onClick={() => handleCalendarViewClick(sub.mode)}
                          className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                            isSubActive
                              ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                              : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                              {sub.icon}
                            </span>
                            <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                          </span>
                          <span
                            className={`text-[13px] sm:text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                              isSubActive
                                ? "bg-brand-navy/10 text-brand-navy font-semibold"
                                : "text-gray-400"
                            }`}
                          >
                            {sub.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Documente (selectable = Toate, collapsible group) + sub-items (Modele, Documente generate) */}
            {canSeeContracte && (
              <div>
                <div
                  className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                    isContracteParentSelected
                      ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleContractSubTabClick("Toate")}
                    className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileSignature
                        size={18}
                        className={isContracteParentSelected ? "text-brand-gold" : "text-gray-500"}
                      />
                      <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Documente</span>
                    </div>
                    {unseenIndicators?.documentsAny && (
                      <span
                        className="inline-flex items-center justify-center px-2 py-1 shrink-0"
                        title="Activitate nouă în Documente"
                      >
                        <span className="w-2.5 h-2.5 rounded-full bg-brand-gold animate-pulse" />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCollapsedGroups((prev) => ({ ...prev, contracte: !prev.contracte }))
                    }
                    className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title={collapsedGroups.contracte ? "Extinde Documente" : "Restrânge Documente"}
                    aria-label={
                      collapsedGroups.contracte ? "Extinde Documente" : "Restrânge Documente"
                    }
                    aria-expanded={!collapsedGroups.contracte}
                  >
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsedGroups.contracte ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                </div>

                {!collapsedGroups.contracte && (
                  <div className="bg-gray-50/40 border-t border-gray-100/80">
                    {contractSubItems.map((sub) => {
                      const isSubActive = isContracteActive && activeContractSubTab === sub.key;
                      const hasSubUnseen =
                        sub.key === "Modele"
                          ? Boolean(unseenIndicators?.documentsTemplates)
                          : Boolean(unseenIndicators?.documentsGenerated);
                      return (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => handleContractSubTabClick(sub.key)}
                          className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                            isSubActive
                              ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                              : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                              {sub.icon}
                            </span>
                            <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            {hasSubUnseen && (
                              <span
                                className="w-2 h-2 rounded-full bg-brand-gold animate-pulse shrink-0"
                                title={
                                  sub.key === "Modele"
                                    ? "Șabloane noi nevăzute"
                                    : "Documente sau semnături noi nevăzute"
                                }
                              />
                            )}
                            <span
                              className={`text-[13px] sm:text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                                isSubActive
                                  ? "bg-brand-navy/10 text-brand-navy font-semibold"
                                  : "text-gray-400"
                              }`}
                            >
                              {sub.count}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Contacte */}
            {canSeeContacte && (
              <button
                type="button"
                onClick={() => handleItemClick("Contacte")}
                className={`w-full h-[56px] sm:h-12 pl-5 pr-[40px] rounded-none flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                  isContacteActive
                    ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Users
                    size={18}
                    className={isContacteActive ? "text-brand-gold" : "text-gray-500"}
                  />
                  <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Contacte</span>
                </div>
              </button>
            )}

            {/* Comunicare (collapsible group) -> Chat (first) + Academie (second) */}
            {canSeeComunicare && (
              <div>
                <div
                  className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                    isComunicareActive && collapsedGroups.comunicare
                      ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (collapsedGroups.comunicare) {
                        updateCollapsedGroups((prev) => ({ ...prev, comunicare: false }));
                      }
                      handleItemClick(canSeeChat ? "Chat" : "Academie");
                    }}
                    className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MessagesSquare
                        size={18}
                        className={isComunicareActive ? "text-brand-gold" : "text-gray-500"}
                      />
                      <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">Comunicare</span>
                    </div>
                    {chatUnreadCount > 0 && collapsedGroups.comunicare && (
                      <span className="text-[12px] sm:text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-brand-gold text-brand-navy shrink-0">
                        {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateCollapsedGroups((prev) => ({ ...prev, comunicare: !prev.comunicare }))
                    }
                    className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title={collapsedGroups.comunicare ? "Extinde Comunicare" : "Restrânge Comunicare"}
                    aria-label={
                      collapsedGroups.comunicare ? "Extinde Comunicare" : "Restrânge Comunicare"
                    }
                    aria-expanded={!collapsedGroups.comunicare}
                  >
                    <ChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        collapsedGroups.comunicare ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                </div>

                {!collapsedGroups.comunicare && (
                  <div className="bg-gray-50/40 border-t border-gray-100/80">
                    {canSeeChat && (
                      <button
                        type="button"
                        onClick={() => handleItemClick("Chat")}
                        className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isChatActive
                            ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                            : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={isChatActive ? "text-brand-gold" : "text-gray-400"}>
                            <MessageSquare size={14} />
                          </span>
                          <span className="text-[14px] sm:text-[12px] truncate">Chat</span>
                        </span>
                        {chatUnreadCount > 0 && (
                          <span className="text-[12px] sm:text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-brand-gold text-brand-navy shrink-0">
                            {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                          </span>
                        )}
                      </button>
                    )}

                    {canSeeAcademie && (
                      <button
                        type="button"
                        onClick={() => handleItemClick("Academie")}
                        className={`w-full h-[48px] sm:h-9 pl-10 pr-[40px] flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none ${
                          isAcademieActive
                            ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                            : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={isAcademieActive ? "text-brand-gold" : "text-gray-400"}>
                            <GraduationCap size={14} />
                          </span>
                          <span className="text-[14px] sm:text-[12px] truncate">Academie</span>
                        </span>
                        {academyCount > 0 && (
                          <span
                            className={`text-[13px] sm:text-[11px] tabular-nums px-1.5 py-0.5 rounded shrink-0 ${
                              isAcademieActive
                                ? "bg-brand-navy/10 text-brand-navy font-semibold"
                                : "text-gray-400"
                            }`}
                          >
                            {academyCount}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
    </>
  );

  return (
    <>
      <aside
        className={`hidden md:flex shrink-0 h-full bg-white border-r border-gray-200 flex-col select-none transition-[width] duration-200 ease-in-out relative z-30 ${
          isCollapsed ? "w-12 min-w-12 overflow-x-hidden" : "w-[230px]"
        }`}
      >
        {/* Top Header Box (Height matches the main top header: exact h-14) */}
        <div
          className={`h-[64px] sm:h-14 shrink-0 border-b border-gray-200 bg-white flex items-center ${
            isCollapsed ? "justify-center px-0" : "justify-between gap-1 px-2.5"
          }`}
        >
          {!isCollapsed ? (
            <>
              <div
                onClick={() => navigate("/")}
                className="h-full flex items-center cursor-pointer select-none group shrink-0"
                title="Acasă - brokr"
              >
                <span className="font-title text-[22px] sm:text-[18px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  brokr<span className="text-brand-gold">.</span>
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <MolWorkspaceAreaSwitcher currentArea="operational" />
                <button
                  type="button"
                  onClick={handleToggleCollapse}
                  className="w-[40px] sm:w-7 h-[40px] sm:h-7 flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer focus:outline-none shrink-0"
                  title="Restrânge meniul"
                  aria-label="Restrânge meniul"
                >
                  <PanelLeftClose size={16} className="shrink-0 block" />
                </button>
              </div>
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <button
                type="button"
                onClick={handleToggleCollapse}
                className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md flex items-center justify-center bg-white hover:bg-gray-100 transition-all cursor-pointer focus:outline-none"
                title="Extinde meniul (brokr)"
              >
                <span className="font-title text-[24px] sm:text-[20px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  b<span className="text-brand-gold">.</span>
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Main navigation container: Închirieri, Vânzări, Matching, Radar piata, Calendar, Documente, Contacte, Academie */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-0 divide-y divide-gray-100 font-sans">
          {!isCollapsed ? (
            expandedMenuItems
          ) : (
            /* Collapsed View: exact square icon buttons (width = height = h-12) */
            <div className="flex flex-col w-full font-sans">
            <button
              type="button"
              onClick={() => handleItemClick("Dashboard")}
              className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                isDashboardActive
                  ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                  : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
              }`}
              title="Dashboard"
            >
              <LayoutDashboard size={18} />
            </button>
            {canSeeInchirieri && (
              <button
                type="button"
                onClick={() =>
                  handleSectionClick("Inchiriere", normalizedActiveEntity || defaultEntitySubItem)
                }
                className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isInchirieriActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Închirieri (${counts.inchirieriTotal})`}
              >
                <KeyRound size={18} />
              </button>
            )}
            {canSeeVanzari && (
              <button
                type="button"
                onClick={() =>
                  handleSectionClick("Vanzare", normalizedActiveEntity || defaultEntitySubItem)
                }
                className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isVanzariActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Vânzări (${counts.vanzariTotal})`}
              >
                <Tag size={18} />
              </button>
            )}
            {canSeeMatching && (
              <button
                type="button"
                onClick={() => {
                  const targetTx = matchingSubItems.some((s) => s.tx === activeMatchingSection)
                    ? activeMatchingSection
                    : defaultMatchingTx;
                  handleMatchingClick(targetTx);
                }}
                className={`relative w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isMatchingActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Matching (${matchingTotal})`}
              >
                <GitCompareArrows size={18} />
                {unseenIndicators?.matchingAny && (
                  <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-brand-gold animate-pulse" />
                )}
              </button>
            )}
            {canSeeRadarPiata && (
              <button
                type="button"
                onClick={() => {
                  const targetTx = radarPiataSubItems.some(
                    (s) => s.tx === activeMarketRadarSection
                  )
                    ? activeMarketRadarSection
                    : defaultMatchingTx;
                  handleMarketRadarClick(targetTx);
                }}
                className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isRadarPiataActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title="Radar piata"
              >
                <Radar size={18} />
              </button>
            )}
            {canSeeCalendar && (
              <button
                type="button"
                onClick={() => handleCalendarViewClick(activeCalendarViewMode)}
                className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isCalendarActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Calendar (${calendarParentCount})`}
              >
                <Calendar size={18} />
              </button>
            )}
            {canSeeContracte && (
              <button
                type="button"
                onClick={() => handleContractSubTabClick("Toate")}
                className={`relative w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isContracteActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Documente (${contractTemplatesCount} șabloane / ${generatedContractsCount} generate)`}
              >
                <FileSignature size={18} />
                {unseenIndicators?.documentsAny && (
                  <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-brand-gold animate-pulse" />
                )}
              </button>
            )}
            {canSeeContacte && (
              <button
                type="button"
                onClick={() => handleItemClick("Contacte")}
                className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isContacteActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={`Contacte (${counts.clienti})`}
              >
                <Users size={18} />
              </button>
            )}
            {canSeeComunicare && (
              <button
                type="button"
                onClick={() => handleItemClick(canSeeChat ? "Chat" : "Academie")}
                className={`relative w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                  isComunicareActive
                    ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                }`}
                title={
                  canSeeChat
                    ? `Comunicare — Chat${chatUnreadCount > 0 ? ` (${chatUnreadCount} necitite)` : ""}`
                    : `Comunicare — Academie (${academyCount})`
                }
              >
                <MessagesSquare size={18} />
                {chatUnreadCount > 0 && (
                  <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-brand-gold animate-pulse" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

        {/* Bottom Footer: Automated Version & Update Info */}
        <div className="h-[56px] sm:h-12 shrink-0 border-t border-gray-200 bg-gray-50/80 select-none">
          <VersionFooterBadge isCollapsed={isCollapsed} />
        </div>
      </aside>

      {/* Mobile Main Menu Drawer (slides in from left, full viewport minus button width) */}
      <AnimatePresence>
        {isMobileOpen && (
          <div className="fixed inset-0 z-[300] md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/30 backdrop-blur-xs"
            />

            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
              className="fixed inset-y-0 left-0 w-[calc(100vw-3.5rem)] bg-white border-r border-gray-200 shadow-2xl z-[301] flex flex-col select-none font-sans"
            >
              {/* Top Header Box: full-size logo + area switcher + close button (h-14 / 56px) */}
              <div className="h-[64px] sm:h-14 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between gap-2 px-4">
                <div
                  onClick={() => {
                    closeMobileIfOpen();
                    navigate("/");
                  }}
                  className="h-full flex items-center cursor-pointer select-none shrink-0"
                  title="Acasă - brokr"
                >
                  <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                    brokr<span className="text-brand-gold">.</span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <MolWorkspaceAreaSwitcher
                    currentArea="operational"
                    onNavigate={closeMobileIfOpen}
                  />
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0 focus:outline-none"
                    title="Închide meniul"
                    aria-label="Închide meniul"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar p-0 divide-y divide-gray-100 font-sans">
                {expandedMenuItems}
              </div>

              <div className="h-[56px] sm:h-12 shrink-0 border-t border-gray-200 bg-gray-50/80 select-none">
                <VersionFooterBadge isCollapsed={false} />
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
