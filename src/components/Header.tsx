import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { Bell, ChevronDown } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import type { Lead } from "../services/leadsService";
import type { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import type { DocumentItem } from "../services/documentService";
import type { Activity } from "../services/activityService";
import type { Tour } from "../services/tourService";
import { auth } from "../lib/firebase";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { resolveSyncedCurrentUserProfile } from "../utils/userProfileSync";
import { OrgHeaderGlobalSearch } from "../ui/organisms/header/org_header-global-search";
import { MolPwaInstallButton } from "../ui/molecules/common/mol_pwa-install-button";
import { useScrollDirectionHeader } from "../hooks/useScrollDirectionHeader";

// Lazy-loaded header overlays to reduce initial CRM shell bundle weight
const AICallModal = lazyWithRetry(() =>
  import("./AICall").then((m) => ({ default: m.AICallModal }))
);
const ProfileDrawer = lazyWithRetry(() =>
  import("./ProfileDrawer").then((m) => ({ default: m.ProfileDrawer }))
);
const StatsModal = lazyWithRetry(() =>
  import("./StatsModal").then((m) => ({ default: m.StatsModal }))
);

interface HeaderProps {
  onAddClick?: () => void;
  onAddLeadClick?: () => void;
  onAddContactClick?: () => void;
  onAddClientClick?: () => void;
  onAddPersonalClick?: () => void;
  onAddStaffClick?: () => void;
  onAddDocumentClick?: () => void;
  onAddTourClick?: () => void;
  onAddActivityClick?: () => void;
  onNotificationsClick: () => void;
  onOpenMobileMenu?: () => void;
  onExtractionRulesClick?: () => void;
  onSelectLead?: (lead: Lead) => void;
  onSelectContact?: (contact: Contact) => void;
  onSelectPersonal?: (member: StaffMember) => void;
  onSelectDocument?: (doc: DocumentItem) => void;
  onSelectTour?: (tour: Tour) => void;
  onSelectActivity?: (activity: Activity) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  /** Optional contextual search bar slot (used by Administrativ workspace) */
  customSearchSlot?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = React.memo(
  ({
    onNotificationsClick,
    onOpenMobileMenu,
    onSelectLead,
    onSelectContact,
    onSelectPersonal,
    onSelectDocument,
    onSelectTour,
    onSelectActivity,
    searchQuery = "",
    onSearchChange,
    customSearchSlot,
  }) => {
    const [currentUser, setCurrentUser] = useState<any>(auth.currentUser);
    const { tenant, membership, tenantContext, hasModule } = useTenantContext();

    useEffect(() => {
      const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
      return () => unsub();
    }, []);

    const syncedProfile = resolveSyncedCurrentUserProfile({
      user: currentUser,
      tenantContext,
      membership,
      tenant,
    });
    const userName = syncedProfile.fullName;
    const userRole = syncedProfile.roleLabel;
    const userPhoto = syncedProfile.photoURL;

    const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
    const [profileDrawerReady, setProfileDrawerReady] = useState(false);
    const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
    const [statsModalReady, setStatsModalReady] = useState(false);

    const openProfileDrawer = useCallback(() => {
      setProfileDrawerReady(true);
      setIsProfileDrawerOpen(true);
    }, []);
    const openStatsModal = useCallback(() => {
      setStatsModalReady(true);
      setIsStatsModalOpen(true);
    }, []);

    const headerRef = useRef<HTMLElement | null>(null);
    const isHeaderVisible = useScrollDirectionHeader({
      headerRef,
      locked: isProfileDrawerOpen || isStatsModalOpen,
    });

    return (
      <>
        <header
          ref={headerRef}
          className={`shrink-0 bg-white border-b border-gray-200 shadow-none relative z-40 h-[64px] sm:h-14 transition-[margin-top,opacity] duration-200 ease-out will-change-[margin-top] ${
            isHeaderVisible
              ? "mt-0 opacity-100"
              : "-mt-[64px] sm:-mt-14 opacity-0 pointer-events-none"
          }`}
        >
          <div className="h-full flex justify-between items-center">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className="flex md:hidden h-full aspect-square items-center justify-center border-r border-gray-200 bg-white hover:bg-gray-50 transition-colors cursor-pointer select-none shrink-0 focus:outline-none"
                title="Deschide meniul principal"
                aria-label="Deschide meniul principal"
              >
                <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none inline-flex items-baseline">
                  b<span className="text-brand-gold">.</span>
                </span>
              </button>
            )}

            {customSearchSlot ?? (
              <OrgHeaderGlobalSearch
                searchQuery={searchQuery}
                onSearchChange={onSearchChange}
                onSelectLead={onSelectLead}
                onSelectContact={onSelectContact}
                onSelectPersonal={onSelectPersonal}
                onSelectDocument={onSelectDocument}
                onSelectTour={onSelectTour}
                onSelectActivity={onSelectActivity}
              />
            )}

            <div className="flex items-center h-full shrink-0">
              <MolPwaInstallButton />
              <button
                type="button"
                onClick={onNotificationsClick}
                className="h-full aspect-square flex items-center justify-center border-l border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-brand-navy transition-colors relative cursor-pointer select-none shrink-0 focus:outline-none"
                title="Alerte și Notificări"
                aria-label="Alerte și Notificări"
              >
                <span className="relative inline-flex items-center justify-center">
                  <Bell size={16} className="shrink-0 block" />
                  <span className="w-2 h-2 bg-brand-gold rounded-full absolute top-0 right-0 border border-white" />
                </span>
              </button>

              <button
                type="button"
                onClick={openProfileDrawer}
                className="h-full aspect-square md:aspect-auto md:w-auto md:min-w-[192px] flex items-center border-l border-gray-200 pr-0 md:pr-3 hover:bg-gray-50 transition-colors text-left focus:outline-none cursor-pointer select-none shrink-0 group"
                title="Deschide meniul de profil"
                aria-label={`${userName} - ${userRole}`}
              >
                <div className="h-full aspect-square bg-brand-navy/5 flex items-center justify-center overflow-hidden shrink-0">
                  {userPhoto ? (
                    <img src={userPhoto} alt={userName} className="w-full h-full object-cover block" />
                  ) : (
                    <span className="text-[16px] sm:text-[14px] font-semibold leading-none text-brand-navy">
                      {userName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="hidden md:flex flex-col justify-center gap-0.5 min-w-0 flex-1 pl-3 pr-2">
                  <span className="text-[15px] sm:text-[13px] font-semibold tracking-tight text-gray-900 group-hover:text-brand-navy leading-tight truncate">
                    {userName}
                  </span>
                  <span className="text-[12px] sm:text-[10px] text-gray-500 font-normal leading-tight truncate">
                    {userRole}
                  </span>
                </div>

                <ChevronDown
                  size={14}
                  className={`hidden md:block shrink-0 self-center text-gray-500 group-hover:text-gray-900 transition-transform duration-200 ${
                    isProfileDrawerOpen ? "rotate-180 text-brand-navy" : ""
                  }`}
                />
              </button>
            </div>
          </div>
        </header>

        {hasModule("mod_ai_voice") && (
          <Suspense fallback={null}>
            <AICallModal />
          </Suspense>
        )}
        {profileDrawerReady && (
          <Suspense fallback={null}>
            <ProfileDrawer
              isOpen={isProfileDrawerOpen}
              onClose={() => setIsProfileDrawerOpen(false)}
              onOpenStats={openStatsModal}
            />
          </Suspense>
        )}
        {statsModalReady && (
          <Suspense fallback={null}>
            <StatsModal
              isOpen={isStatsModalOpen}
              onClose={() => setIsStatsModalOpen(false)}
            />
          </Suspense>
        )}
      </>
    );
  }
);

Header.displayName = "Header";
