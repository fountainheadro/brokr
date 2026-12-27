import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Briefcase,
  Building2,
  ChevronDown,
  CreditCard,
  FileSignature,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  PanelLeftClose,
  Receipt,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  ADMINISTRATIV_NAV_TREE,
  type ResolvedAdministrativRoute,
} from "../../../core/agency/cfg_admin-workspace-nav";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { VersionFooterBadge } from "../../../components/VersionFooterBadge";
import { MolWorkspaceAreaSwitcher } from "../../molecules/common/mol_workspace-area-switcher";

export interface OrgAdministrativSidebarProps {
  activeRoute: ResolvedAdministrativRoute;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

const GROUP_ICONS: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard size={18} />,
  rapoarte: <BarChart3 size={18} />,
  echipa: <Users size={18} />,
  comunicare: <MessageSquare size={18} />,
  documente: <FileSignature size={18} />,
  configurare: <Settings size={18} />,
  abonament: <CreditCard size={18} />,
};

const SUB_ICONS: Record<string, React.ReactNode> = {
  "rapoarte-call-center": <Headphones size={14} />,
  "rapoarte-agenti": <UserCheck size={14} />,
  "echipa-call-center": <Headphones size={14} />,
  "echipa-agenti": <UserCheck size={14} />,
  "echipa-back-office": <Briefcase size={14} />,
  "echipa-management": <SlidersHorizontal size={14} />,
  "echipa-administratori": <ShieldCheck size={14} />,
  "comunicare-chat": <MessageSquare size={14} />,
  "comunicare-academie": <GraduationCap size={14} />,
  "configurare-identitate": <Building2 size={14} />,
  "configurare-module": <Layers size={14} />,
  "configurare-publicare": <Globe size={14} />,
  "configurare-social-media": <Share2 size={14} />,
  "configurare-whatsapp": <MessageCircle size={14} />,
  "abonament-configurare": <SlidersHorizontal size={14} />,
  "abonament-metode-de-plata": <Wallet size={14} />,
  "abonament-facturi": <Receipt size={14} />,
};

const STORAGE_FALLBACK_KEY = "brokr_administrativ_sidebar_collapsed_groups";

function readSavedCollapsedState(storageKey: string): Record<string, boolean> {
  try {
    const raw =
      localStorage.getItem(storageKey) || localStorage.getItem(STORAGE_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const normalized: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed)) {
      normalized[key] = Boolean(val);
    }
    return normalized;
  } catch {
    return {};
  }
}

export const OrgAdministrativSidebar: React.FC<OrgAdministrativSidebarProps> = React.memo(({
  activeRoute,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}) => {
  const navigate = useNavigate();
  const { tenantContext } = useTenantContext();

  const storageKey = tenantContext?.userId
    ? `${STORAGE_FALLBACK_KEY}::${tenantContext.userId}`
    : STORAGE_FALLBACK_KEY;

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() =>
    readSavedCollapsedState(storageKey)
  );

  useEffect(() => {
    setCollapsedGroups(readSavedCollapsedState(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const updateCollapsedGroups = (
    updater: (prev: Record<string, boolean>) => Record<string, boolean>
  ) => {
    setCollapsedGroups((prev) => {
      const next = updater(prev);
      try {
        const serialized = JSON.stringify(next);
        localStorage.setItem(storageKey, serialized);
        localStorage.setItem(STORAGE_FALLBACK_KEY, serialized);
      } catch {
        // Ignore storage quota restrictions
      }
      return next;
    });
  };

  const toggleGroup = (groupId: string) => {
    updateCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const expandGroup = (groupId: string) => {
    if (collapsedGroups[groupId]) {
      updateCollapsedGroups((prev) => ({
        ...prev,
        [groupId]: false,
      }));
    }
  };

  const handleNavigate = (path: string) => {
    if (isMobileOpen) onCloseMobile();
    navigate(path);
  };

  const expandedMenuItems = (
    <>
      {ADMINISTRATIV_NAV_TREE.map((group) => {
        const hasChildren = Boolean(group.children && group.children.length > 0);
        const isTopActive = activeRoute.topGroupId === group.id;
        const isExactTopActive = activeRoute.id === group.id;
        const isGroupCollapsed = Boolean(collapsedGroups[group.id]);
        const groupIcon = GROUP_ICONS[group.id] || <LayoutDashboard size={18} />;

        if (!hasChildren) {
          return (
            <button
              key={group.id}
              type="button"
              aria-current={isExactTopActive ? "page" : undefined}
              onClick={() => handleNavigate(group.path)}
              className={`w-full h-[56px] sm:h-12 pl-5 pr-[40px] rounded-none flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-gold/50 ${
                isExactTopActive
                  ? "bg-gray-100 text-gray-900 font-semibold border-l-4 border-l-brand-gold"
                  : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={isExactTopActive ? "text-brand-gold" : "text-gray-500"}>
                  {groupIcon}
                </span>
                <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">{group.label}</span>
              </div>
            </button>
          );
        }

        return (
          <div key={group.id}>
            <div
              className={`w-full h-[56px] sm:h-12 rounded-none flex items-center transition-colors select-none font-sans ${
                isTopActive
                  ? "bg-gray-100/70 text-brand-navy font-semibold border-l-4 border-l-transparent"
                  : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  expandGroup(group.id);
                  handleNavigate(group.path);
                }}
                className="flex-1 h-full pl-5 pr-1 flex items-center justify-between gap-2 min-w-0 cursor-pointer text-left focus:outline-none"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={isTopActive ? "text-brand-gold" : "text-gray-500"}>
                    {groupIcon}
                  </span>
                  <span className="text-[15px] sm:text-[13px] font-sans font-medium truncate">{group.label}</span>
                </div>
              </button>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className="w-6 h-6 mr-3 flex items-center justify-center rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 transition-colors cursor-pointer shrink-0 focus:outline-none"
                title={isGroupCollapsed ? `Extinde ${group.label}` : `Restrânge ${group.label}`}
                aria-label={
                  isGroupCollapsed ? `Extinde ${group.label}` : `Restrânge ${group.label}`
                }
                aria-expanded={!isGroupCollapsed}
              >
                <ChevronDown
                  size={14}
                  className={`transition-transform duration-150 ${
                    isGroupCollapsed ? "-rotate-90" : ""
                  }`}
                />
              </button>
            </div>

            {!isGroupCollapsed && group.children && (
              <div className="bg-gray-50/40 border-t border-gray-100/80">
                {group.children.map((sub) => {
                  const isSubActive =
                    activeRoute.id === sub.id || activeRoute.subGroupId === sub.id;
                  const subIcon = SUB_ICONS[sub.id];

                  return (
                    <button
                      key={sub.id}
                      type="button"
                      aria-current={isSubActive ? "page" : undefined}
                      onClick={() => handleNavigate(sub.path)}
                      className={`w-full h-[48px] sm:h-9 pl-10 pr-5 flex items-center justify-between transition-colors cursor-pointer select-none text-left font-sans focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-gold/50 ${
                        isSubActive
                          ? "bg-white text-brand-navy font-semibold border-l-4 border-l-brand-gold"
                          : "text-gray-600 hover:bg-gray-100/70 hover:text-brand-navy border-l-4 border-l-transparent font-normal"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {subIcon && (
                          <span className={isSubActive ? "text-brand-gold" : "text-gray-400"}>
                            {subIcon}
                          </span>
                        )}
                        <span className="text-[14px] sm:text-[12px] truncate">{sub.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );

  return (
    <>
      <aside
        aria-label="Navigare Administrativ"
        className={`hidden md:flex shrink-0 h-full bg-white border-r border-gray-200 flex-col select-none transition-[width] duration-200 ease-in-out relative z-30 ${
          isCollapsed ? "w-12 min-w-12 overflow-x-hidden" : "w-[230px]"
        }`}
      >
        {/* Top Header Box: exact h-14 matching Operational Sidebar */}
        <div
          className={`h-[64px] sm:h-14 shrink-0 border-b border-gray-200 bg-white flex items-center ${
            isCollapsed ? "justify-center px-0" : "justify-between gap-1 px-2.5"
          }`}
        >
          {!isCollapsed ? (
            <>
              <button
                type="button"
                onClick={() => handleNavigate("/agency/admin")}
                className="h-full flex items-center cursor-pointer select-none shrink-0 bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60 rounded"
                title="Administrativ - brokr"
                aria-label="Mergi la Dashboard Administrativ"
              >
                <span className="font-title text-[22px] sm:text-[18px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  brokr<span className="text-brand-gold">.</span>
                </span>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <MolWorkspaceAreaSwitcher currentArea="administrativ" />
                <button
                  type="button"
                  onClick={onToggleCollapse}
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
                onClick={onToggleCollapse}
                className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md flex items-center justify-center bg-white hover:bg-gray-100 transition-all cursor-pointer focus:outline-none"
                title="Extinde meniul (brokr)"
                aria-label="Extinde meniul"
              >
                <span className="font-title text-[24px] sm:text-[20px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  b<span className="text-brand-gold">.</span>
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Navigation Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar p-0 divide-y divide-gray-100 font-sans">
          {!isCollapsed ? (
            expandedMenuItems
          ) : (
            <div className="flex flex-col w-full font-sans">
              {ADMINISTRATIV_NAV_TREE.map((group) => {
                const isActive = activeRoute.topGroupId === group.id;
                const icon = GROUP_ICONS[group.id] || <LayoutDashboard size={18} />;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => handleNavigate(group.path)}
                    className={`w-full h-[56px] sm:h-12 border-b border-gray-100 pr-[4px] flex items-center justify-center transition-colors cursor-pointer select-none ${
                      isActive
                        ? "bg-gray-100 text-brand-navy border-l-4 border-l-brand-gold"
                        : "text-gray-500 hover:bg-gray-50 hover:text-gray-900 border-l-4 border-l-transparent"
                    }`}
                    title={group.label}
                    aria-label={group.label}
                  >
                    <span className={isActive ? "text-brand-gold" : undefined}>{icon}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="h-[56px] sm:h-12 shrink-0 border-t border-gray-200 bg-gray-50/80 select-none">
          <VersionFooterBadge isCollapsed={isCollapsed} />
        </div>
      </aside>

      {/* Mobile Drawer (left slide-in, full viewport minus button width) */}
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
              aria-label="Navigare Administrativ mobil"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
              className="fixed inset-y-0 left-0 w-[calc(100vw-3.5rem)] bg-white border-r border-gray-200 shadow-2xl z-[301] flex flex-col select-none font-sans"
            >
              <div className="h-[64px] sm:h-14 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between gap-2 px-4">
                <button
                  type="button"
                  onClick={() => handleNavigate("/agency/admin")}
                  className="h-full flex items-center cursor-pointer select-none shrink-0 bg-transparent border-0 p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60 rounded"
                  title="Administrativ - brokr"
                  aria-label="Mergi la Dashboard Administrativ"
                >
                  <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                    brokr<span className="text-brand-gold">.</span>
                  </span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <MolWorkspaceAreaSwitcher
                    currentArea="administrativ"
                    onNavigate={onCloseMobile}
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
});

OrgAdministrativSidebar.displayName = "OrgAdministrativSidebar";
