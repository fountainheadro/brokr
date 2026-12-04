import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Lead,
  leadsService,
  getRecordTransactionSection,
  isPropertyRecord,
  type SimilarPublicPropertySummary,
} from "../services/leadsService";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import { 
  FileText, 
  Home, 
  Building2, 
  Compass, 
  Bus, 
  BadgePercent, 
  Phone, 
  Printer, 
  Camera, 
  ChevronDown, 
  ChevronLeft, 
  ChevronRight, 
  X, 
  ExternalLink, 
  MessageSquare, 
  Share2, 
  Check, 
  User,
  UserCheck,
  Briefcase,
  FileCheck2,
  Lock,
  Copy,
  Edit3,
  Plus,
  Upload,
  Trash2,
  Globe,
  ArrowUp,
  Loader2,
  Wand2,
  Sparkles
} from "lucide-react";
import toast from "react-hot-toast";
import { SimilarPropertiesSection } from "./DomainExtraSections";
import { getPublicShareUrl } from "../utils/shareUtils";
import {
  resolvePublicDisplayTitle,
  resolvePublicDisplayDescription,
  getImageIdentityKey,
  normalizeStoredImageUrl,
} from "../utils/publicContentUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { OrgPortalPublishingPanel } from "../ui/organisms/common/org_portal-publishing-panel";
import { MolPageSubmenuBar } from "../ui/molecules/common/mol_page-submenu-bar";
import { MolSectionJumpNav } from "../ui/molecules/common/mol_section-jump-nav";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { getCleanDisplayImageUrl, getThumbnailImageUrl } from "../utils/imageUtils";
import { regeneratePropertyImages } from "../utils/regeneratePropertyImages";
import { enhancePropertyImages } from "../utils/enhancePropertyImages";
import { getApiAuthHeaders } from "../lib/apiAuth";
import { ProtectedPublicImage, prefetchProtectedPublicImage } from "./ProtectedPublicImage";
import {
  CriteriaDetailSections,
  derivePropertyCriteriaStateFromLead,
  getCriteriaSectionTitles,
} from "./CriteriaDetailSections";
import {
  BUILDING_CATEGORY_OPTIONS,
  type BuildingCategoryType,
} from "./PropertyCriteriaAccordionForm";
import { DashedAccordionDivider, ReadOnlyEntityTags } from "./EntityTagPickers";
import { automationSettingsService } from "../services/automationSettingsService";
import {
  buildSyncedTitleAndDescription,
} from "../utils/titleAutomationEngine";
import {
  DescriptionAutomationRule,
  DescriptionPatternConfig,
  normalizeDescriptionAutomationRule,
} from "../core/automation/typ_title-automation";
import {
  getDescriptionSectionLayout,
  hasCustomDescriptionRows,
} from "../utils/descriptionLayoutUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { sanitizeExternalHttpUrl } from "../utils/urlUtils";

export interface PropertyDetailViewProps {
  lead: Lead;
  isPublicShared?: boolean; // When true: STRICTLY HIDES all owner details!
  contacts?: Contact[];
  allContacts?: Contact[];
  staffMembers?: StaffMember[];
  allProperties?: Lead[];
  onOpenEditForm?: () => void;
  showTopNavbar?: boolean;
  onDelete?: () => void;
  onAddActivity?: () => void;
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onRefreshPublicProperty?: () => void;
  submenuLeftContent?: React.ReactNode;
}

interface NavSection {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const NAV_SECTIONS: NavSection[] = [
  { id: "agent", label: "Agent", icon: UserCheck },
  { id: "pret-conditii", label: "Preț și condiții", icon: BadgePercent },
  { id: "introducere", label: "Introducere", icon: FileText },
  { id: "apartament", label: "Informații apartament", icon: Home },
  { id: "bloc", label: "Informații bloc", icon: Building2 },
  { id: "imprejurimi", label: "Informații cartier", icon: Compass },
  { id: "transport", label: "Informații transport", icon: Bus },
  { id: "alte-informatii", label: "Alte informații", icon: FileText },
  { id: "photos", label: "Galerie media", icon: Camera },
  { id: "similare", label: "Proprietăți similare", icon: Sparkles },
];


interface AttributeRowProps {
  label: string;
  value: React.ReactNode;
  copyValue?: string;
  isLast?: boolean;
  isEditing?: boolean;
  editValue?: string;
  onEditChange?: (val: string) => void;
  multiline?: boolean;
  options?: string[];
  isPublicShared?: boolean;
}

const AttributeRow: React.FC<AttributeRowProps> = ({ 
  label, 
  value, 
  copyValue,
  isEditing = false,
  editValue,
  onEditChange,
  multiline = false,
  options,
  isPublicShared = false
}) => {
  const [copied, setCopied] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const textToCopy = copyValue || (typeof value === "string" ? value : "");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const rawEdit = editValue ?? (typeof value === "string" ? value : "");
  const displayStr = typeof value === "string" ? value : "";
  const useMultiline = multiline || rawEdit.length > 52 || displayStr.length > 52;

  let matchedValue = rawEdit;
  if (options && options.length > 0) {
    const found = options.find(opt => opt.toLowerCase() === rawEdit.toLowerCase());
    if (found) {
      matchedValue = found;
    } else {
      const partial = options.find(opt => 
        rawEdit.toLowerCase().includes(opt.toLowerCase()) || 
        opt.toLowerCase().replace(/[ăâ]/g, "a").includes(rawEdit.toLowerCase().replace(/[ăâ]/g, "a"))
      );
      matchedValue = partial || options[0];
    }
  }

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!textToCopy) return;
    const copiedOk = await copyTextToClipboard(textToCopy);
    if (!copiedOk) {
      toast.error(`Nu s-a putut copia: ${label}`);
      return;
    }
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
    toast.success(`Copiat: ${label}`);
  };

  const activeFocus = isEditing && isFocused;
  const focusBoxClasses = activeFocus
    ? "!bg-amber-50/35 !border-[#BE9662] ring-2 ring-[#BE9662]/15 text-[#051D35]"
    : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900";

  return (
    <div className="group/row relative flex flex-col min-w-0 font-sans">
      {/* Classic Label Above */}
      <label
        onClick={() => {
          if (!isEditing) return;
          if (options && options.length > 0) selectRef.current?.focus();
          else if (useMultiline) textareaRef.current?.focus();
          else inputRef.current?.focus();
        }}
        className={`flex items-center gap-2 px-2 text-[12px] leading-4 ${
          isPublicShared && !isEditing ? "mb-[8px]" : "mb-1"
        } font-semibold text-[#051D35] transition-colors select-none ${
          isEditing ? "cursor-pointer" : ""
        }`}
      >
        <span className="truncate">{label}</span>
      </label>

      {/* Reserved Information / Input Slot Below (exact matching geometry -> 0px layout shift) */}
      {isEditing ? (
        options && options.length > 0 ? (
          <div className="relative w-full h-9">
            <select
              ref={selectRef}
              value={matchedValue}
              onChange={(e) => onEditChange?.(e.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              className={`w-full !h-9 !pl-2 !pr-7 !py-0 rounded-md border text-[12px] leading-5 font-sans font-normal outline-none shadow-none cursor-pointer appearance-none transition-all ${focusBoxClasses}`}
            >
              {options.map((opt) => (
                <option key={opt} value={opt} className="bg-white text-gray-900 font-sans font-normal">
                  {opt}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
                activeFocus ? "text-[#BE9662]" : "text-gray-400"
              }`}
            />
          </div>
        ) : useMultiline ? (
          <textarea
            ref={textareaRef}
            rows={2}
            value={editValue ?? (typeof value === "string" ? value : "")}
            onChange={(e) => onEditChange?.(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") (e.target as HTMLElement).blur();
            }}
            className={`w-full !px-2 !py-2 !min-h-[56px] rounded-md border text-[12px] leading-5 font-sans font-normal outline-none shadow-none resize-y transition-all ${focusBoxClasses}`}
          />
        ) : (
          <input
            ref={inputRef}
            type="text"
            value={editValue ?? (typeof value === "string" ? value : "")}
            onChange={(e) => onEditChange?.(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLElement).blur();
            }}
            className={`w-full !h-9 !px-2 !py-0 rounded-md border text-[12px] leading-5 font-sans font-normal outline-none shadow-none transition-all ${focusBoxClasses}`}
          />
        )
      ) : (
        <div
          className={`relative w-full px-2 rounded-md border border-transparent bg-transparent text-[12px] font-normal text-gray-900 select-text leading-5 ${
            isPublicShared
              ? "h-auto py-0 whitespace-pre-wrap break-words pr-8"
              : useMultiline
                ? "min-h-[56px] py-2 whitespace-pre-wrap break-words pr-8"
                : "h-9 flex items-center pr-8"
          }`}
        >
          <span className={isPublicShared || useMultiline ? "block w-full" : "truncate block w-full"}>
            {value}
          </span>

          {textToCopy && (
            <button
              type="button"
              onClick={handleCopy}
              className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-[#051D35] hover:border-gray-300 shadow-2xs transition-all active:scale-90 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer z-10"
              title={`Copiază ${label}`}
            >
              {copied ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
            </button>
          )}
        </div>
      )}
    </div>
  );
};


interface SectionEditButtonProps {
  isEditing: boolean;
  isDirty: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  disabled?: boolean;
}

const SectionEditButton: React.FC<SectionEditButtonProps> = ({
  isEditing,
  isDirty,
  onStartEdit,
  onCancel,
  onSave,
  disabled = false
}) => {
  if (disabled) return null;

  if (!isEditing) {
    return (
      <button
        type="button"
        onClick={onStartEdit}
        className="h-8 px-3 rounded-md text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-700 hover:text-[#051D35] border border-gray-200 transition-all flex items-center gap-2 shadow-2xs cursor-pointer font-sans"
        title="Modifică datele acestei secțiuni"
      >
        <Edit3 size={11} className="text-[#BE9662]" />
        <span>Modifică</span>
      </button>
    );
  }

  if (!isDirty) {
    return (
      <button
        type="button"
        onClick={onCancel}
        className="h-8 px-3 rounded-md text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-500 hover:text-gray-800 border border-gray-300 transition-all flex items-center gap-2 shadow-2xs cursor-pointer font-sans"
        title="Renunță la editare"
      >
        <X size={11} className="text-gray-400" />
        <span>Cancel</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="h-8 px-2 rounded-md text-[11px] font-medium bg-white hover:bg-gray-100 text-gray-500 hover:text-gray-800 border border-gray-200 transition-all flex items-center gap-1 cursor-pointer font-sans"
        title="Renunță la modificări"
      >
        <X size={11} />
        <span>Cancel</span>
      </button>
      <button
        type="button"
        onClick={onSave}
        className="h-8 px-3 rounded-md text-[11px] font-semibold bg-[#051D35] hover:bg-[#0a2b4a] text-white border border-[#051D35] transition-all flex items-center gap-2 shadow-xs cursor-pointer font-sans"
        title="Salvează modificările secțiunii"
      >
        <Check size={11} className="text-[#BE9662]" />
        <span>Salvează</span>
      </button>
    </div>
  );
};

export const PropertyDetailView: React.FC<PropertyDetailViewProps> = ({
  lead,
  isPublicShared = false,
  contacts = [],
  allContacts,
  staffMembers = [],
  allProperties = [],
  showTopNavbar = false,
  onDelete,
  onAddActivity,
  onUpdateLead,
  onRefreshPublicProperty,
  submenuLeftContent
}) => {
  const { tenant, platformRootDomain } = useTenantContext();
  const syncedCriteria = useMemo(
    () =>
      derivePropertyCriteriaStateFromLead(lead, {
        contacts: allContacts || contacts,
        staffMembers,
        properties: allProperties,
      }),
    [lead, allContacts, contacts, staffMembers, allProperties]
  );
  const [internalBuildingType, setInternalBuildingType] = useState<BuildingCategoryType>(
    () => syncedCriteria.buildingType
  );
  const internalIsRent =
    lead?.transactionType === "Închiriere" ||
    lead?.extractedData?.crmData?.detaliiGenerale?.tranzactie === "Închiriere";
  const internalSectionTitles = getCriteriaSectionTitles({
    mode: "property",
    role: internalIsRent ? "Chirias" : "Cumparator",
    buildingType: internalBuildingType,
  });

  const [agencyDescriptionRule, setAgencyDescriptionRule] = useState<DescriptionAutomationRule>(() =>
    normalizeDescriptionAutomationRule(
      automationSettingsService.getCachedTitleRule(tenant?.id).descriptionLayout
    )
  );

  useEffect(() => {
    if (isPublicShared) return;
    let active = true;
    setAgencyDescriptionRule(
      normalizeDescriptionAutomationRule(
        automationSettingsService.getCachedTitleRule(tenant?.id).descriptionLayout
      )
    );
    automationSettingsService
      .fetchTitleRule(tenant?.id)
      .then((rec) => {
        if (active && rec?.titleRule?.descriptionLayout) {
          setAgencyDescriptionRule(
            normalizeDescriptionAutomationRule(rec.titleRule.descriptionLayout)
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isPublicShared, tenant?.id]);

  const effectiveDescriptionRule = useMemo<DescriptionAutomationRule>(() => {
    if (isPublicShared) {
      const attached = (lead as any)?.automationDescriptionLayout;
      if (attached) {
        return normalizeDescriptionAutomationRule(attached);
      }
    }
    return agencyDescriptionRule;
  }, [isPublicShared, lead, agencyDescriptionRule]);

  const activeDescriptionPattern: DescriptionPatternConfig = internalIsRent
    ? effectiveDescriptionRule.rent
    : effectiveDescriptionRule.sale;

  const visiblePublicNavSections: NavSection[] = useMemo(() => {
    const base = NAV_SECTIONS.map((sect) =>
      sect.id === "apartament"
        ? { ...sect, label: internalSectionTitles.imobilTitle }
        : sect
    );
    if (!internalIsRent) {
      return [
        base[0],
        { id: "intermediere", label: "Informații intermediere", icon: Briefcase },
        ...base.slice(1),
      ];
    }
    return base;
  }, [internalSectionTitles.imobilTitle, internalIsRent]);

  const internalNavSections: NavSection[] = useMemo(() => {
    const baseHead: NavSection[] = [
      { id: "sec-persoana", label: internalSectionTitles.persoanaTitle, icon: User },
      { id: "sec-agent", label: internalSectionTitles.agentTitle, icon: UserCheck },
    ];
    const domainSections: NavSection[] = internalIsRent
      ? [{ id: "sec-chirias-dorit", label: "Profil chiriaș", icon: UserCheck }]
      : [
          { id: "sec-intermediere", label: "Informații intermediere", icon: Briefcase },
          { id: "sec-situatie-acte", label: "Situație acte", icon: FileCheck2 },
          { id: "sec-cumparator-dorit", label: "Profil cumpărător", icon: UserCheck },
        ];
    return [
      ...baseHead,
      ...domainSections,
      { id: "sec-pret-conditii", label: "Preț și condiții", icon: BadgePercent },
      { id: "sec-introducere", label: "Introducere", icon: FileText },
      { id: "sec-imobil", label: internalSectionTitles.imobilTitle, icon: Home },
      { id: "sec-bloc", label: internalSectionTitles.blocTitle, icon: Building2 },
      { id: "sec-imprejurimi", label: internalSectionTitles.imprejurimiTitle, icon: Compass },
      { id: "sec-transport", label: internalSectionTitles.transportTitle, icon: Bus },
      { id: "sec-alte-informatii", label: "Alte informații", icon: FileText },
      { id: "sec-imagini", label: "Galerie media", icon: Camera },
    ];
  }, [
    internalIsRent,
    internalSectionTitles.persoanaTitle,
    internalSectionTitles.agentTitle,
    internalSectionTitles.imobilTitle,
    internalSectionTitles.blocTitle,
    internalSectionTitles.imprejurimiTitle,
    internalSectionTitles.transportTitle,
  ]);

  const [activeSection, setActiveSection] = useState<string>(
    isPublicShared ? (visiblePublicNavSections[0]?.id || "agent") : "sec-persoana"
  );
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const publicShareUrl =
    lead?.propertyId || lead?.id
      ? getPublicShareUrl(lead, {
          agencySubdomain: tenant?.subdomain,
          rootDomain: platformRootDomain,
        })
      : "";
  
  // Ensure default active tab is always the first in jump links on mount or property change
  useEffect(() => {
    setInternalBuildingType(derivePropertyCriteriaStateFromLead(lead).buildingType);
    setActiveSection(
      isPublicShared
        ? (visiblePublicNavSections[0]?.id || "agent")
        : (internalNavSections[0]?.id || "sec-persoana")
    );
    if (isPublicShared) {
      window.scrollTo(0, 0);
    } else {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
      if (lead?.propertyId || lead?.id) {
        void publishPublicShareSnapshot(lead, { tenantId: tenant?.id });
      }
    }
  }, [lead?.id, lead?.propertyId, isPublicShared, tenant?.id]);
  
  const [copiedOwnerPhone, setCopiedOwnerPhone] = useState<boolean>(false);
  const [showBackToTop, setShowBackToTop] = useState<boolean>(false);
  
  // Lightbox Modal state
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number>(0);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const isManualScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<any>(null);

  const getScrollContainer = (node: HTMLElement | null): HTMLElement | Window => {
    if (mainScrollRef.current) return mainScrollRef.current;
    let parent = node?.parentElement;
    while (parent) {
      const style = window.getComputedStyle(parent);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        return parent;
      }
      parent = parent.parentElement;
    }
    return window;
  };

  // Track active jump link section on scroll
  useEffect(() => {
    const handleScroll = () => {
      // Don't override active tab during programmatic smooth scroll
      if (isManualScrollingRef.current) return;

      if (isPublicShared) {
        const scrollY = window.pageYOffset || document.documentElement.scrollTop || window.scrollY || 0;
        setShowBackToTop(scrollY > 200);

        // Window scroll check for public shared view
        const isAtBottom = window.innerHeight + scrollY >= document.documentElement.scrollHeight - 60;
        if (isAtBottom && visiblePublicNavSections.length > 0) {
          setActiveSection(visiblePublicNavSections[visiblePublicNavSections.length - 1].id);
          return;
        }

        if (scrollY <= 80) {
          setActiveSection(visiblePublicNavSections[0]?.id || "photos");
          return;
        }

        // Trigger line: 104px below viewport top (accounting for 88px fixed headers + 16px padding)
        const triggerLine = 104;
        let currentSectionId = visiblePublicNavSections[0]?.id || "photos";
        for (const sect of visiblePublicNavSections) {
          const el = document.getElementById(sect.id);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= triggerLine + 10) {
              currentSectionId = sect.id;
            }
          }
        }

        setActiveSection(currentSectionId);
        return;
      }

      const scrollContainer = mainScrollRef.current;
      if (!scrollContainer) return;

      // Check if user is scrolled to the absolute bottom of the container
      const isAtBottom = scrollContainer.scrollTop + scrollContainer.clientHeight >= scrollContainer.scrollHeight - 40;
      if (isAtBottom && internalNavSections.length > 0) {
        setActiveSection(internalNavSections[internalNavSections.length - 1].id);
        return;
      }

      // If at or near the top of the container, force the first jump link tab
      if (scrollContainer.scrollTop <= 40 && internalNavSections.length > 0) {
        setActiveSection(internalNavSections[0].id);
        return;
      }

      const containerTop = scrollContainer.getBoundingClientRect().top;
      // Trigger line: 70px below the top of the visible content area
      const triggerLine = containerTop + 70;

      // Find the last section whose top has reached or passed the trigger line
      let currentSectionId = internalNavSections[0]?.id || "sec-introducere";
      for (const sect of internalNavSections) {
        const el = document.getElementById(sect.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= triggerLine) {
            currentSectionId = sect.id;
          }
        }
      }

      setActiveSection(currentSectionId);
    };

    if (isPublicShared) {
      window.addEventListener("scroll", handleScroll, { passive: true });
      return () => {
        window.removeEventListener("scroll", handleScroll);
        if (scrollTimeoutRef.current) {
          clearTimeout(scrollTimeoutRef.current);
        }
      };
    } else {
      const scrollContainer = mainScrollRef.current;
      if (!scrollContainer) return;
      scrollContainer.addEventListener("scroll", handleScroll, { passive: true });

      return () => {
        scrollContainer.removeEventListener("scroll", handleScroll);
        if (scrollTimeoutRef.current) {
          clearTimeout(scrollTimeoutRef.current);
        }
      };
    }
  }, [isPublicShared, internalNavSections, visiblePublicNavSections]);

  const scrollToSection = (sectionId: string) => {
    // Immediately set active section and lock it to prevent scroll bounceback
    setActiveSection(sectionId);
    isManualScrollingRef.current = true;
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      isManualScrollingRef.current = false;
    }, 850);

    if (sectionId === "photos" || (!isPublicShared && sectionId === "sec-introducere")) {
      if (isPublicShared) {
        window.scrollTo({
          top: 0,
          behavior: "smooth"
        });
      } else {
        const scrollContainer = mainScrollRef.current;
        if (scrollContainer instanceof HTMLElement) {
          scrollContainer.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
      return;
    }

    const el = document.getElementById(sectionId);
    if (!el) return;

    if (isPublicShared) {
      // 88px fixed header (48px navbar + 40px jump links) + 16px padding = 104px
      const topOffset = 104;
      const currentScroll = window.pageYOffset || document.documentElement.scrollTop || window.scrollY || 0;
      const targetTop = el.getBoundingClientRect().top + currentScroll - topOffset;

      window.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth"
      });
      return;
    }

    const scrollContainer = mainScrollRef.current || getScrollContainer(el);

    if (scrollContainer instanceof HTMLElement) {
      const containerRect = scrollContainer.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop = scrollContainer.scrollTop + (elRect.top - containerRect.top) - 16;
      
      scrollContainer.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth"
      });
    } else {
      const elRect = el.getBoundingClientRect().top;
      const bodyRect = document.body.getBoundingClientRect().top;
      window.scrollTo({
        top: Math.max(0, elRect - bodyRect - 16),
        behavior: "smooth"
      });
    }
  };

  const handleNativeShare = async () => {
    if (!isPublicShared) {
      void publishPublicShareSnapshot(lead, { tenantId: tenant?.id, force: true });
    }
    const currentUrl = publicShareUrl || window.location.href;
    const shareData = {
      title: displayTitle,
      text: `${displayTitle} • ${formattedPrice} • brokr.`,
      url: currentUrl
    };

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") {
          return;
        }
        console.warn("navigator.share failed, fallback to copy:", err);
      }
    }

    const copiedOk = await copyTextToClipboard(currentUrl);
    if (copiedOk) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
      toast.success("Linkul public al proprietății a fost copiat în clipboard!");
    } else {
      toast.error("Vă rugăm să copiați linkul manual.");
    }
  };

  const handleCopyLink = async () => {
    if (!isPublicShared) {
      void publishPublicShareSnapshot(lead, { tenantId: tenant?.id, force: true });
    }
    const currentUrl = publicShareUrl || window.location.href;
    const copiedOk = await copyTextToClipboard(currentUrl);
    if (copiedOk) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
      toast.success("Linkul public al proprietății a fost copiat!");
    } else {
      toast.error("Vă rugăm să copiați linkul manual.");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyOwnerPhone = async () => {
    if (!lead.ownerPhone) return;
    const copiedOk = await copyTextToClipboard(lead.ownerPhone);
    if (copiedOk) {
      setCopiedOwnerPhone(true);
      setTimeout(() => setCopiedOwnerPhone(false), 2000);
      toast.success("Telefonul proprietarului a fost copiat!");
    } else {
      toast.error("Nu s-a putut copia telefonul.");
    }
  };

  // Base clean proxy URLs come from shared imageUtils; per-slot thumbnails append ?w=...

  // Compile full image list with clean proxy URLs, respecting explicit user-saved `lead.images` order first
  const allImages = useMemo(() => {
    const images: string[] = [];
    const seenIds = new Set<string>();
    const addClean = (raw: string | undefined | null) => {
      if (!raw || typeof raw !== "string") return;
      const trimmed = raw.trim();
      if (!trimmed) return;
      const identity = getImageIdentityKey(trimmed) || trimmed;
      if (seenIds.has(identity)) return;
      const clean = getCleanDisplayImageUrl(trimmed);
      if (clean) {
        seenIds.add(identity);
        images.push(clean);
      }
    };

    const hasExplicitImagesArray = Array.isArray((lead as any)?.images);
    const coverStr = typeof lead?.coverImage === "string" ? lead.coverImage.trim() : "";

    // Explicit empty gallery after user deleted all photos
    if (hasExplicitImagesArray && (lead as any).images.length === 0 && !coverStr) {
      return [];
    }

    if (hasExplicitImagesArray && (lead as any).images.length > 0) {
      const explicitIds = new Set(
        (lead as any).images
          .map((item: any) => {
            const url = typeof item === "string" ? item : item?.original;
            return getImageIdentityKey(url);
          })
          .filter(Boolean)
      );
      // Only prepend coverImage if it isn't already part of the explicitly ordered images array
      if (coverStr && !explicitIds.has(getImageIdentityKey(coverStr))) {
        addClean(coverStr);
      }
      (lead as any).images.forEach((item: any) => {
        const url = typeof item === "string" ? item : item?.original;
        addClean(url);
      });
    } else if (coverStr) {
      addClean(coverStr);
    }

    const crmImagini = lead?.extractedData?.crmData?.imagini;
    if (crmImagini) {
      const categories = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;
      categories.forEach(cat => {
        const list = crmImagini[cat];
        if (Array.isArray(list)) {
          list.forEach(item => {
            const url = typeof item === "string" ? item : item?.original;
            addClean(url);
          });
        }
      });
    }
    return images;
  }, [lead]);

  const crmData = lead?.extractedData?.crmData;
  const isRent = lead?.transactionType === "Închiriere" || crmData?.detaliiGenerale?.tranzactie === "Închiriere";
  const displayTitle = isPublicShared
    ? resolvePublicDisplayTitle(lead, "Proprietate Rezidențială")
    : (lead?.title || crmData?.descriere?.titlu || "Proprietate Rezidențială");
  const internalCode = lead?.propertyId || (lead?.id ? `P${lead.id.slice(0, 4)}` : "P41");
  const exactId = lead?.propertyId || (lead?.id ? (lead.id.length > 8 ? lead.id.slice(-6).toUpperCase() : lead.id) : internalCode);

  // Sync document title with property title
  useEffect(() => {
    if (displayTitle) {
      document.title = `${displayTitle} • brokr.`;
    }
  }, [displayTitle]);

  // Address card values: Oras, Sector, Zona, Strada
  const addressDetails = useMemo(() => {
    const loc = crmData?.detaliiGenerale?.localizare;
    const rawZone = Array.isArray(loc?.zona) ? loc.zona.join(", ") : (loc?.zona || lead?.zone || "");
    
    let sector = "";
    const searchString = `${rawZone} ${loc?.strada || ""} ${lead?.title || ""}`.toLowerCase();
    const sectorMatch = searchString.match(/sector\s*([1-6])/i) || searchString.match(/s([1-6])\b/i);
    if (sectorMatch) {
      sector = `Sector ${sectorMatch[1]}`;
    } else if (rawZone.toLowerCase().includes("nord") || rawZone.toLowerCase().includes("aviatiei") || rawZone.toLowerCase().includes("floreasca") || rawZone.toLowerCase().includes("baneasa")) {
      sector = "Sector 1";
    } else if (rawZone.toLowerCase().includes("teclu") || rawZone.toLowerCase().includes("titan") || rawZone.toLowerCase().includes("dristor") || rawZone.toLowerCase().includes("pallady")) {
      sector = "Sector 3";
    } else if (rawZone.toLowerCase().includes("pipera")) {
      sector = "Ilfov / Nord";
    } else {
      sector = "Sector 1 / Central";
    }

    const oras = loc?.oras || "București";
    const zona = rawZone || "Aviației / Nord";
    const strada = loc?.strada || "Str. Șoseaua Pipera / Zonă rezidențială";

    return {
      oras,
      sector,
      zona,
      strada,
      fullSummary: `${strada}, ${zona}, ${sector}, ${oras}`
    };
  }, [crmData, lead]);

  // Normalized price parts: amount, symbol '€' (strictly replacing any 'EUR', 'euro'), and rent flag
  const priceParts = useMemo(() => {
    const normalizeCandidate = (val: unknown): string => {
      if (val === null || val === undefined) return "";
      const s = String(val).trim();
      if (!s || s === "-" || s.toUpperCase() === "N/A") return "";
      return s;
    };

    const topLevelPrice = normalizeCandidate(lead?.price);
    const crmPrice = normalizeCandidate(crmData?.pret?.detalii?.pret);
    const rawStr = topLevelPrice || crmPrice || (isRent ? "775" : "145.000");

    // Strip out currency words & suffixes to keep pure formatted number
    let numOnly = rawStr
      .replace(/\s*(?:EUR|eur|euro|Euro|lei|RON|ron|€|\/.*|pe\s+lun[aă])/gi, "")
      .trim();

    if (!numOnly) {
      numOnly = isRent ? "775" : "145.000";
    }

    return {
      amount: numOnly,
      symbol: "€",
      isRent: isRent,
      fullText: `${numOnly} €${isRent ? " / lună" : ""}`
    };
  }, [crmData, lead, isRent]);

  const formattedPrice = priceParts.fullText;

  // Characteristics derived with intelligent fallbacks from crmData or lead text
  const rawDescText = `${crmData?.descriere?.continut || ""} ${(lead as any)?.description || ""} ${lead?.title || ""} ${lead?.notes || ""}`;

  const suprafataUtilaRaw = crmData?.caracteristici?.suprafete?.utila 
    || (lead as any)?.surface 
    || (lead as any)?.suprafata 
    || (lead as any)?.area;
  let suprafataFromText = "";
  if (!suprafataUtilaRaw) {
    const m = rawDescText.match(/(\d+)\s*(?:mp|m2|mp\b)/i);
    if (m) suprafataFromText = m[1];
  }
  const suprafataUtila = suprafataUtilaRaw 
    ? (String(suprafataUtilaRaw).includes("mp") ? String(suprafataUtilaRaw) : `${suprafataUtilaRaw} mp`) 
    : (suprafataFromText ? `${suprafataFromText} mp` : "-");

  let compFromText = "";
  const leadCompRaw = crmData?.caracteristici?.detalii?.compartimentare 
    || (lead as any)?.compartimentare 
    || (lead as any)?.partitioning;
  if (!leadCompRaw) {
    const textLower = rawDescText.toLowerCase();
    if (textLower.includes("semidecomandat")) compFromText = "Semidecomandat";
    else if (textLower.includes("decomandat")) compFromText = "Decomandat";
    else if (textLower.includes("nedecomandat")) compFromText = "Nedecomandat";
    else if (textLower.includes("circular")) compFromText = "Circular";
    else if (textLower.includes("open space") || textLower.includes("openspace")) compFromText = "Open space";
  }
  const compartimentare = leadCompRaw || compFromText || "Decomandat";

  let etajFromText = "";
  const leadEtajRaw = crmData?.caracteristici?.detalii?.etaj 
    || (lead as any)?.floor 
    || (lead as any)?.etaj;
  if (!leadEtajRaw) {
    const m = rawDescText.match(/etaj(?:ul)?\s*(\d+)(?:\s*(?:\/|din|\s)\s*(\d+))?/i) 
      || rawDescText.match(/et\.?\s*(\d+)/i)
      || rawDescText.match(/\betaj\s*(\d+)\b/i);
    if (m) etajFromText = m[2] ? `${m[1]} / ${m[2]}` : `${m[1]}`;
  }
  const etajVal = leadEtajRaw || etajFromText;
  const totalEtaje = (crmData?.caracteristici?.detalii as any)?.totalEtaje 
    || crmData?.caracteristici?.alteDetalii?.niveluriConstructie
    || (lead as any)?.totalEtaje
    || (lead as any)?.totalFloors;
  const etaj = etajVal 
    ? (totalEtaje && !String(etajVal).includes(String(totalEtaje)) ? `${etajVal} / ${totalEtaje}` : String(etajVal))
    : "-";

  let anFromText = "";
  const leadAnRaw = crmData?.caracteristici?.alteDetalii?.anConstructie 
    || (lead as any)?.year 
    || (lead as any)?.an 
    || (lead as any)?.anConstructie 
    || (lead as any)?.constructionYear;
  if (!leadAnRaw) {
    const m = rawDescText.match(/(?:anul?|construit|bloc)\s*(?:în|in)?\s*(19\d{2}|20\d{2})/i) 
      || rawDescText.match(/\b(19\d{2}|20[0-2]\d)\b/);
    if (m) anFromText = m[1];
  }
  const anConstructie = leadAnRaw || anFromText || "-";

  let camereFromText = "";
  const leadCamereRaw = crmData?.caracteristici?.detalii?.camere 
    || (lead as any)?.rooms 
    || (lead as any)?.camere 
    || (lead as any)?.bedrooms;
  if (!leadCamereRaw) {
    const m = rawDescText.match(/(\d+)\s*camere/i);
    if (m) camereFromText = m[1];
    else if (rawDescText.toLowerCase().includes("garsonieră") || rawDescText.toLowerCase().includes("studio")) camereFromText = "1";
  }
  const camere = leadCamereRaw || camereFromText || "-";

  let baiFromText = "";
  const leadBaiRaw = crmData?.caracteristici?.detalii?.bai 
    || (lead as any)?.bathrooms 
    || (lead as any)?.bai;
  if (!leadBaiRaw) {
    const m = rawDescText.match(/(\d+)\s*b[aă]i/i);
    if (m) baiFromText = m[1];
  }
  const bai = leadBaiRaw || baiFromText || "-";

  let balcoaneFromText = "";
  const leadBalcoaneRaw = crmData?.caracteristici?.suprafete?.balcoane 
    || (crmData?.caracteristici?.detalii as any)?.balcoane 
    || (lead as any)?.balconies 
    || (lead as any)?.balcoane;
  if (!leadBalcoaneRaw) {
    const m = rawDescText.match(/(\d+)\s*balco?ane?/i);
    if (m) balcoaneFromText = m[1];
  }
  const balcoaneRaw = leadBalcoaneRaw || balcoaneFromText;
  const balcoane = balcoaneRaw ? String(balcoaneRaw) : "-";

  const cfGeneral = (lead.criteriiFormular || {}) as any;
  const leadStareRaw =
    cfGeneral?.stareInterior ||
    (lead as any)?.stareInterior ||
    (crmData?.caracteristici?.alteDetalii as any)?.stareInterior ||
    ((crmData?.utilitati?.finisaje?.stare && crmData.utilitati.finisaje.stare.length > 0)
      ? (Array.isArray(crmData.utilitati.finisaje.stare) ? crmData.utilitati.finisaje.stare.join(", ") : String(crmData.utilitati.finisaje.stare))
      : (crmData?.caracteristici?.alteDetalii?.stadiuConstructie || (lead as any)?.stare || (lead as any)?.condition));
  const stareInterior = leadStareRaw || "Buna";

  const dotariCrmGeneral = (crmData as any)?.dotari || (crmData?.utilitati as any)?.dotari || {};
  const rawCategorieGeneral = String(
    cfGeneral?.buildingType ||
      lead.buildingType ||
      crmData?.detaliiGenerale?.categoria ||
      lead.categoria ||
      "Apartament"
  ).trim();
  const categorieGeneral =
    rawCategorieGeneral === "Casa/Vila"
      ? "Casă / Vilă"
      : rawCategorieGeneral === "Spatiu Comercial"
        ? "Spațiu Comercial"
        : rawCategorieGeneral || "Apartament";
  const camereGeneral =
    (Array.isArray(cfGeneral?.selectedRooms) && cfGeneral.selectedRooms.length > 0
      ? cfGeneral.selectedRooms.join(", ")
      : "") || String(camere);
  const baiGeneral =
    (Array.isArray(cfGeneral?.selectedBaths) && cfGeneral.selectedBaths.length > 0
      ? cfGeneral.selectedBaths.join(", ")
      : "") ||
    (lead as any)?.baths ||
    String(bai);
  const etajApartamentGeneral =
    (Array.isArray(cfGeneral?.selectedFloors) && cfGeneral.selectedFloors.length > 0
      ? cfGeneral.selectedFloors.join(", ")
      : "") || (etajVal ? String(etajVal) : "-");
  const etajeTotalBlocGeneral =
    (cfGeneral?.totalFloors ? String(cfGeneral.totalFloors) : "") ||
    (totalEtaje ? String(totalEtaje) : "-");
  const mobilareGeneral =
    cfGeneral?.mobilare ||
    (lead as any)?.mobilare ||
    (Array.isArray(dotariCrmGeneral?.mobilat)
      ? dotariCrmGeneral.mobilat.join(", ")
      : dotariCrmGeneral?.mobilat) ||
    "-";
  const utilareGeneral =
    cfGeneral?.utilare || (lead as any)?.utilare || dotariCrmGeneral?.utilare || "-";
  const sistemIncalzireGeneral =
    cfGeneral?.sistemIncalzire ||
    (lead as any)?.sursaIncalzire ||
    (Array.isArray(crmData?.utilitati?.sistemIncalzire)
      ? crmData.utilitati.sistemIncalzire.join(", ")
      : crmData?.utilitati?.sistemIncalzire) ||
    "-";
  const metodaIncalzireGeneral =
    cfGeneral?.metodaIncalzire ||
    (lead as any)?.modIncalzire ||
    (crmData?.utilitati as any)?.metodaIncalzire ||
    "-";
  const rawSuprafataConstruita = String(
    cfGeneral?.suprafataConstruitaMin ||
      (lead as any)?.suprafataConstruitaMin ||
      crmData?.caracteristici?.suprafete?.construita ||
      ""
  ).trim();
  const suprafataConstruitaGeneral = rawSuprafataConstruita
    ? /mp/i.test(rawSuprafataConstruita)
      ? rawSuprafataConstruita
      : `${rawSuprafataConstruita} mp`
    : "-";
  const tipParcareGeneral =
    cfGeneral?.tipParcare || (lead as any)?.tipParcare || dotariCrmGeneral?.tipParcare || "-";
  const numarLocuriParcareGeneral =
    cfGeneral?.numarLocuriParcare ||
    (lead as any)?.numarLocuriParcare ||
    dotariCrmGeneral?.numarLocuriParcare ||
    "-";
  const zonaGeneral =
    (Array.isArray(cfGeneral?.zoneList) && cfGeneral.zoneList.length > 0
      ? cfGeneral.zoneList.join(", ")
      : Array.isArray(lead.zoneList) && lead.zoneList.length > 0
        ? lead.zoneList.join(", ")
        : lead.zone && lead.zone !== "București"
          ? lead.zone
          : addressDetails.zona !== "Nespecificat"
            ? addressDetails.zona
            : lead.zone || "-") || "-";
  const liftGeneral =
    cfGeneral?.lift ||
    (lead as any)?.lift ||
    (crmData?.caracteristici?.alteDetalii as any)?.lift ||
    "-";
  const gradinaGeneral =
    cfGeneral?.gradina ||
    (lead as any)?.gradina ||
    (crmData?.caracteristici?.alteDetalii as any)?.gradina ||
    "-";
  const balcoaneTeraseGeneral =
    (Array.isArray(cfGeneral?.balcoaneTeraseLogii) && cfGeneral.balcoaneTeraseLogii.length > 0
      ? cfGeneral.balcoaneTeraseLogii.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.balcoaneTeraseLogii) && (lead as any).balcoaneTeraseLogii.length > 0
      ? (lead as any).balcoaneTeraseLogii.join(", ")
      : "") ||
    balcoane;
  const utilitatiGeneral =
    (Array.isArray(cfGeneral?.utilitati) && cfGeneral.utilitati.length > 0
      ? cfGeneral.utilitati.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.utilitati) && (lead as any).utilitati.length > 0
      ? (lead as any).utilitati.join(", ")
      : "") ||
    (Array.isArray(crmData?.utilitati?.general) && crmData.utilitati.general.length > 0
      ? crmData.utilitati.general.join(", ")
      : Array.isArray((crmData?.utilitati as any)?.generale) && (crmData?.utilitati as any).generale.length > 0
        ? (crmData?.utilitati as any).generale.join(", ")
        : "") ||
    "-";
  const serviciiImobilGeneral =
    (Array.isArray(cfGeneral?.serviciiImobil) && cfGeneral.serviciiImobil.length > 0
      ? cfGeneral.serviciiImobil.join(", ")
      : "") ||
    (Array.isArray((lead as any)?.serviciiImobil) && (lead as any).serviciiImobil.length > 0
      ? (lead as any).serviciiImobil.join(", ")
      : "") ||
    (Array.isArray(dotariCrmGeneral?.serviciiImobil) && dotariCrmGeneral.serviciiImobil.length > 0
      ? dotariCrmGeneral.serviciiImobil.join(", ")
      : "") ||
    "-";


  // Default agency commission per user rules:
  // - Sale: 0%
  // - Rent: 50%+TVA
  const defaultCommission = isRent ? "50%+TVA" : "0%";

  // Natural summary generated from crawler data:
  // Includes all configurare section data (suprafață utilă, compartimentare, etaj, an construcție, camere, băi, balcon, stare)
  // and area where property is found, composed in an easy to read expression strictly <= 512 characters.
  const summaryDescription = useMemo(() => {
    const saved = (lead as any)?.extractedData?.presentationSections?.introducere?.summary;
    if (saved && typeof saved === "string" && saved.trim().length > 0) {
      return saved.trim();
    }
    const editedDesc =
      (lead as any)?.extractedData?.descriptionManuallyEdited === true
        ? resolvePublicDisplayDescription(lead, "")
        : "";
    if (editedDesc) {
      return editedDesc;
    }

    const camereStr = camere && camere !== "-" ? `${camere} camere` : "";
    const suprafataStr = suprafataUtila && suprafataUtila !== "-" ? `${suprafataUtila.replace(/mp/i, "").trim()} mp utili` : "";
    const compStr = compartimentare && compartimentare !== "-" ? compartimentare.toLowerCase() : "decomandat";
    
    let etajStr = "";
    if (etaj && etaj !== "-") {
      const e = etaj.trim();
      etajStr = e.toLowerCase().startsWith("etaj") || e.toLowerCase() === "parter" || e.toLowerCase() === "demisol"
        ? `la ${e.toLowerCase()}`
        : `la etajul ${e}`;
    }

    const anStr = anConstructie && anConstructie !== "-" && anConstructie !== "după 2000"
      ? `într-un bloc din ${anConstructie}`
      : "";

    const stareStr = stareInterior && stareInterior !== "-"
      ? `în stare ${stareInterior.toLowerCase()}`
      : "în stare bună";

    const baiStr = bai && bai !== "-" && bai !== "0"
      ? (parseInt(bai) > 1 ? `${bai} băi` : "o baie")
      : "";

    let balconStr = "";
    if (balcoane && balcoane !== "-" && balcoane !== "0") {
      balconStr = parseInt(balcoane) > 1 ? `${balcoane} balcoane` : "balcon";
    }

    const zonaLoc = addressDetails.zona && addressDetails.zona !== "Nespecificat"
      ? `în zona ${addressDetails.zona}`
      : "într-o zonă accesibilă";

    const mainSpecsList = [camereStr, suprafataStr].filter(Boolean);
    const mainSpecsText = mainSpecsList.length > 0 ? mainSpecsList.join(", ") : "spațiu generos";

    let sentence1 = `Apartament cu ${mainSpecsText}, compartimentat ${compStr}${etajStr ? `, situat ${etajStr}` : ""}${anStr ? ` ${anStr}` : ""}, ${stareStr}.`;
    
    const extraFeatures = [baiStr, balconStr].filter(Boolean).join(" și ");
    let sentence2 = extraFeatures
      ? `Locuința dispune de ${extraFeatures}, fiind excelent poziționată ${zonaLoc}, aproape de transport și facilități urbane.`
      : `Locuința este excelent poziționată ${zonaLoc}, oferind confort deosebit și acces facil către toate punctele de interes.`;

    let fullSummary = `${sentence1} ${sentence2}`.trim();

    if (fullSummary.length > 512) {
      fullSummary = fullSummary.substring(0, 508).replace(/\s+[^\s]*$/, "") + "...";
    }

    return fullSummary;
  }, [
    (lead as any)?.extractedData?.presentationSections?.introducere?.summary,
    camere,
    suprafataUtila,
    compartimentare,
    etaj,
    anConstructie,
    stareInterior,
    bai,
    balcoane,
    addressDetails.zona
  ]);

  const publicSharedDescription = useMemo(
    () => resolvePublicDisplayDescription(lead, summaryDescription),
    [lead, summaryDescription]
  );

  // Section Data with persistence fallback from Firestore (extractedData.presentationSections)
  const initialPresentationSections = useMemo<Record<string, Record<string, string>>>(() => {
    const saved = (lead as any)?.extractedData?.presentationSections || {};
    const pretDetalii = (crmData?.pret?.detalii || {}) as Record<string, any>;
    const savedPretCond = (saved.pret_conditii || {}) as Record<string, string | undefined>;
    const pickNonEmpty = (...candidates: Array<unknown>): string => {
      for (const candidate of candidates) {
        if (candidate !== undefined && candidate !== null) {
          const str = String(candidate).trim();
          if (str && str !== "-" && str.toUpperCase() !== "N/A") return str;
        }
      }
      return "";
    };

    const resolvedTva =
      savedPretCond["TVA"] ??
      saved.tranzactie?.["TVA"] ??
      (pickNonEmpty(pretDetalii?.tva, cfGeneral?.tva) || "Scutit de TVA / conform legislației în vigoare");
    const resolvedSituatieJuridica =
      savedPretCond["Situație juridică"] ??
      saved.acte?.["Situație juridică"] ??
      (pickNonEmpty(cfGeneral?.situatieJuridica) || "Fara probleme");
    const resolvedDisponibilitate =
      savedPretCond["Disponibilitate"] ??
      saved.acte?.["Disponibilitate"] ??
      (pickNonEmpty(cfGeneral?.disponibilitate, pretDetalii?.disponibilitate) || "Imediată");
    const resolvedFinantare =
      savedPretCond["Finanțare"] ??
      saved.acte?.["Finanțare"] ??
      (pickNonEmpty(cfGeneral?.modalitateAchizitie) || "Credit bancar / fonduri proprii");
    const resolvedAvans =
      savedPretCond["Avans"] ??
      saved.acte?.["Avans"] ??
      (pickNonEmpty(pretDetalii?.avans, cfGeneral?.avans) || "1 luna");
    const resolvedGarantie =
      savedPretCond["Garanție"] ??
      saved.acte?.["Garanție"] ??
      (pickNonEmpty(pretDetalii?.garantie, cfGeneral?.garantie) || "1 luna");
    const resolvedComision =
      savedPretCond["Comision"] ??
      saved.tranzactie?.["Comision"] ??
      (pickNonEmpty(pretDetalii?.comision, cfGeneral?.comision) || defaultCommission);

    const resolvedIntroTitle =
      resolvePublicDisplayTitle(lead, "") ||
      ((lead as any)?.extractedData?.titleManuallyEdited
        ? lead?.title || crmData?.descriere?.titlu || saved.introducere?.titlu || displayTitle
        : crmData?.descriere?.titlu || lead?.title || saved.introducere?.titlu || displayTitle);
    const resolvedIntroSummary =
      saved.introducere?.summary !== undefined && (lead as any)?.extractedData?.descriptionManuallyEdited
        ? String(saved.introducere.summary)
        : resolvePublicDisplayDescription(lead, saved.introducere?.summary || summaryDescription);

    return {
      introducere: {
        titlu: resolvedIntroTitle,
        summary: resolvedIntroSummary
      },
      pret_conditii: {
        "Preț": formattedPrice,
        "TVA": resolvedTva,
        "Situație juridică": resolvedSituatieJuridica,
        "Disponibilitate": resolvedDisponibilitate,
        "Finanțare": resolvedFinantare,
        "Avans": resolvedAvans,
        "Garanție": resolvedGarantie,
        "Comision": resolvedComision,
      },
      configuratie: {
        "Categorie": saved.configuratie?.["Categorie"] ?? categorieGeneral,
        "Compartimentare": saved.configuratie?.["Compartimentare"] ?? compartimentare,
        "Număr camere": saved.configuratie?.["Număr camere"] ?? camereGeneral,
        "Număr băi": saved.configuratie?.["Număr băi"] ?? baiGeneral,
        "Etaj apartament": saved.configuratie?.["Etaj apartament"] ?? etajApartamentGeneral,
        "Etaje total bloc": saved.configuratie?.["Etaje total bloc"] ?? etajeTotalBlocGeneral,
        "Mobilare": saved.configuratie?.["Mobilare"] ?? mobilareGeneral,
        "Utilare": saved.configuratie?.["Utilare"] ?? utilareGeneral,
        "Stare interior": saved.configuratie?.["Stare interior"] ?? saved.configuratie?.["Stare"] ?? stareInterior,
        "Sistem încălzire": saved.configuratie?.["Sistem încălzire"] ?? sistemIncalzireGeneral,
        "Metodă încălzire": saved.configuratie?.["Metodă încălzire"] ?? metodaIncalzireGeneral,
        "Tip parcare": saved.configuratie?.["Tip parcare"] ?? tipParcareGeneral,
        "Număr locuri parcare": saved.configuratie?.["Număr locuri parcare"] ?? numarLocuriParcareGeneral,
        "Zonă": saved.configuratie?.["Zonă"] ?? zonaGeneral,
        "Suprafață utilă": saved.configuratie?.["Suprafață utilă"] ?? suprafataUtila,
        "Suprafață construită": saved.configuratie?.["Suprafață construită"] ?? suprafataConstruitaGeneral,
        "Anul construcției": saved.configuratie?.["Anul construcției"] ?? saved.configuratie?.["An construcție"] ?? anConstructie,
        "Etaj": saved.configuratie?.["Etaj"] ?? etaj,
        "An construcție": saved.configuratie?.["An construcție"] ?? anConstructie,
        "Balcon": saved.configuratie?.["Balcon"] ?? String(balcoane),
        "Stare": saved.configuratie?.["Stare"] ?? stareInterior,
        ...(saved.configuratie || {})
      },
      finisaje: {
        "Living": saved.finisaje?.["Living"] ?? "vopsea lavabilă, parchet",
        "Camera 1": saved.finisaje?.["Camera 1"] ?? "vopsea lavabilă, parchet",
        "Camera 2": saved.finisaje?.["Camera 2"] ?? "vopsea lavabilă, parchet",
        "Camera 3": saved.finisaje?.["Camera 3"] ?? "vopsea lavabilă, parchet",
        "Camera 4": saved.finisaje?.["Camera 4"] ?? "vopsea lavabilă, parchet",
        "Bucătărie": saved.finisaje?.["Bucătărie"] ?? "vopsea lavabilă, faianță și gresie",
        "Baie 1": saved.finisaje?.["Baie 1"] ?? "faianță și gresie",
        "Baie 2": saved.finisaje?.["Baie 2"] ?? "faianță și gresie",
        "Baie 3": saved.finisaje?.["Baie 3"] ?? "faianță și gresie",
        "Baie 4": saved.finisaje?.["Baie 4"] ?? "faianță și gresie",
        "Hol": saved.finisaje?.["Hol"] ?? "vopsea lavabilă, parchet",
        ...(saved.finisaje || {})
      },
      mobilare: {
        "Living": saved.mobilare?.["Living"] ?? "canapea, măsuță cafea, comodă",
        "Camera 1": saved.mobilare?.["Camera 1"] ?? "pat, noptiere, dulap",
        "Camera 2": saved.mobilare?.["Camera 2"] ?? "pat, noptiere, dulap",
        "Camera 3": saved.mobilare?.["Camera 3"] ?? "pat, noptiere, dulap",
        "Camera 4": saved.mobilare?.["Camera 4"] ?? "pat, noptiere, dulap",
        "Bucătărie": saved.mobilare?.["Bucătărie"] ?? "mobilă de bucatarie premium",
        "Baie 1": saved.mobilare?.["Baie 1"] ?? "obiecte sanitare premium",
        "Baie 2": saved.mobilare?.["Baie 2"] ?? "obiecte sanitare premium",
        "Baie 3": saved.mobilare?.["Baie 3"] ?? "obiecte sanitare premium",
        "Baie 4": saved.mobilare?.["Baie 4"] ?? "obiecte sanitare premium",
        "Hol": saved.mobilare?.["Hol"] ?? "cuier, pantofar",
        ...(saved.mobilare || {})
      },
      dotari: {
        "Living": saved.dotari?.["Living"] ?? "aer condiționat, smart TV",
        "Camera 1": saved.dotari?.["Camera 1"] ?? "-",
        "Camera 2": saved.dotari?.["Camera 2"] ?? "-",
        "Camera 3": saved.dotari?.["Camera 3"] ?? "-",
        "Camera 4": saved.dotari?.["Camera 4"] ?? "-",
        "Bucătărie": saved.dotari?.["Bucătărie"] ?? "frigider, plită, cuptor, hotă",
        "Baie 1": saved.dotari?.["Baie 1"] ?? "-",
        "Baie 2": saved.dotari?.["Baie 2"] ?? "-",
        "Baie 3": saved.dotari?.["Baie 3"] ?? "-",
        "Baie 4": saved.dotari?.["Baie 4"] ?? "-",
        "Hol": saved.dotari?.["Hol"] ?? "interfon",
        "Altele": saved.dotari?.["Altele"] ?? "-",
        ...(saved.dotari || {})
      },
      bloc: {
        "Lift": saved.bloc?.["Lift"] ?? liftGeneral,
        "Grădină": saved.bloc?.["Grădină"] ?? gradinaGeneral,
        "Balcoane, terase, logii": saved.bloc?.["Balcoane, terase, logii"] ?? balcoaneTeraseGeneral,
        "Utilități": saved.bloc?.["Utilități"] ?? utilitatiGeneral,
        "Servicii imobil": saved.bloc?.["Servicii imobil"] ?? serviciiImobilGeneral,
        "Acces": saved.bloc?.["Acces"] ?? (cfGeneral?.blocAcces || "Tag magnetic, interfon"),
        "Spații": saved.bloc?.["Spații"] ?? (cfGeneral?.blocSpatii || "-"),
        "Dotări": saved.bloc?.["Dotări"] ?? (cfGeneral?.blocDotari || "Lift, supraveghere video"),
        "Servicii": saved.bloc?.["Servicii"] ?? (cfGeneral?.blocServicii || "Administrație, curățenie spații comune"),
        ...(saved.bloc || {})
      },
      imprejurimi: {
        "Educație": saved.imprejurimi?.["Educație"] ?? (cfGeneral?.imprejurimiEducatie || "Grădinițe de stat și private, școli gimnaziale, licee în apropiere"),
        "Comerț": saved.imprejurimi?.["Comerț"] ?? (cfGeneral?.imprejurimiComert || "Numeroase magazine de proximitate."),
        "Benzinării": saved.imprejurimi?.["Benzinării"] ?? (cfGeneral?.imprejurimiBenzinarii || "Multiple statii de alimentare."),
        "Sănătate": saved.imprejurimi?.["Sănătate"] ?? (cfGeneral?.imprejurimiSanatate || "Diverse farmacii."),
        "Relaxare": saved.imprejurimi?.["Relaxare"] ?? (cfGeneral?.imprejurimiRelaxare || "Spatii verzi in apropiere."),
        "Divertisment": saved.imprejurimi?.["Divertisment"] ?? (cfGeneral?.imprejurimiDivertisment || "Restaurante, baruri si cafenele in zona."),
        "Obiective": saved.imprejurimi?.["Obiective"] ?? (cfGeneral?.imprejurimiObiective || "Diverse puncte de atracie din sector."),
        ...(saved.imprejurimi || {})
      },
      transport: {
        "Metrou": saved.transport?.["Metrou"] || "Stație de metrou în proximitate",
        "Tramvai": saved.transport?.["Tramvai"] || "Linii tramvai în zonă",
        "Troleibuz": saved.transport?.["Troleibuz"] || "Linii troleibuz în apropiere",
        "Autobuz": saved.transport?.["Autobuz"] || "Multiple linii STB în apropiere",
        ...(saved.transport || {})
      },
      parcare: {
        "Parcare": saved.parcare?.["Parcare"] || "Publica in zona",
        ...(saved.parcare || {})
      },
      acte: {
        "Situație juridică": saved.acte?.["Situație juridică"] || "Fara probleme",
        "Disponibilitate": saved.acte?.["Disponibilitate"] || "Imediată",
        "Finanțare": saved.acte?.["Finanțare"] || "Credit bancar / fonduri proprii",
        "Condiții contractuale": saved.acte?.["Condiții contractuale"] || saved.acte?.["Contract"] || "12 luni",
        "Contract": saved.acte?.["Contract"] || saved.acte?.["Condiții contractuale"] || "12 luni",
        "Avans": saved.acte?.["Avans"] || "1 luna",
        "Garanție": saved.acte?.["Garanție"] || "1 luna",
        ...(saved.acte || {})
      },
      tranzactie: {
        ...(saved.tranzactie || {}),
        "Preț": formattedPrice,
        "TVA": saved.tranzactie?.["TVA"] || "Scutit de TVA / conform legislației în vigoare",
        "Comision": saved.tranzactie?.["Comision"] || defaultCommission,
      }
    };
  }, [lead, crmData?.descriere?.titlu, displayTitle, summaryDescription, suprafataUtila, suprafataConstruitaGeneral, compartimentare, etaj, anConstructie, camere, bai, balcoane, stareInterior, sistemIncalzireGeneral, metodaIncalzireGeneral, liftGeneral, gradinaGeneral, balcoaneTeraseGeneral, utilitatiGeneral, serviciiImobilGeneral, formattedPrice, defaultCommission]);

  const [sectionData, setSectionData] = useState<Record<string, Record<string, string>>>(initialPresentationSections);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [draftSectionData, setDraftSectionData] = useState<Record<string, Record<string, string>>>({});
  const [titleFocused, setTitleFocused] = useState(false);
  const [introFocused, setIntroFocused] = useState(false);
  const introTitleInputRef = useRef<HTMLInputElement>(null);
  const introTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Photos state and inline editing
  const [imagesList, setImagesList] = useState<string[]>(allImages);
  const [isEditingPhotos, setIsEditingPhotos] = useState<boolean>(false);
  const [isPhotosDirty, setIsPhotosDirty] = useState<boolean>(false);
  const [isSavingPhotos, setIsSavingPhotos] = useState<boolean>(false);
  const [isRegeneratingImages, setIsRegeneratingImages] = useState<boolean>(false);
  const [isEnhancingImages, setIsEnhancingImages] = useState<boolean>(false);
  const [isDraggingOverCard, setIsDraggingOverCard] = useState<boolean>(false);
  const [draggedSlotIndex, setDraggedSlotIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [slotPage, setSlotPage] = useState<number>(0);
  const photoFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingPhotos) {
      setImagesList(allImages);
      setIsPhotosDirty(false);
    }
  }, [allImages, isEditingPhotos]);

  const [criteriaCompletion, setCriteriaCompletion] = useState<Record<string, number>>({});

  const sectionCompletionMap = useMemo<Record<string, number>>(() => {
    const isFilledText = (val: unknown): boolean => {
      if (typeof val !== "string") return false;
      const s = val.trim();
      if (!s) return false;
      const lower = s.toLowerCase();
      return lower !== "-" && lower !== "n/a" && lower !== "nespecificat" && lower !== "nespecificata";
    };

    const calcPresentationPct = (
      secKey: "bloc" | "imprejurimi" | "transport" | "parcare",
      tagToFieldMap: Record<string, string>,
      defaultFields: string[]
    ): number => {
      const layout = getDescriptionSectionLayout(activeDescriptionPattern, secKey);
      const fields = hasCustomDescriptionRows(layout)
        ? layout.rows
            .flatMap((row) => row.columns)
            .filter(
              (col) =>
                col.kind !== "filler" &&
                col.kind !== "divider" &&
                col.kind !== "custom_text" &&
                Boolean(col.tagId && tagToFieldMap[col.tagId])
            )
            .map((col) => tagToFieldMap[col.tagId as string])
        : defaultFields;
      if (fields.length === 0) return 0;
      const source = editingSection === secKey ? draftSectionData[secKey] : sectionData[secKey];
      const filled = fields.filter((field) => isFilledText(source?.[field])).length;
      return Math.round((filled / fields.length) * 100);
    };

    const calcFieldsPct = (secKey: string, fields: string[]): number => {
      if (fields.length === 0) return 0;
      const source = editingSection === secKey ? draftSectionData[secKey] : sectionData[secKey];
      const filled = fields.filter((field) => isFilledText(source?.[field])).length;
      return Math.round((filled / fields.length) * 100);
    };

    const pretConditiiFields = isRent
      ? ["Preț", "Avans", "Garanție", "Disponibilitate", "Comision"]
      : ["Preț", "TVA", "Situație juridică", "Disponibilitate", "Finanțare", "Comision"];

    return {
      ...criteriaCompletion,
      "sec-introducere": calcFieldsPct("introducere", ["titlu", "summary"]),
      "sec-pret-conditii": calcFieldsPct("pret_conditii", pretConditiiFields),
      transport: calcPresentationPct(
        "transport",
        { metrou: "Metrou", tramvai: "Tramvai", troleibuz: "Troleibuz", autobuz: "Autobuz" },
        ["Metrou", "Tramvai", "Troleibuz", "Autobuz"]
      ),
      parcare: calcPresentationPct("parcare", { parcare_info: "Parcare" }, ["Parcare"]),
      "sec-imagini": imagesList.length > 0 ? 100 : 0,
    };
  }, [
    criteriaCompletion,
    activeDescriptionPattern,
    editingSection,
    draftSectionData,
    sectionData,
    imagesList.length,
    isRent,
  ]);

  const galleryImages = isPublicShared ? allImages : imagesList;

  const openLightboxAt = (index: number) => {
    if (galleryImages.length === 0) return;
    const clamped = Math.max(0, Math.min(index, galleryImages.length - 1));
    setSelectedPhotoIndex(clamped);
    setIsGalleryOpen(true);
  };

  useEffect(() => {
    if (!isGalleryOpen || galleryImages.length === 0) return;
    const handleLightboxKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsGalleryOpen(false);
      } else if (e.key === "ArrowRight" && galleryImages.length > 1) {
        setSelectedPhotoIndex((prev) => (prev >= galleryImages.length - 1 ? 0 : prev + 1));
      } else if (e.key === "ArrowLeft" && galleryImages.length > 1) {
        setSelectedPhotoIndex((prev) => (prev <= 0 ? galleryImages.length - 1 : prev - 1));
      }
    };
    window.addEventListener("keydown", handleLightboxKeyDown);
    return () => window.removeEventListener("keydown", handleLightboxKeyDown);
  }, [isGalleryOpen, galleryImages.length]);

  useEffect(() => {
    if (selectedPhotoIndex >= galleryImages.length && galleryImages.length > 0) {
      setSelectedPhotoIndex(0);
    }
  }, [galleryImages.length, selectedPhotoIndex]);

  // Silently prefetch adjacent lightbox photos (+1, +2, -1) so clicking Next / Prev is instantaneous
  useEffect(() => {
    if (!isGalleryOpen || !isPublicShared || galleryImages.length <= 1) return;
    const len = galleryImages.length;
    const nextIdx = (selectedPhotoIndex + 1) % len;
    const next2Idx = (selectedPhotoIndex + 2) % len;
    const prevIdx = (selectedPhotoIndex - 1 + len) % len;
    const indices = Array.from(new Set([nextIdx, prevIdx, next2Idx])).filter(
      (idx) => idx !== selectedPhotoIndex
    );
    for (const idx of indices) {
      const url = galleryImages[idx] ? getThumbnailImageUrl(galleryImages[idx], 1280) : "";
      if (url) prefetchProtectedPublicImage(url, "normal");
    }
  }, [isGalleryOpen, isPublicShared, selectedPhotoIndex, galleryImages]);

  useEffect(() => {
    const page = Math.floor(carouselIndex / 4);
    if (page !== slotPage) {
      setSlotPage(page);
    }
  }, [carouselIndex]);

  const handleSavePhotos = async () => {
    if (!lead?.id || isSavingPhotos) return;
    setIsSavingPhotos(true);
    try {
      const finalStoredPhotos: string[] = [];
      const seenStoredIds = new Set<string>();

      for (let i = 0; i < imagesList.length; i++) {
        const photo = imagesList[i];
        if (!photo || typeof photo !== "string") continue;

        if (photo.startsWith("data:")) {
          const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
          const res = await fetch("/api/upload-photo", {
            method: "POST",
            headers: authHeaders,
            body: JSON.stringify({
              dataUrl: photo,
              propertyId: lead.propertyId || lead.id,
              fileName: `prop_${lead.propertyId || lead.id}_${Date.now()}_${i}.jpg`,
            }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson?.error || "Eroare la încărcarea fotografiei pe server.");
          }
          const uploadData = await res.json();
          const uploadedUrl = typeof uploadData?.url === "string" ? uploadData.url.trim() : "";
          if (uploadedUrl) {
            const idKey = getImageIdentityKey(uploadedUrl) || uploadedUrl;
            if (!seenStoredIds.has(idKey)) {
              seenStoredIds.add(idKey);
              finalStoredPhotos.push(uploadedUrl);
            }
          }
        } else {
          const canonicalUrl = normalizeStoredImageUrl(photo);
          if (!canonicalUrl || canonicalUrl.startsWith("blob:")) continue;
          const idKey = getImageIdentityKey(canonicalUrl) || canonicalUrl;
          if (!seenStoredIds.has(idKey)) {
            seenStoredIds.add(idKey);
            finalStoredPhotos.push(canonicalUrl);
          }
        }
      }

      const newCover = finalStoredPhotos[0] || "";
      const retainedIdSet = new Set(
        finalStoredPhotos.map((u) => getImageIdentityKey(u) || u)
      );

      // Update all categories in crmData.imagini to reflect only retained images (normalized)
      const existingCrmImagini = lead?.extractedData?.crmData?.imagini || {
        living: [],
        camera: [],
        bucatarie: [],
        baie: [],
        alteSpatii: [],
      };

      const filterAndNormalizeCategory = (arr: unknown) => {
        if (!Array.isArray(arr)) return [];
        const out: any[] = [];
        const localSeen = new Set<string>();
        for (const item of arr) {
          const rawUrl = typeof item === "string" ? item : item?.original;
          const normUrl = normalizeStoredImageUrl(rawUrl);
          const idKey = getImageIdentityKey(normUrl) || normUrl;
          if (!normUrl || !retainedIdSet.has(idKey) || localSeen.has(idKey)) continue;
          localSeen.add(idKey);
          out.push(typeof item === "string" ? { original: normUrl } : { ...item, original: normUrl });
        }
        return out;
      };

      const updatedCrmImagini: any = {
        living: filterAndNormalizeCategory(existingCrmImagini.living),
        camera: filterAndNormalizeCategory(existingCrmImagini.camera),
        bucatarie: filterAndNormalizeCategory(existingCrmImagini.bucatarie),
        baie: filterAndNormalizeCategory(existingCrmImagini.baie),
        alteSpatii: filterAndNormalizeCategory(existingCrmImagini.alteSpatii),
      };

      // Collect all remaining images across categories
      const allFoundIds = new Set<string>();
      (["living", "camera", "bucatarie", "baie", "alteSpatii"] as const).forEach((cat) => {
        updatedCrmImagini[cat]?.forEach((item: any) => {
          const u = typeof item === "string" ? item : item?.original;
          const idKey = getImageIdentityKey(u) || u;
          if (idKey) allFoundIds.add(idKey);
        });
      });

      // Ensure any newly uploaded/added image in finalStoredPhotos is preserved in alteSpatii
      finalStoredPhotos.forEach((img) => {
        const idKey = getImageIdentityKey(img) || img;
        if (!allFoundIds.has(idKey)) {
          updatedCrmImagini.alteSpatii.push({ original: img });
          allFoundIds.add(idKey);
        }
      });

      const nextExtractedData = lead.extractedData?.crmData
        ? ({
            ...lead.extractedData,
            crmData: {
              ...(lead.extractedData.crmData as any),
              imagini: updatedCrmImagini,
            },
          } as any)
        : lead.extractedData;

      const payload: Partial<Lead> = {
        coverImage: newCover,
        images: finalStoredPhotos,
        ...(nextExtractedData ? { extractedData: nextExtractedData } : {}),
      };

      const persisted = await leadsService.updateLeadData(lead.id, payload);

      const localPatch: Partial<Lead> = {
        ...payload,
        ...(persisted?.propertyId ? { propertyId: persisted.propertyId } : {}),
        ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
      };

      const mergedLead: Lead = {
        ...lead,
        ...localPatch,
      };

      // Ensure any locally uploaded /api/storage/media/ photos are replicated to shared Firestore
      // so external share pages on other domains/instances load them immediately.
      const storageMediaUrls = finalStoredPhotos.filter((u) => u.includes("/api/storage/media/"));
      if (storageMediaUrls.length > 0) {
        try {
          const syncHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
          await fetch("/api/storage/sync-public-media", {
            method: "POST",
            headers: syncHeaders,
            body: JSON.stringify({ urls: storageMediaUrls }),
          });
        } catch {
          // Non-fatal; fresh uploads already sync inside /api/upload-photo
        }
      }

      // Immediately synchronize the sanitized public share snapshot so external share links
      // reflect the exact shuffled order, deletions, and newly uploaded images right away.
      await publishPublicShareSnapshot(mergedLead, {
        tenantId: tenant?.id,
        force: true,
      });

      // Notify parent component so allImages and thumbnails update immediately
      if (onUpdateLead) {
        onUpdateLead(localPatch);
      }

      setImagesList(finalStoredPhotos.map((u) => getCleanDisplayImageUrl(u) || u));
      setIsEditingPhotos(false);
      setIsPhotosDirty(false);
      toast.success("Fotografiile au fost salvate cu succes!");
    } catch (err: any) {
      console.error("Failed to save photos:", err);
      toast.error(err?.message || "Eroare la salvarea fotografiilor.");
    } finally {
      setIsSavingPhotos(false);
    }
  };

  const handleCancelPhotos = () => {
    setImagesList(allImages);
    setIsEditingPhotos(false);
    setIsPhotosDirty(false);
  };

  const handleRegenerateImages = async () => {
    if (!lead?.id || isRegeneratingImages || isEnhancingImages) return;
    if (imagesList.length === 0) {
      toast.error("Nu există fotografii disponibile pentru regenerare.");
      return;
    }
    setIsRegeneratingImages(true);
    const loadingToastId = toast.loading(
      `Se regenerează ${imagesList.length} ${imagesList.length === 1 ? "fotografie" : "fotografii"} (ascundere watermark)...`
    );
    try {
      const result = await regeneratePropertyImages({
        lead,
        currentImages: imagesList,
        tenantId: tenant?.id,
        onUpdateLead,
      });
      setImagesList(result.images);
      toast.dismiss(loadingToastId);
      if (result.inpaintedCount > 0) {
        toast.success(
          `Au fost procesate ${result.processedCount}/${result.totalCount} fotografii și curățate ${result.inpaintedCount} watermark-uri.`,
          { duration: 5000 }
        );
      } else {
        toast.success(
          `Toate cele ${result.processedCount}/${result.totalCount} fotografii au fost regenerate și reîmprospătate.`,
          { duration: 4000 }
        );
      }
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to regenerate images:", err);
      toast.error(err?.message || "Eroare la regenerarea imaginilor.");
    } finally {
      setIsRegeneratingImages(false);
    }
  };

  const handleEnhanceImages = async () => {
    if (!lead?.id || isEnhancingImages || isRegeneratingImages) return;
    if (imagesList.length === 0) {
      toast.error("Nu există fotografii disponibile pentru îmbunătățire.");
      return;
    }
    setIsEnhancingImages(true);
    const loadingToastId = toast.loading(
      `Se analizează și uniformizează setul de ${imagesList.length} ${imagesList.length === 1 ? "fotografie" : "fotografii"} (balans alb, expunere, umbre, claritate)...`
    );
    try {
      const result = await enhancePropertyImages({
        lead,
        currentImages: imagesList,
        tenantId: tenant?.id,
        onUpdateLead,
      });
      setImagesList(result.images);
      toast.dismiss(loadingToastId);
      if (result.enhancedCount > 0) {
        toast.success(
          `Au fost uniformizate și îmbunătățite ${result.enhancedCount}/${result.totalCount} fotografii pe baza analizei setului complet.`,
          { duration: 5000 }
        );
      } else {
        toast.success(
          `Toate cele ${result.processedCount}/${result.totalCount} fotografii au fost procesate și reîmprospătate.`,
          { duration: 4000 }
        );
      }
    } catch (err: any) {
      toast.dismiss(loadingToastId);
      console.error("[PropertyDetailView] Failed to enhance images:", err);
      toast.error(err?.message || "Eroare la îmbunătățirea fotografiilor.");
    } finally {
      setIsEnhancingImages(false);
    }
  };

  const handleAddPhotoFiles = (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(f => f.type.startsWith("image/"));
    if (fileArray.length === 0) {
      toast.error("Vă rugăm să selectați fișiere imagine valide (JPG, PNG, WEBP).");
      return;
    }

    const newImgs: string[] = [];
    let readCount = 0;
    fileArray.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result && typeof e.target.result === "string") {
          newImgs.push(e.target.result);
        }
        readCount++;
        if (readCount === fileArray.length) {
          setImagesList(prev => [...prev, ...newImgs]);
          setIsPhotosDirty(true);
          setIsEditingPhotos(true);
          toast.success(`${newImgs.length} ${newImgs.length === 1 ? "fotografie adăugată" : "fotografii adăugate"}!`);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  useEffect(() => {
    setSectionData(prev => ({
      ...initialPresentationSections,
      ...(editingSection && prev[editingSection] ? { [editingSection]: prev[editingSection] } : {})
    }));
  }, [initialPresentationSections, editingSection]);

  const handleStartEditSection = (sectionId: string) => {
    setEditingSection(sectionId);
    setDraftSectionData(prev => ({
      ...prev,
      [sectionId]: { ...(sectionData[sectionId] || {}) }
    }));
  };

  const handleCancelEditSection = (sectionId: string) => {
    setEditingSection(null);
    setDraftSectionData(prev => {
      const copy = { ...prev };
      delete copy[sectionId];
      return copy;
    });
  };

  const handleFieldChange = (sectionId: string, label: string, value: string) => {
    setDraftSectionData(prev => ({
      ...prev,
      [sectionId]: {
        ...(prev[sectionId] || sectionData[sectionId] || {}),
        [label]: value
      }
    }));
  };

  const isSectionDirty = (sectionId: string) => {
    if (editingSection !== sectionId) return false;
    const currentDraft = draftSectionData[sectionId];
    if (!currentDraft) return false;
    const original = sectionData[sectionId] || {};
    return Object.keys(currentDraft).some(k => (currentDraft[k] ?? "") !== (original[k] ?? ""));
  };

  const handleSaveSection = async (sectionId: string) => {
    const updatedSec = { ...(draftSectionData[sectionId] || sectionData[sectionId]) };
    const nextSectionData = {
      ...sectionData,
      [sectionId]: updatedSec
    };
    setSectionData(nextSectionData);
    setEditingSection(null);

    if (!lead?.id) return;
    try {
      const updates: any = {
        "extractedData.presentationSections": nextSectionData
      };

      if (sectionId === "configuratie") {
        if (updatedSec["Suprafață utilă"] !== undefined) updates["extractedData.crmData.caracteristici.suprafete.utila"] = updatedSec["Suprafață utilă"];
        if (updatedSec["Compartimentare"] !== undefined) updates["extractedData.crmData.caracteristici.detalii.compartimentare"] = updatedSec["Compartimentare"];
        if (updatedSec["Etaj"] !== undefined) updates["extractedData.crmData.caracteristici.detalii.etaj"] = updatedSec["Etaj"];
        if (updatedSec["Etaje bloc"] !== undefined || updatedSec["Etaje total bloc"] !== undefined) {
          const tf = updatedSec["Etaje bloc"] ?? updatedSec["Etaje total bloc"] ?? "";
          updates["totalFloors"] = tf;
          updates["extractedData.crmData.caracteristici.detalii.totalEtaje"] = tf;
        }
        if (updatedSec["An construcție"] !== undefined) updates["extractedData.crmData.caracteristici.alteDetalii.anConstructie"] = updatedSec["An construcție"];
        if (updatedSec["Număr camere"] !== undefined) updates["extractedData.crmData.caracteristici.detalii.camere"] = updatedSec["Număr camere"];
        if (updatedSec["Număr băi"] !== undefined) updates["extractedData.crmData.caracteristici.detalii.bai"] = updatedSec["Număr băi"];
        if (updatedSec["Balcon"] !== undefined) updates["extractedData.crmData.caracteristici.suprafete.balcoane"] = updatedSec["Balcon"];
        if (updatedSec["Stare"] !== undefined) updates["extractedData.crmData.caracteristici.alteDetalii.stadiuConstructie"] = updatedSec["Stare"];
        if (updatedSec["Mobilare"] !== undefined) {
          updates["mobilare"] = updatedSec["Mobilare"];
          updates["extractedData.crmData.dotari.mobilat"] = updatedSec["Mobilare"] ? [updatedSec["Mobilare"]] : [];
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.mobilare"] = updatedSec["Mobilare"];
          }
        }
        if (updatedSec["Utilare"] !== undefined) {
          updates["utilare"] = updatedSec["Utilare"];
          updates["extractedData.crmData.dotari.utilare"] = updatedSec["Utilare"];
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.utilare"] = updatedSec["Utilare"];
          }
        }
        if (updatedSec["Tip parcare"] !== undefined) {
          updates["tipParcare"] = updatedSec["Tip parcare"];
          updates["parcare"] = updatedSec["Tip parcare"];
          updates["extractedData.crmData.dotari.tipParcare"] = updatedSec["Tip parcare"];
          updates["extractedData.crmData.dotari.parcare"] = updatedSec["Tip parcare"];
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.tipParcare"] = updatedSec["Tip parcare"];
          }
        }
        if (updatedSec["Zonă"] !== undefined) {
          updates["zone"] = updatedSec["Zonă"];
        }
      } else if (sectionId === "parcare") {
        const nextParcareVal = updatedSec["Parcare"] ?? updatedSec["Tip parcare"] ?? "";
        updates["parcare"] = nextParcareVal;
        updates["tipParcare"] = nextParcareVal;
        updates["extractedData.crmData.dotari.parcare"] = nextParcareVal;
        updates["extractedData.crmData.dotari.tipParcare"] = nextParcareVal;
        if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
          updates["criteriiFormular.tipParcare"] = nextParcareVal;
        }
      } else if (sectionId === "pret_conditii" || sectionId === "tranzactie") {
        const rawNextPrice = String(updatedSec["Preț"] ?? "").trim();
        let normalizedPrice = rawNextPrice;
        if (rawNextPrice && /^[\d.,\s]+$/.test(rawNextPrice)) {
          normalizedPrice = `${rawNextPrice} €${isRent ? " / lună" : ""}`;
        } else if (rawNextPrice && isRent && !/\/\s*lun[aă]/i.test(rawNextPrice) && /\d/.test(rawNextPrice)) {
          const stripped = rawNextPrice.replace(/\s*(?:EUR|eur|euro|€)\s*$/i, "").trim();
          normalizedPrice = `${stripped} € / lună`;
        } else if (rawNextPrice && !isRent && !/€/.test(rawNextPrice) && /\d/.test(rawNextPrice)) {
          const stripped = rawNextPrice.replace(/\s*(?:EUR|eur|euro)\s*$/i, "").trim();
          normalizedPrice = `${stripped} €`;
        }

        const syncedPretCond: Record<string, string> = {
          ...(nextSectionData.pret_conditii || {}),
          ...updatedSec,
          ...(normalizedPrice ? { "Preț": normalizedPrice } : {}),
        };
        nextSectionData.pret_conditii = syncedPretCond;
        nextSectionData.tranzactie = {
          ...(nextSectionData.tranzactie || {}),
          ...(normalizedPrice ? { "Preț": normalizedPrice } : {}),
          ...(updatedSec["TVA"] !== undefined ? { "TVA": updatedSec["TVA"] } : {}),
          ...(updatedSec["Comision"] !== undefined ? { "Comision": updatedSec["Comision"] } : {}),
        };
        nextSectionData.acte = {
          ...(nextSectionData.acte || {}),
          ...(updatedSec["Situație juridică"] !== undefined ? { "Situație juridică": updatedSec["Situație juridică"] } : {}),
          ...(updatedSec["Disponibilitate"] !== undefined ? { "Disponibilitate": updatedSec["Disponibilitate"] } : {}),
          ...(updatedSec["Finanțare"] !== undefined ? { "Finanțare": updatedSec["Finanțare"] } : {}),
          ...(updatedSec["Avans"] !== undefined ? { "Avans": updatedSec["Avans"] } : {}),
          ...(updatedSec["Garanție"] !== undefined ? { "Garanție": updatedSec["Garanție"] } : {}),
        };
        setSectionData(nextSectionData);
        updates["extractedData.presentationSections"] = nextSectionData;

        if (normalizedPrice) {
          updates["price"] = normalizedPrice;
          updates["extractedData.crmData.pret.detalii.pret"] = normalizedPrice;
        }
        if (updatedSec["TVA"] !== undefined) {
          updates["extractedData.crmData.pret.detalii.tva"] = updatedSec["TVA"];
        }
        if (updatedSec["Comision"] !== undefined) {
          updates["extractedData.crmData.pret.detalii.comision"] = updatedSec["Comision"];
        }
        if (updatedSec["Avans"] !== undefined) {
          updates["extractedData.crmData.pret.detalii.avans"] = updatedSec["Avans"];
        }
        if (updatedSec["Garanție"] !== undefined) {
          updates["extractedData.crmData.pret.detalii.garantie"] = updatedSec["Garanție"];
        }
        if (updatedSec["Disponibilitate"] !== undefined) {
          updates["extractedData.crmData.pret.detalii.disponibilitate"] = updatedSec["Disponibilitate"];
        }
        if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
          if (updatedSec["TVA"] !== undefined) updates["criteriiFormular.tva"] = updatedSec["TVA"];
          if (updatedSec["Comision"] !== undefined) updates["criteriiFormular.comision"] = updatedSec["Comision"];
          if (updatedSec["Situație juridică"] !== undefined) updates["criteriiFormular.situatieJuridica"] = updatedSec["Situație juridică"];
          if (updatedSec["Disponibilitate"] !== undefined) updates["criteriiFormular.disponibilitate"] = updatedSec["Disponibilitate"];
          if (updatedSec["Finanțare"] !== undefined) updates["criteriiFormular.modalitateAchizitie"] = updatedSec["Finanțare"];
          if (updatedSec["Avans"] !== undefined) updates["criteriiFormular.avans"] = updatedSec["Avans"];
          if (updatedSec["Garanție"] !== undefined) updates["criteriiFormular.garantie"] = updatedSec["Garanție"];
        }
      } else if (sectionId === "introducere") {
        const trimmedTitle = (updatedSec["titlu"] || "").trim();
        if (trimmedTitle) {
          updates["title"] = trimmedTitle;
          updates["extractedData.originalTitle"] = trimmedTitle;
          updates["extractedData.crmData.descriere.titlu"] = trimmedTitle;
          updates["extractedData.titleManuallyEdited"] = true;
          if ((lead.extractedData as any)?.olxMeta && typeof (lead.extractedData as any).olxMeta === "object") {
            updates["extractedData.olxMeta.originalTitle"] = trimmedTitle;
          }
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.propertyTitle"] = trimmedTitle;
          }
        }
        if (updatedSec["summary"] !== undefined) {
          updates["extractedData.crmData.descriere.continut"] = updatedSec["summary"];
          updates["extractedData.originalDescription"] = updatedSec["summary"];
          updates["extractedData.markdownMarketing"] = updatedSec["summary"];
          updates["extractedData.summary"] = String(updatedSec["summary"]).slice(0, 300);
          updates["extractedData.descriptionManuallyEdited"] = true;
          updates["requirements"] = updatedSec["summary"];
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.requirements"] = updatedSec["summary"];
          }
        }
      }

      // Auto-sync property title & description tags whenever user updates Preț & Condiții, Configurație, Transport, Împrejurimi, Parcare, Bloc, etc.
      let autoRebuiltTitle = "";
      let autoSyncedDescription: string | null = null;
      if (sectionId !== "introducere") {
        const cachedTitleRule = automationSettingsService.getCachedTitleRule(tenant?.id);
        const simulatedNextLead: any = {
          ...lead,
          ...(updates["price"] !== undefined ? { price: updates["price"] } : {}),
          ...(updates["zone"] !== undefined ? { zone: updates["zone"] } : {}),
          ...(updates["totalFloors"] !== undefined ? { totalFloors: updates["totalFloors"] } : {}),
          ...(updates["mobilare"] !== undefined ? { mobilare: updates["mobilare"] } : {}),
          ...(updates["utilare"] !== undefined ? { utilare: updates["utilare"] } : {}),
          ...(updates["parcare"] !== undefined ? { parcare: updates["parcare"] } : {}),
          ...(updates["tipParcare"] !== undefined ? { tipParcare: updates["tipParcare"] } : {}),
          ...(sectionId === "configuratie" && updatedSec["Etaj"] !== undefined ? { floor: updatedSec["Etaj"] } : {}),
          ...(sectionId === "configuratie" && updatedSec["Număr camere"] !== undefined ? { rooms: updatedSec["Număr camere"] } : {}),
          ...(sectionId === "configuratie" && updatedSec["Număr băi"] !== undefined ? { baths: updatedSec["Număr băi"] } : {}),
          ...(sectionId === "configuratie" && updatedSec["Compartimentare"] !== undefined ? { compartimentare: updatedSec["Compartimentare"] } : {}),
          ...(sectionId === "configuratie" && updatedSec["An construcție"] !== undefined ? { constructionYear: updatedSec["An construcție"] } : {}),
          ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
            ? {
                criteriiFormular: {
                  ...lead.criteriiFormular,
                  ...(updates["criteriiFormular.mobilare"] !== undefined ? { mobilare: updates["criteriiFormular.mobilare"] } : {}),
                  ...(updates["criteriiFormular.utilare"] !== undefined ? { utilare: updates["criteriiFormular.utilare"] } : {}),
                  ...(updates["criteriiFormular.tipParcare"] !== undefined ? { tipParcare: updates["criteriiFormular.tipParcare"] } : {}),
                },
              }
            : {}),
          extractedData: {
            ...(lead.extractedData || {}),
            presentationSections: nextSectionData,
            crmData: {
              ...(lead.extractedData?.crmData || {}),
              caracteristici: {
                ...(lead.extractedData?.crmData?.caracteristici || {}),
                suprafete: {
                  ...(lead.extractedData?.crmData?.caracteristici?.suprafete || {}),
                  ...(sectionId === "configuratie" && updatedSec["Suprafață utilă"] !== undefined
                    ? { utila: updatedSec["Suprafață utilă"] }
                    : {}),
                },
                detalii: {
                  ...(lead.extractedData?.crmData?.caracteristici?.detalii || {}),
                  ...(sectionId === "configuratie" && updatedSec["Etaj"] !== undefined ? { etaj: updatedSec["Etaj"] } : {}),
                  ...(updates["totalFloors"] !== undefined ? { totalEtaje: updates["totalFloors"] } : {}),
                  ...(sectionId === "configuratie" && updatedSec["Număr camere"] !== undefined ? { camere: updatedSec["Număr camere"] } : {}),
                  ...(sectionId === "configuratie" && updatedSec["Număr băi"] !== undefined ? { bai: updatedSec["Număr băi"] } : {}),
                  ...(sectionId === "configuratie" && updatedSec["Compartimentare"] !== undefined ? { compartimentare: updatedSec["Compartimentare"] } : {}),
                },
                alteDetalii: {
                  ...(lead.extractedData?.crmData?.caracteristici?.alteDetalii || {}),
                  ...(sectionId === "configuratie" && updatedSec["An construcție"] !== undefined ? { anConstructie: updatedSec["An construcție"] } : {}),
                },
              },
              dotari: {
                ...((lead.extractedData?.crmData as any)?.dotari || {}),
                ...(updates["extractedData.crmData.dotari.mobilat"] !== undefined ? { mobilat: updates["extractedData.crmData.dotari.mobilat"] } : {}),
                ...(updates["extractedData.crmData.dotari.utilare"] !== undefined ? { utilare: updates["extractedData.crmData.dotari.utilare"] } : {}),
                ...(updates["extractedData.crmData.dotari.parcare"] !== undefined ? { parcare: updates["extractedData.crmData.dotari.parcare"] } : {}),
                ...(updates["extractedData.crmData.dotari.tipParcare"] !== undefined ? { tipParcare: updates["extractedData.crmData.dotari.tipParcare"] } : {}),
              },
              pret: {
                ...(lead.extractedData?.crmData?.pret || {}),
                detalii: {
                  ...(lead.extractedData?.crmData?.pret?.detalii || {}),
                  ...(updates["extractedData.crmData.pret.detalii.pret"] !== undefined ? { pret: updates["extractedData.crmData.pret.detalii.pret"] } : {}),
                  ...(updates["extractedData.crmData.pret.detalii.tva"] !== undefined ? { tva: updates["extractedData.crmData.pret.detalii.tva"] } : {}),
                  ...(updates["extractedData.crmData.pret.detalii.comision"] !== undefined ? { comision: updates["extractedData.crmData.pret.detalii.comision"] } : {}),
                  ...(updates["extractedData.crmData.pret.detalii.avans"] !== undefined ? { avans: updates["extractedData.crmData.pret.detalii.avans"] } : {}),
                  ...(updates["extractedData.crmData.pret.detalii.garantie"] !== undefined ? { garantie: updates["extractedData.crmData.pret.detalii.garantie"] } : {}),
                  ...(updates["extractedData.crmData.pret.detalii.disponibilitate"] !== undefined ? { disponibilitate: updates["extractedData.crmData.pret.detalii.disponibilitate"] } : {}),
                },
              },
            },
          },
        };

        const synced = buildSyncedTitleAndDescription({
          prevLead: lead,
          nextLead: simulatedNextLead,
          titleRule: cachedTitleRule,
        });

        updates["extractedData.automationSource"] = synced.updatedAutomationSource;
        updates["extractedData.titleManuallyEdited"] = Boolean(lead.extractedData?.titleManuallyEdited);
        updates["extractedData.descriptionManuallyEdited"] = Boolean(lead.extractedData?.descriptionManuallyEdited);

        if (synced.titleChanged && synced.title) {
          autoRebuiltTitle = synced.title;
          nextSectionData.introducere = {
            ...(nextSectionData.introducere || {}),
            titlu: autoRebuiltTitle,
          };
          updates["extractedData.presentationSections"] = nextSectionData;
          updates["title"] = autoRebuiltTitle;
          updates["extractedData.originalTitle"] = autoRebuiltTitle;
          updates["extractedData.crmData.descriere.titlu"] = autoRebuiltTitle;
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.propertyTitle"] = autoRebuiltTitle;
          }
        }

        if (synced.descriptionChanged) {
          autoSyncedDescription = synced.description;
          nextSectionData.introducere = {
            ...(nextSectionData.introducere || {}),
            summary: autoSyncedDescription,
          };
          updates["extractedData.presentationSections"] = nextSectionData;
          updates["extractedData.crmData.descriere.continut"] = autoSyncedDescription;
          updates["extractedData.originalDescription"] = autoSyncedDescription;
          updates["extractedData.markdownMarketing"] = autoSyncedDescription;
          updates["extractedData.summary"] = autoSyncedDescription.slice(0, 300);
          updates["requirements"] = autoSyncedDescription;
          if (lead.criteriiFormular && typeof lead.criteriiFormular === "object") {
            updates["criteriiFormular.requirements"] = autoSyncedDescription;
          }
        }

        if (autoRebuiltTitle || autoSyncedDescription !== null) {
          setSectionData(nextSectionData);
        }
      }

      const persisted = await leadsService.updateLeadData(lead.id, updates);

      let localPatch: Partial<Lead>;
      if (sectionId === "pret_conditii" || sectionId === "tranzactie") {
        const nextPrice = nextSectionData.pret_conditii?.["Preț"]
          ? String(nextSectionData.pret_conditii["Preț"]).trim()
          : undefined;
        const patchedExtracted = (persisted?.extractedData || {
          ...(lead.extractedData || {}),
          ...(autoRebuiltTitle ? { originalTitle: autoRebuiltTitle } : {}),
          ...(autoSyncedDescription !== null
            ? {
                originalDescription: autoSyncedDescription,
                markdownMarketing: autoSyncedDescription,
                summary: autoSyncedDescription.slice(0, 300),
              }
            : {}),
          presentationSections: nextSectionData,
          crmData: {
            ...(lead.extractedData?.crmData || {}),
            ...(autoRebuiltTitle || autoSyncedDescription !== null
              ? {
                  descriere: {
                    ...(lead.extractedData?.crmData?.descriere || {}),
                    ...(autoRebuiltTitle ? { titlu: autoRebuiltTitle } : {}),
                    ...(autoSyncedDescription !== null ? { continut: autoSyncedDescription } : {}),
                  },
                }
              : {}),
            pret: {
              ...(lead.extractedData?.crmData?.pret || {}),
              detalii: {
                ...(lead.extractedData?.crmData?.pret?.detalii || {}),
                ...(nextPrice ? { pret: nextPrice } : {}),
                ...(updatedSec["TVA"] !== undefined ? { tva: updatedSec["TVA"] } : {}),
                ...(updatedSec["Comision"] !== undefined ? { comision: updatedSec["Comision"] } : {}),
                ...(updatedSec["Avans"] !== undefined ? { avans: updatedSec["Avans"] } : {}),
                ...(updatedSec["Garanție"] !== undefined ? { garantie: updatedSec["Garanție"] } : {}),
                ...(updatedSec["Disponibilitate"] !== undefined ? { disponibilitate: updatedSec["Disponibilitate"] } : {}),
              },
            },
          },
        }) as any;
        localPatch = {
          ...(nextPrice ? { price: nextPrice } : {}),
          ...(autoRebuiltTitle ? { title: autoRebuiltTitle } : {}),
          ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
          ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
            ? {
                criteriiFormular: {
                  ...lead.criteriiFormular,
                  ...(autoRebuiltTitle ? { propertyTitle: autoRebuiltTitle } : {}),
                  ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
                  ...(updatedSec["TVA"] !== undefined ? { tva: updatedSec["TVA"] } : {}),
                  ...(updatedSec["Comision"] !== undefined ? { comision: updatedSec["Comision"] } : {}),
                  ...(updatedSec["Situație juridică"] !== undefined ? { situatieJuridica: updatedSec["Situație juridică"] } : {}),
                  ...(updatedSec["Disponibilitate"] !== undefined ? { disponibilitate: updatedSec["Disponibilitate"] } : {}),
                  ...(updatedSec["Finanțare"] !== undefined ? { modalitateAchizitie: updatedSec["Finanțare"] } : {}),
                  ...(updatedSec["Avans"] !== undefined ? { avans: updatedSec["Avans"] } : {}),
                  ...(updatedSec["Garanție"] !== undefined ? { garantie: updatedSec["Garanție"] } : {}),
                },
              }
            : {}),
          extractedData: patchedExtracted,
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        };
      } else if (sectionId === "introducere") {
        const trimmedTitle = (updatedSec["titlu"] || "").trim();
        localPatch = {
          ...(trimmedTitle ? { title: trimmedTitle } : {}),
          ...(updatedSec["summary"] !== undefined ? { requirements: updatedSec["summary"] } : {}),
          ...(lead.criteriiFormular && typeof lead.criteriiFormular === "object"
            ? {
                criteriiFormular: {
                  ...lead.criteriiFormular,
                  ...(trimmedTitle ? { propertyTitle: trimmedTitle } : {}),
                  ...(updatedSec["summary"] !== undefined ? { requirements: updatedSec["summary"] } : {}),
                },
              }
            : {}),
          extractedData: (persisted?.extractedData || {
            ...(lead.extractedData || {}),
            ...(trimmedTitle ? { originalTitle: trimmedTitle, titleManuallyEdited: true } : {}),
            ...(updatedSec["summary"] !== undefined
              ? {
                  originalDescription: updatedSec["summary"],
                  markdownMarketing: updatedSec["summary"],
                  descriptionManuallyEdited: true,
                }
              : {}),
            presentationSections: nextSectionData,
            crmData: {
              ...(lead.extractedData?.crmData || {}),
              descriere: {
                ...(lead.extractedData?.crmData?.descriere || {}),
                ...(trimmedTitle ? { titlu: trimmedTitle } : {}),
                ...(updatedSec["summary"] !== undefined ? { continut: updatedSec["summary"] } : {}),
              },
            },
          }) as any,
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        };
      } else {
        localPatch = {
          ...(autoRebuiltTitle ? { title: autoRebuiltTitle } : {}),
          ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
          ...((autoRebuiltTitle || autoSyncedDescription !== null) && lead.criteriiFormular && typeof lead.criteriiFormular === "object"
            ? {
                criteriiFormular: {
                  ...lead.criteriiFormular,
                  ...(autoRebuiltTitle ? { propertyTitle: autoRebuiltTitle } : {}),
                  ...(autoSyncedDescription !== null ? { requirements: autoSyncedDescription } : {}),
                },
              }
            : {}),
          extractedData: (persisted?.extractedData || {
            ...(lead.extractedData || {}),
            ...(autoRebuiltTitle ? { originalTitle: autoRebuiltTitle } : {}),
            ...(autoSyncedDescription !== null
              ? {
                  originalDescription: autoSyncedDescription,
                  markdownMarketing: autoSyncedDescription,
                  summary: autoSyncedDescription.slice(0, 300),
                }
              : {}),
            presentationSections: nextSectionData,
            ...(autoRebuiltTitle || autoSyncedDescription !== null
              ? {
                  crmData: {
                    ...(lead.extractedData?.crmData || {}),
                    descriere: {
                      ...(lead.extractedData?.crmData?.descriere || {}),
                      ...(autoRebuiltTitle ? { titlu: autoRebuiltTitle } : {}),
                      ...(autoSyncedDescription !== null ? { continut: autoSyncedDescription } : {}),
                    },
                  },
                }
              : {}),
          }) as any,
          ...(persisted?.updatedAt ? { updatedAt: persisted.updatedAt } : {}),
        };
      }

      if (onUpdateLead) {
        onUpdateLead(localPatch);
      }

      await publishPublicShareSnapshot(
        { ...lead, ...localPatch, ...(persisted || {}), isSummary: false },
        { tenantId: (persisted as any)?.tenantId || tenant?.id, force: true }
      );

      toast.success("Modificările au fost salvate cu succes!");
    } catch (e) {
      console.error("Failed to save inline changes:", e);
      toast.error("Eroare la salvarea modificărilor.");
    }
  };

  const renderRow = (
    sectionId: string, 
    label: string, 
    fallbackVal: string, 
    isLast: boolean = false, 
    multiline: boolean = false,
    options?: string[],
    keepEmptyRow: boolean = false
  ) => {
    const isSecEditing = editingSection === sectionId;
    const originalVal = sectionData[sectionId]?.[label] ?? fallbackVal;
    const currentVal = isSecEditing 
      ? (draftSectionData[sectionId]?.[label] ?? originalVal) 
      : originalVal;

    const valStr = typeof currentVal === "string" ? currentVal.trim() : (currentVal == null ? "" : String(currentVal).trim());
    const isEmptyVal = valStr === "-" || valStr === "" || valStr === "N/A" || valStr === "null";

    // User rule: Where there is a "-", if no data has been found on the url provided for crawling, just remove that row of data in the page (unless explicitly preserved).
    if (!isSecEditing && !keepEmptyRow && isEmptyVal) {
      return null;
    }

    return (
      <AttributeRow
        key={label}
        label={label}
        value={isEmptyVal ? <span className="text-gray-400">-</span> : currentVal}
        copyValue={!isEmptyVal && typeof currentVal === "string" ? currentVal : ""}
        isEditing={isSecEditing}
        editValue={!isEmptyVal && typeof currentVal === "string" ? currentVal : ""}
        onEditChange={(newVal) => handleFieldChange(sectionId, label, newVal)}
        multiline={multiline}
        isLast={isLast}
        options={options}
        isPublicShared={isPublicShared}
      />
    );
  };

  return (
    <div ref={containerRef} className={isPublicShared ? "w-full min-h-screen bg-transparent text-gray-900 flex flex-col font-sans" : "w-full h-full flex-1 min-h-0 bg-white text-gray-900 flex flex-col font-sans selection:bg-[#BE9662]/20 overflow-hidden"}>
      
      {/* Header Container: 100% full-width fixed bar at the top for public shared page */}
      {isPublicShared ? (
        <header className="fixed top-0 left-0 right-0 w-full z-40 bg-white select-none shadow-none">
          {/* Row 1: Logo & Actions (100% full-width bar with 1px solid border, no shadow, boxed 1280px content) */}
          {showTopNavbar && (
            <div className="w-full border-b border-gray-200 h-12 bg-white">
              <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 xl:px-0 h-12 flex items-center justify-between">
                <div className="flex items-center h-full">
                  <a 
                    href="/"
                    className="flex items-center select-none group focus:outline-none"
                    title="Acasă - brokr"
                  >
                    <span className="font-title text-[22px] font-semibold tracking-tight text-[#051D35] leading-none flex items-center">
                      brokr<span className="text-[#BE9662]">.</span>
                    </span>
                  </a>
                </div>

                <div className="flex items-center gap-2 h-full shrink-0">
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer select-none group"
                    title="Distribuie proprietatea prin aplicația nativă a dispozitivului"
                  >
                    <Share2 size={17} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Row 2: Jump Links toolbar (100% full-width bar with 1px solid border, NO shadow, boxed 1280px content) */}
          <div className="w-full border-b border-gray-200 h-10 bg-white">
            <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 xl:px-0 h-10 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar py-1">
                {visiblePublicNavSections.map((sect) => {
                  const Icon = sect.icon;
                  const isActive = activeSection === sect.id;

                  return (
                    <button
                      key={sect.id}
                      type="button"
                      onClick={() => scrollToSection(sect.id)}
                      className={`h-7 px-3 flex items-center gap-2 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer group font-sans ${
                        isActive
                          ? "bg-[#051D35] text-white font-medium shadow-xs"
                          : "text-gray-600 hover:text-[#051D35] hover:bg-gray-100"
                      }`}
                    >
                      <Icon size={14} className={isActive ? "text-[#BE9662]" : "text-gray-500 group-hover:text-[#051D35] transition-colors"} />
                      <span>{sect.id === "photos" ? "Poze" : sect.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </header>
      ) : (
        <>
          {/* Top Navbar for modal/internal view */}
          {showTopNavbar && (
            <nav className="h-12 shrink-0 bg-white border-b border-gray-200 select-none z-30">
              <div className="w-full px-4 h-12 flex items-center justify-between">
                <div className="flex items-center h-full">
                  <span className="font-title text-[22px] font-semibold tracking-tight text-[#051D35] leading-none flex items-center">
                    brokr<span className="text-[#BE9662]">.</span>
                  </span>
                </div>

                <div className="flex items-center gap-2 h-full shrink-0">
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-gray-900 transition-colors shrink-0 cursor-pointer select-none group"
                    title="Tipărește oferta"
                  >
                    <Printer size={17} className="text-gray-500 group-hover:text-gray-900 transition-colors" />
                  </button>

                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer select-none group"
                    title="Distribuie proprietatea"
                  >
                    <Share2 size={17} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                  </button>
                </div>
              </div>
            </nav>
          )}

          {/* Page Submenu Bar (same design as list pages with cards) */}
          <MolPageSubmenuBar surface="muted" className="select-none z-20">
            <div className="flex items-center gap-2.5 min-w-0 overflow-x-auto no-scrollbar">
              {submenuLeftContent}
            </div>
            <div className="flex items-center gap-2 shrink-0">
                {onDelete && (
                  <button 
                    type="button"
                    onClick={onDelete}
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 text-gray-500 hover:text-red-600 transition-colors shrink-0 cursor-pointer shadow-2xs group"
                    title="Mută în Șterse"
                  >
                    <Trash2 size={14} className="text-gray-500 group-hover:text-red-600 transition-colors" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handlePrint}
                  className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer shadow-2xs group"
                  title="Tipărește oferta"
                >
                  <Printer size={14} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer shadow-2xs group"
                  title="Distribuie proprietatea prin aplicația nativă a dispozitivului"
                >
                  <Share2 size={14} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                </button>

                {publicShareUrl && (
                  <a
                    href={publicShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer shadow-2xs group"
                    title="Deschide pagina publică a leadului"
                  >
                    <Globe size={14} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                  </a>
                )}

                {sanitizeExternalHttpUrl(lead?.url) ? (
                  <a
                    href={sanitizeExternalHttpUrl(lead?.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-[#051D35] transition-colors shrink-0 cursor-pointer shadow-2xs group"
                    title="Deschide anunțul sursă extern"
                  >
                    <ExternalLink size={14} className="text-gray-500 group-hover:text-[#051D35] transition-colors" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-300 cursor-not-allowed shrink-0"
                    title="Fără link sursă extern"
                  >
                    <ExternalLink size={14} className="text-gray-300" />
                  </button>
                )}

                {onAddActivity && (
                  <button
                    type="button"
                    onClick={onAddActivity}
                    className="h-7 px-3 flex items-center gap-2 text-xs font-medium bg-[#051D35] hover:bg-[#0a2b4a] text-white rounded-md transition-colors cursor-pointer shrink-0 shadow-xs group"
                    title="Adaugă activitate pentru această proprietate"
                  >
                    <Plus size={13} className="text-[#BE9662]" />
                    <span>Activitate</span>
                  </button>
                )}
            </div>
          </MolPageSubmenuBar>
        </>
      )}

      {/* Main Layout (Scrollable container below the fixed headers) */}
      {!isPublicShared ? (
        <main ref={mainScrollRef} className="w-full flex-1 min-h-0 bg-gray-50 p-0 overflow-y-auto scroll-smooth custom-scrollbar">
          <div className="max-w-6xl mx-auto p-4 sm:p-6 flex items-start gap-8 text-xs">
            {/* Left Main Content Column */}
            <div className="flex-1 min-w-0 space-y-4">
              {/* Target Internal Property Order via CriteriaDetailSections + Slots */}
              <CriteriaDetailSections
                lead={lead}
                role={internalIsRent ? "Chirias" : "Cumparator"}
                mode="property"
                detailVariant="propertyInternal"
                onUpdateLead={onUpdateLead || (() => {})}
                onBuildingTypeDisplayChange={setInternalBuildingType}
                onSectionCompletionChange={setCriteriaCompletion}
                descriptionLayout={activeDescriptionPattern}
                contacts={allContacts || contacts}
                staffMembers={staffMembers}
                properties={allProperties}
                pretConditiiSlot={
                  <div
                    id="sec-pret-conditii"
                    className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]"
                  >
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                          <BadgePercent size={16} />
                        </div>
                        <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                          Preț și condiții
                        </h2>
                      </div>
                      <SectionEditButton
                        isEditing={editingSection === "pret_conditii"}
                        isDirty={isSectionDirty("pret_conditii")}
                        onStartEdit={() => handleStartEditSection("pret_conditii")}
                        onCancel={() => handleCancelEditSection("pret_conditii")}
                        onSave={() => void handleSaveSection("pret_conditii")}
                      />
                    </div>

                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 font-sans">
                      {isRent ? (
                        <>
                          {renderRow("pret_conditii", "Preț", formattedPrice, false, false, undefined, true)}
                          {renderRow("pret_conditii", "Avans", "1 luna", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Garanție", "1 luna", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Disponibilitate", "Imediată", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Comision", defaultCommission, true, false, undefined, true)}
                        </>
                      ) : (
                        <>
                          {renderRow("pret_conditii", "Preț", formattedPrice, false, false, undefined, true)}
                          {renderRow("pret_conditii", "TVA", "Scutit de TVA / conform legislației în vigoare", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Situație juridică", "Fara probleme", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Disponibilitate", "Imediată", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Finanțare", "Credit bancar / fonduri proprii", false, false, undefined, true)}
                          {renderRow("pret_conditii", "Comision", defaultCommission, true, false, undefined, true)}
                        </>
                      )}
                    </div>
                  </div>
                }
                introducereSlot={
                  <div
                    id="sec-introducere"
                    className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]"
                  >
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                          <FileText size={16} />
                        </div>
                        <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                          Introducere
                        </h2>
                      </div>
                      <SectionEditButton
                        isEditing={editingSection === "introducere"}
                        isDirty={isSectionDirty("introducere")}
                        onStartEdit={() => handleStartEditSection("introducere")}
                        onCancel={() => handleCancelEditSection("introducere")}
                        onSave={() => void handleSaveSection("introducere")}
                      />
                    </div>

                    <div className="p-5 space-y-4 font-sans">
                      {/* Titlu proprietate */}
                      <div className="group/row relative flex flex-col min-w-0 font-sans">
                        <label
                          onClick={() => {
                            if (editingSection === "introducere") introTitleInputRef.current?.focus();
                          }}
                          className={`flex items-center gap-2 px-2 text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none ${
                            editingSection === "introducere" ? "cursor-pointer" : ""
                          }`}
                        >
                          <span>Titlu proprietate</span>
                        </label>
                        {editingSection === "introducere" ? (
                          <input
                            ref={introTitleInputRef}
                            type="text"
                            value={draftSectionData.introducere?.titlu ?? sectionData.introducere?.titlu ?? displayTitle}
                            onChange={(e) => handleFieldChange("introducere", "titlu", e.target.value)}
                            onFocus={() => setTitleFocused(true)}
                            onBlur={() => setTitleFocused(false)}
                            placeholder="Titlul proprietății afișat pe pagina publică..."
                            className={`w-full !h-9 !px-2 !py-0 rounded-md border text-[12px] leading-5 font-sans font-normal outline-none shadow-none transition-all ${
                              titleFocused
                                ? "!bg-amber-50/35 !border-[#BE9662] ring-2 ring-[#BE9662]/15 text-[#051D35]"
                                : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900"
                            }`}
                          />
                        ) : (
                          <div className="relative w-full min-h-9 px-2 py-2 rounded-md border border-transparent bg-transparent text-[12px] font-normal text-gray-900 select-text leading-5 break-words pr-8">
                            <span>{sectionData.introducere?.titlu || displayTitle || "-"}</span>
                            {(sectionData.introducere?.titlu || displayTitle) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await copyTextToClipboard(sectionData.introducere?.titlu || displayTitle);
                                  if (ok) toast.success("Copiat: Titlu proprietate");
                                  else toast.error("Nu s-a putut copia titlul.");
                                }}
                                className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-[#051D35] hover:border-gray-300 shadow-2xs transition-all absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer z-10"
                                title="Copiază Titlu proprietate"
                              >
                                <Copy size={11} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Descriere */}
                      <div className="group/row relative flex flex-col min-w-0 font-sans">
                        <label
                          onClick={() => {
                            if (editingSection === "introducere") introTextareaRef.current?.focus();
                          }}
                          className={`flex items-center gap-2 px-2 text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none ${
                            editingSection === "introducere" ? "cursor-pointer" : ""
                          }`}
                        >
                          <span>Descriere</span>
                        </label>
                        {editingSection === "introducere" ? (
                          <textarea
                            ref={introTextareaRef}
                            rows={6}
                            value={draftSectionData.introducere?.summary ?? sectionData.introducere?.summary ?? ""}
                            onChange={(e) => handleFieldChange("introducere", "summary", e.target.value)}
                            onFocus={() => setIntroFocused(true)}
                            onBlur={() => setIntroFocused(false)}
                            placeholder="Descrierea proprietății afișată pe pagina publică..."
                            className={`w-full !px-2 !py-2 !min-h-[120px] rounded-md border text-[12px] leading-5 font-sans font-normal outline-none shadow-none resize-y transition-all ${
                              introFocused
                                ? "!bg-amber-50/35 !border-[#BE9662] ring-2 ring-[#BE9662]/15 text-[#051D35]"
                                : "bg-gray-50/90 hover:bg-gray-100/70 border-gray-200 text-gray-900"
                            }`}
                          />
                        ) : (
                          <div className="relative w-full min-h-[56px] px-2 py-2 rounded-md border border-transparent bg-transparent text-[12px] font-normal text-gray-900 select-text leading-5 whitespace-pre-wrap break-words pr-8">
                            {sectionData.introducere?.summary?.trim() ? (
                              <span>{sectionData.introducere.summary}</span>
                            ) : (
                              <span className="text-gray-400">-</span>
                            )}
                            {sectionData.introducere?.summary?.trim() && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await copyTextToClipboard(sectionData.introducere.summary);
                                  if (ok) toast.success("Copiat: Descriere");
                                  else toast.error("Nu s-a putut copia descrierea.");
                                }}
                                className="opacity-0 group-hover/row:opacity-100 flex items-center justify-center w-6 h-6 rounded-md bg-white border border-gray-200 text-gray-400 hover:text-[#051D35] hover:border-gray-300 shadow-2xs transition-all absolute right-2 top-2 cursor-pointer z-10"
                                title="Copiază Descriere"
                              >
                                <Copy size={11} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                }
              />

            {/* LAST SECTION: Galerie media */}
            <div id="sec-imagini" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs font-sans scroll-mt-[104px]">
              <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                    <Camera size={16} />
                  </div>
                  <div>
                    <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                      Galerie media
                    </h2>
                    <span className="text-[10px] text-gray-500 font-normal font-sans">
                      {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"}
                    </span>
                  </div>
                </div>
                <SectionEditButton
                  isEditing={isEditingPhotos}
                  isDirty={isPhotosDirty}
                  onStartEdit={() => setIsEditingPhotos(true)}
                  onCancel={handleCancelPhotos}
                  onSave={handleSavePhotos}
                  disabled={isSavingPhotos}
                />
              </div>

              <div
                className="relative p-5 space-y-3 font-sans select-none"
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.types.includes("Files")) setIsDraggingOverCard(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.types.includes("Files")) setIsDraggingOverCard(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsDraggingOverCard(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOverCard(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleAddPhotoFiles(e.dataTransfer.files);
                  }
                }}
              >
                {isDraggingOverCard && (
                  <div className="absolute inset-0 bg-[#051D35]/85 backdrop-blur-xs z-30 flex flex-col items-center justify-center text-white pointer-events-none p-4 text-center border-2 border-dashed border-[#BE9662] transition-all">
                    <div className="w-12 h-12 rounded-full bg-[#BE9662]/20 text-[#BE9662] flex items-center justify-center mb-2 animate-bounce">
                      <Upload size={24} />
                    </div>
                    <p className="font-title text-sm font-semibold tracking-wide">Plasează fotografiile aici</p>
                    <p className="text-xs text-gray-300 mt-1">Trage fișierele pentru a le adăuga în galerie</p>
                  </div>
                )}

                <input
                  ref={photoFileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files) {
                      handleAddPhotoFiles(e.target.files);
                    }
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                {/* Main large photo carousel preview */}
                <div className="relative aspect-[16/10] sm:aspect-[16/9] max-h-[420px] w-full bg-gray-100 rounded-lg group select-none overflow-hidden border border-gray-200">
                  {imagesList.length > 0 ? (
                    <>
                      <img
                        src={getThumbnailImageUrl(imagesList[carouselIndex] || imagesList[0], 1000)}
                        alt={`${displayTitle} - foto ${carouselIndex + 1}`}
                        decoding="async"
                        onClick={() => { setSelectedPhotoIndex(carouselIndex); setIsGalleryOpen(true); }}
                        className="w-full h-full object-cover cursor-pointer group-hover:scale-102 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />

                      <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
                        {isEditingPhotos && imagesList.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const idxToDelete = carouselIndex;
                              setImagesList(prev => prev.filter((_, i) => i !== idxToDelete));
                              setIsPhotosDirty(true);
                              if (carouselIndex >= imagesList.length - 1) {
                                setCarouselIndex(Math.max(0, imagesList.length - 2));
                              }
                            }}
                            className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                            title="Șterge fotografia curentă"
                          >
                            <X size={11} />
                            <span>Șterge</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => { setSelectedPhotoIndex(carouselIndex); setIsGalleryOpen(true); }}
                          className="h-7 px-2 rounded-md bg-black/65 hover:bg-black/85 text-white text-[11px] font-normal backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer tabular-nums"
                          title="Deschide galeria completă"
                        >
                          <Camera size={11} className="text-[#BE9662]" />
                          <span>{carouselIndex + 1} / {imagesList.length}</span>
                        </button>
                      </div>

                      {imagesList.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCarouselIndex((prev) => (prev === 0 ? imagesList.length - 1 : prev - 1));
                            }}
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                            title="Fotografia anterioară"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCarouselIndex((prev) => (prev === imagesList.length - 1 ? 0 : prev + 1));
                            }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                            title="Fotografia următoare"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-2 p-4 text-center">
                      <Camera size={32} className="text-gray-300" />
                      <span className="text-xs font-normal">Nicio fotografie disponibilă</span>
                    </div>
                  )}
                </div>

                {/* Thumbnails Slots & Pagination */}
                <div className="space-y-2 pt-1">
                  {imagesList.length > 4 && (
                    <div className="flex items-center justify-between text-[11px] text-gray-500 font-sans px-1">
                      <span>Sloturi {slotPage * 4 + 1} - {Math.min((slotPage + 1) * 4, imagesList.length)} din {imagesList.length}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={slotPage === 0}
                          onClick={() => setSlotPage(p => Math.max(0, p - 1))}
                          className="w-5 h-5 rounded flex items-center justify-center border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Sloturile anterioare"
                        >
                          <ChevronLeft size={12} />
                        </button>
                        <span className="text-[10px] px-1 tabular-nums">{slotPage + 1}/{Math.ceil(imagesList.length / 4)}</span>
                        <button
                          type="button"
                          disabled={(slotPage + 1) * 4 >= imagesList.length}
                          onClick={() => setSlotPage(p => (p + 1) * 4 < imagesList.length ? p + 1 : p)}
                          className="w-5 h-5 rounded flex items-center justify-center border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Sloturile următoare"
                        >
                          <ChevronRight size={12} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-5 gap-2">
                    {[0, 1, 2, 3].map((offset) => {
                      const actualIndex = slotPage * 4 + offset;
                      const imgUrl = imagesList[actualIndex];
                      if (imgUrl) {
                        const isSelected = carouselIndex === actualIndex;
                        const isDragTarget = dropTargetIndex === actualIndex;
                        return (
                          <div
                            key={actualIndex}
                            draggable={true}
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", String(actualIndex));
                              setDraggedSlotIndex(actualIndex);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (draggedSlotIndex !== null && draggedSlotIndex !== actualIndex) {
                                setDropTargetIndex(actualIndex);
                              }
                            }}
                            onDragLeave={() => {
                              if (dropTargetIndex === actualIndex) setDropTargetIndex(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const fromIdxStr = e.dataTransfer.getData("text/plain");
                              const fromIdx = fromIdxStr !== "" ? parseInt(fromIdxStr, 10) : draggedSlotIndex;
                              if (fromIdx !== null && !isNaN(fromIdx) && fromIdx !== actualIndex) {
                                setImagesList(prev => {
                                  const next = [...prev];
                                  const [moved] = next.splice(fromIdx, 1);
                                  next.splice(actualIndex, 0, moved);
                                  return next;
                                });
                                setIsPhotosDirty(true);
                                setIsEditingPhotos(true);
                                setCarouselIndex(actualIndex);
                              }
                              setDraggedSlotIndex(null);
                              setDropTargetIndex(null);
                            }}
                            onDragEnd={() => {
                              setDraggedSlotIndex(null);
                              setDropTargetIndex(null);
                            }}
                            onClick={() => setCarouselIndex(actualIndex)}
                            className={`relative aspect-square rounded-lg overflow-hidden border cursor-pointer transition-all group ${
                              isSelected
                                ? "border-[#BE9662] ring-2 ring-[#BE9662] shadow-xs"
                                : "border-gray-200 hover:border-gray-400"
                            } ${isDragTarget ? "scale-105 ring-2 ring-[#051D35] border-[#051D35]" : ""}`}
                            title={`Foto ${actualIndex + 1} (Trage pentru rearanjare)`}
                          >
                            <img
                              src={getThumbnailImageUrl(imgUrl, 180)}
                              alt={`Foto ${actualIndex + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover select-none"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" />
                            <span className="absolute bottom-1 left-1 px-1 py-0 rounded bg-black/60 text-white text-[9px] pointer-events-none tabular-nums">
                              {actualIndex + 1}
                            </span>
                            {isEditingPhotos && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setImagesList(prev => prev.filter((_, i) => i !== actualIndex));
                                  setIsPhotosDirty(true);
                                  if (carouselIndex >= imagesList.length - 1) {
                                    setCarouselIndex(Math.max(0, imagesList.length - 2));
                                  }
                                }}
                                className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                                title="Șterge fotografia"
                              >
                                <X size={10} />
                              </button>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div
                          key={`empty-${offset}`}
                          className="aspect-square rounded-lg border border-dashed border-gray-200 bg-gray-50/50 flex items-center justify-center text-gray-300"
                        >
                          <span className="text-[10px] text-gray-300 tabular-nums">{slotPage * 4 + offset + 1}</span>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => photoFileInputRef.current?.click()}
                      className="aspect-square rounded-lg border-2 border-dashed border-gray-300 hover:border-[#BE9662] hover:bg-amber-50/20 text-gray-400 hover:text-[#BE9662] flex items-center justify-center transition-all cursor-pointer group shadow-2xs"
                      title="Încarcă fotografii de pe dispozitiv"
                    >
                      <Plus size={20} className="group-hover:scale-125 group-hover:text-[#BE9662] transition-all duration-200" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Photo Actions Row: Watermark Regeneration + Local Real-Estate Enhancement (internal CRM only) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-2xs font-sans flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
                    <Wand2 size={16} className="text-[#BE9662]" />
                  </div>
                  <div>
                    <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
                      Curățare Watermark Fotografii
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Reprocesează toate cele {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"} ale proprietății prin inpainting pentru a ascunde watermark-urile.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRegenerateImages()}
                  disabled={isRegeneratingImages || isEnhancingImages || isEditingPhotos || imagesList.length === 0}
                  className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
                >
                  {isRegeneratingImages ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-[#BE9662]" />
                      <span>Se regenerează imaginile...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 size={14} className="text-[#BE9662]" />
                      <span>Regenerează imagini (ascunde watermark)</span>
                    </>
                  )}
                </button>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-2xs font-sans flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
                    <Sparkles size={16} className="text-[#BE9662]" />
                  </div>
                  <div>
                    <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
                      Îmbunătățire Calitate Fotografii
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Analizează toate cele {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"} ca un singur set și aplică corecții personalizate (expunere, balans de alb, recuperare umbre, reducere zgomot și claritate) pentru un aspect uniform, fără a modifica geometria camerelor.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleEnhanceImages()}
                  disabled={isEnhancingImages || isRegeneratingImages || isEditingPhotos || imagesList.length === 0}
                  className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
                >
                  {isEnhancingImages ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-[#BE9662]" />
                      <span>Se îmbunătățesc fotografiile...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} className="text-[#BE9662]" />
                      <span>Îmbunătățește toate fotografiile (Preset Pro)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

              <div className="h-[16vh] min-h-[120px] pointer-events-none" aria-hidden="true" />
            </div>

            {/* Right Jump-Link Navigation Column (no background) */}
            <aside className="hidden md:block w-52 lg:w-56 shrink-0 sticky top-6 self-start bg-transparent select-none">
              <MolSectionJumpNav
                ariaLabel="Navigare secțiuni proprietate"
                sections={internalNavSections.map((sect) => ({
                  id: sect.id,
                  label: sect.label,
                  completion: sectionCompletionMap[sect.id] ?? 0,
                }))}
                activeSectionId={activeSection}
                onSelectSection={scrollToSection}
              />
            </aside>
          </div>
        </main>
      ) : (
      <main ref={mainScrollRef} className={isPublicShared ? "w-full bg-transparent p-0 overflow-visible pt-[104px]" : "w-full flex-1 min-h-0 bg-white p-0 overflow-y-auto scroll-smooth"}>
        <div className={isPublicShared ? "w-full max-w-[1280px] mx-auto px-4 sm:px-6 xl:px-0 pb-10 space-y-4" : "grid grid-cols-1 lg:grid-cols-12 min-h-full items-start"}>
          
          {/* Main Column */}
          <div className={isPublicShared ? "w-full p-0 space-y-4" : "lg:col-span-8 p-4 sm:p-6 space-y-4 border-b lg:border-b-0 lg:border-r border-gray-200"}>

            {(() => {
              const renderPublicField = (label: string, val?: string | null) => (
                <div className="min-w-0 font-sans">
                  <div className="text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none">
                    {label}
                  </div>
                  <div className="min-h-8 py-1 text-[12px] leading-5 font-normal text-gray-900 break-words">
                    {val && val.trim() ? val.trim() : "-"}
                  </div>
                </div>
              );

              const renderPublicTags = (label: string, items: string[]) => (
                <div className="min-w-0 font-sans">
                  <div className="text-[12px] leading-4 mb-1 font-semibold text-[#051D35] select-none">
                    {label}
                  </div>
                  <div className="min-h-8 py-1 flex flex-wrap items-center gap-1.5">
                    {items.length === 0 ? (
                      <span className="text-[12px] text-gray-400 font-normal">-</span>
                    ) : (
                      items.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center px-2 py-0.5 rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal"
                        >
                          {item}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              );

              const publicCategoryLabel =
                BUILDING_CATEGORY_OPTIONS.find(
                  (opt) => opt.value === syncedCriteria.buildingType
                )?.label || syncedCriteria.buildingType;

              const formatMp = (val: string) => (val.trim() ? `${val.trim()} mp` : "-");
              const publicIntroText =
                (sectionData.introducere?.summary ?? publicSharedDescription ?? "").trim();

              const publicOtherInfo = String(
                (lead as any)?.requirements ||
                  sectionData.alteInformatii?.["Observații"] ||
                  sectionData.alteInformatii?.["Alte informații"] ||
                  ""
              ).trim();

              const resolvedSimilarProperties: SimilarPublicPropertySummary[] =
                Array.isArray(lead.similarProperties) && lead.similarProperties.length > 0
                  ? lead.similarProperties
                  : allProperties
                      .filter(
                        (p) =>
                          isPropertyRecord(p) &&
                          p.id !== lead.id &&
                          (!lead.propertyId || p.propertyId !== lead.propertyId) &&
                          getRecordTransactionSection(p) ===
                            (internalIsRent ? "Inchiriere" : "Vanzare")
                      )
                      .slice(0, 4)
                      .map((p) => ({
                        id: p.id || p.propertyId || "",
                        propertyId: p.propertyId || undefined,
                        shareCode: p.propertyId || p.id || "",
                        title: resolvePublicDisplayTitle(p),
                        price: p.price || "La cerere",
                        zone: p.zone || "",
                        categoria: p.categoria || p.buildingType || "",
                        transactionType: p.transactionType,
                        rooms: p.rooms || "",
                        usefulArea: p.usefulArea,
                        coverImage: p.coverImage || p.images?.[0] || "",
                      }));

              return (
                <>
                  {/* 1. AGENT (Full-width; strictly excludes Proprietar, Chiriaș dorit, Situație acte, Cumpărător dorit) */}
                  <div id="agent" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <UserCheck size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Agent
                      </h2>
                    </div>
                    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <ReadOnlyEntityTags
                        label="ID și nume agent"
                        items={
                          syncedCriteria.selectedAgent &&
                          (syncedCriteria.selectedAgent.name || syncedCriteria.selectedAgent.code)
                            ? [
                                {
                                  key:
                                    syncedCriteria.selectedAgent.id ||
                                    syncedCriteria.selectedAgent.code ||
                                    syncedCriteria.selectedAgent.name,
                                  code: syncedCriteria.selectedAgent.code || undefined,
                                  name:
                                    syncedCriteria.selectedAgent.name ||
                                    syncedCriteria.selectedAgent.code,
                                },
                              ]
                            : []
                        }
                      />
                      {renderPublicField("Rol", syncedCriteria.selectedAgent?.role)}
                      {renderPublicField("Telefon", syncedCriteria.selectedAgent?.phone)}
                      {renderPublicField("Email", syncedCriteria.selectedAgent?.email)}
                    </div>
                  </div>

                  {/* 2 (VANZARI ONLY): INFORMAȚII INTERMEDIERE */}
                  {!internalIsRent && (
                    <div id="intermediere" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                      <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                        <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                          <Briefcase size={16} />
                        </div>
                        <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                          Informații intermediere
                        </h2>
                      </div>
                      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                        {renderPublicField("Tip intermediere", syncedCriteria.intermediereTip)}
                        {renderPublicField("Comision intermediere", syncedCriteria.intermediereComision)}
                        {renderPublicField("Contract reprezentare", syncedCriteria.intermediereContract)}
                        {renderPublicField("Observații intermediere", syncedCriteria.intermediereObservatii)}
                      </div>
                    </div>
                  )}

                  {/* 2 / 3. PREȚ ȘI CONDIȚII */}
                  <div id="pret-conditii" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="p-5 bg-gray-50/80 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#BE9662]">
                          <BadgePercent size={13} />
                          <span>Preț și condiții</span>
                        </div>
                        <h1 className="font-title text-[19px] font-semibold text-[#051D35] leading-snug tracking-tight">
                          {sectionData.introducere?.titlu || displayTitle}
                        </h1>
                        <div className="flex items-baseline gap-2">
                          <span className="font-title text-[19px] font-semibold text-[#051D35] leading-snug tracking-tight tabular-nums">
                            {priceParts.amount} €
                          </span>
                          {priceParts.isRent && (
                            <span className="text-[14px] font-normal text-gray-500">
                              / lună
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 sm:border-l border-gray-200 sm:pl-5 py-1">
                        <span className="font-title text-[14px] font-normal text-gray-900 leading-snug tracking-tight tabular-nums">
                          ID: {exactId}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-[20px]">
                      {isRent ? (
                        <>
                          {renderPublicField("Preț", sectionData.pret_conditii?.["Preț"]?.trim() || formattedPrice)}
                          {renderPublicField("Avans", sectionData.pret_conditii?.["Avans"]?.trim())}
                          {renderPublicField("Garanție", sectionData.pret_conditii?.["Garanție"]?.trim())}
                          {renderPublicField("Disponibilitate", sectionData.pret_conditii?.["Disponibilitate"]?.trim())}
                          {renderPublicField("Comision", sectionData.pret_conditii?.["Comision"]?.trim())}
                        </>
                      ) : (
                        <>
                          {renderPublicField("Preț", sectionData.pret_conditii?.["Preț"]?.trim() || formattedPrice)}
                          {renderPublicField("TVA", sectionData.pret_conditii?.["TVA"]?.trim())}
                          {renderPublicField("Situație juridică", sectionData.pret_conditii?.["Situație juridică"]?.trim())}
                          {renderPublicField("Disponibilitate", sectionData.pret_conditii?.["Disponibilitate"]?.trim())}
                          {renderPublicField("Finanțare", sectionData.pret_conditii?.["Finanțare"]?.trim())}
                          {renderPublicField("Comision", sectionData.pret_conditii?.["Comision"]?.trim())}
                        </>
                      )}
                    </div>
                  </div>

                  {/* 3 / 4. INTRODUCERE */}
                  <div id="introducere" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <FileText size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Introducere
                      </h2>
                    </div>
                    <div className="p-5">
                      <div className="text-[12px] leading-relaxed font-normal text-gray-800 whitespace-pre-wrap break-words">
                        {publicIntroText || "-"}
                      </div>
                    </div>
                  </div>

                  {/* 4 / 5. INFORMAȚII APARTAMENT */}
                  <div id="apartament" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <Home size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        {internalSectionTitles.imobilTitle}
                      </h2>
                    </div>
                    <div className="p-5 space-y-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                        {renderPublicField("Categorie", publicCategoryLabel)}
                        {renderPublicField("Compartimentare", syncedCriteria.compartimentare)}
                        {renderPublicField("Camere", syncedCriteria.selectedRooms.join(", "))}
                        {renderPublicField("Băi", syncedCriteria.selectedBaths.join(", "))}
                        {renderPublicField("Etaj", syncedCriteria.selectedFloors.join(", "))}
                        {renderPublicField("Etaje bloc", syncedCriteria.totalFloors)}
                        {renderPublicField("Mobilare", syncedCriteria.mobilare)}
                        {renderPublicField("Utilare", syncedCriteria.utilare)}
                        {renderPublicField("Tip parcare", syncedCriteria.tipParcare)}
                        {renderPublicField("Locuri parcare", syncedCriteria.numarLocuriParcare)}
                        {renderPublicField("Țară", syncedCriteria.propertyCountry || "România")}
                        {renderPublicField("Oraș", syncedCriteria.propertyCity)}
                      </div>

                      {renderPublicTags("Zone preferate", syncedCriteria.zoneList)}

                      <DashedAccordionDivider className="-mx-5 w-[calc(100%+2.5rem)]" />

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                        {renderPublicField("Anul construcției minim", syncedCriteria.anConstructieMin)}
                        {renderPublicField("Anul construcției maxim", syncedCriteria.anConstructieMax)}
                        {renderPublicField("Suprafață utilă minimă (mp)", formatMp(syncedCriteria.suprafataUtilaMin))}
                        {renderPublicField("Suprafață utilă maximă (mp)", formatMp(syncedCriteria.suprafataUtilaMax))}
                        {renderPublicField("Suprafață construită minimă (mp)", formatMp(syncedCriteria.suprafataConstruitaMin))}
                        {renderPublicField("Suprafață construită maximă (mp)", formatMp(syncedCriteria.suprafataConstruitaMax))}
                        {renderPublicField("Sursă încălzire", syncedCriteria.sistemIncalzire)}
                        {renderPublicField("Metodă încălzire", syncedCriteria.metodaIncalzire)}
                        {renderPublicField("Sursă răcire", syncedCriteria.sursaRacire)}
                        {renderPublicField("Metodă răcire", syncedCriteria.metodaRacire)}
                      </div>
                    </div>
                  </div>

                  {/* 5 / 6. INFORMAȚII BLOC */}
                  <div id="bloc" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <Building2 size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Informații bloc
                      </h2>
                    </div>
                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                      {renderPublicField("Lift", syncedCriteria.lift)}
                      {renderPublicField("Rampe persoane dizabilități", syncedCriteria.rampeDizabilitati)}
                      {renderPublicField("Acces", syncedCriteria.blocAcces)}
                      {renderPublicTags("Spații", syncedCriteria.blocSpatiiList)}
                      {renderPublicTags("Dotări", syncedCriteria.blocDotariList)}
                      {renderPublicTags("Servicii", syncedCriteria.blocServiciiList)}
                    </div>
                  </div>

                  {/* 6 / 7. INFORMAȚII CARTIER */}
                  <div id="imprejurimi" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <Compass size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Informații cartier
                      </h2>
                    </div>
                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                      {renderPublicField("Educație", syncedCriteria.imprejurimiEducatie)}
                      {renderPublicField("Comerț", syncedCriteria.imprejurimiComert)}
                      {renderPublicField("Benzinării", syncedCriteria.imprejurimiBenzinarii)}
                      {renderPublicField("Sănătate", syncedCriteria.imprejurimiSanatate)}
                      {renderPublicField("Relaxare", syncedCriteria.imprejurimiRelaxare)}
                      {renderPublicField("Divertisment", syncedCriteria.imprejurimiDivertisment)}
                      {renderPublicField("Obiective", syncedCriteria.imprejurimiObiective)}
                    </div>
                  </div>

                  {/* 7 / 8. INFORMAȚII TRANSPORT */}
                  <div id="transport" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <Bus size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Informații transport
                      </h2>
                    </div>
                    <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
                      {renderPublicTags("Tramvaie", syncedCriteria.transportTramvaie)}
                      {renderPublicTags("Autobuze", syncedCriteria.transportAutobuze)}
                      {renderPublicTags("Troleibuze", syncedCriteria.transportTroleibuze)}
                      {renderPublicTags("Metrou", syncedCriteria.transportMetrou)}
                    </div>
                  </div>

                  {/* 8 / 9. ALTE INFORMAȚII (public-safe only — never private owner notes) */}
                  <div id="alte-informatii" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                      <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                        <FileText size={16} />
                      </div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Alte informații
                      </h2>
                    </div>
                    <div className="p-5">
                      <div className="text-[12px] leading-relaxed font-normal text-gray-800 whitespace-pre-wrap break-words">
                        {publicOtherInfo || "-"}
                      </div>
                    </div>
                  </div>

                  {/* 9 / 10. GALERIE MEDIA */}
                  <div id="photos" className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[104px] font-sans">
                    <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between gap-3 select-none">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                          <Camera size={16} />
                        </div>
                        <div>
                          <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                            Galerie media
                          </h2>
                          <span className="text-[10px] text-gray-500 font-normal">
                            {allImages.length} {allImages.length === 1 ? "fotografie" : "fotografii"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="p-5">
                      {allImages.length > 0 ? (
                        <div
                          className={`w-full h-[50vh] lg:h-[420px] rounded-xl overflow-hidden grid ${
                            isPublicShared ? "grid-cols-3 md:grid-cols-4" : "grid-cols-4"
                          } grid-rows-1 gap-2 bg-gray-100 select-none`}
                        >
                          <div
                            onClick={() => openLightboxAt(0)}
                            className="col-span-2 relative h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
                          >
                            {isPublicShared ? (
                              <ProtectedPublicImage
                                src={getThumbnailImageUrl(allImages[0], 1280)}
                                alt={`${displayTitle} - foto principală`}
                                fit="cover"
                                priority="high"
                                onAuthExpired={onRefreshPublicProperty}
                                className="group-hover:scale-102 transition-transform duration-300"
                              />
                            ) : (
                              <img
                                src={getThumbnailImageUrl(allImages[0], 1000)}
                                alt={`${displayTitle} - foto principală`}
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                                referrerPolicy="no-referrer"
                              />
                            )}
                          </div>

                          <div className="col-span-1 grid grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-2 h-full min-h-0">
                            <div
                              onClick={() => openLightboxAt(1)}
                              className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
                            >
                              {isPublicShared ? (
                                <ProtectedPublicImage
                                  src={getThumbnailImageUrl(allImages[1] || allImages[0], allImages[1] ? 640 : 1280)}
                                  alt={`${displayTitle} - foto 2`}
                                  fit="cover"
                                  onAuthExpired={onRefreshPublicProperty}
                                  className="group-hover:scale-102 transition-transform duration-300"
                                />
                              ) : (
                                <img
                                  src={getThumbnailImageUrl(allImages[1] || allImages[0], 560)}
                                  alt={`${displayTitle} - foto 2`}
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </div>
                            <div
                              onClick={() => openLightboxAt(2)}
                              className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
                            >
                              {isPublicShared ? (
                                <ProtectedPublicImage
                                  src={getThumbnailImageUrl(allImages[2] || allImages[0], allImages[2] ? 640 : 1280)}
                                  alt={`${displayTitle} - foto 3`}
                                  fit="cover"
                                  onAuthExpired={onRefreshPublicProperty}
                                  className="group-hover:scale-102 transition-transform duration-300"
                                />
                              ) : (
                                <img
                                  src={getThumbnailImageUrl(allImages[2] || allImages[0], 560)}
                                  alt={`${displayTitle} - foto 3`}
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                              {isPublicShared && (
                                <div className="flex md:hidden absolute inset-0 bg-black/55 group-hover:bg-black/65 transition-colors flex-col items-center justify-center text-center p-2 cursor-pointer z-10">
                                  <span className="text-white text-xs sm:text-sm font-semibold underline underline-offset-4 decoration-2 font-sans tracking-wide leading-tight">
                                    Toate imaginile ({allImages.length})
                                  </span>
                                  {allImages.length > 3 && (
                                    <span className="text-gray-200 text-[11px] sm:text-xs mt-1 font-normal font-sans">
                                      +{allImages.length - 2} imagini
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div
                            className={`${
                              isPublicShared ? "hidden md:grid" : "grid"
                            } col-span-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-2 h-full min-h-0`}
                          >
                            <div
                              onClick={() => openLightboxAt(3)}
                              className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
                            >
                              {isPublicShared ? (
                                <ProtectedPublicImage
                                  src={getThumbnailImageUrl(allImages[3] || allImages[0], allImages[3] ? 640 : 1280)}
                                  alt={`${displayTitle} - foto 4`}
                                  fit="cover"
                                  onAuthExpired={onRefreshPublicProperty}
                                  className="group-hover:scale-102 transition-transform duration-300"
                                />
                              ) : (
                                <img
                                  src={getThumbnailImageUrl(allImages[3] || allImages[0], 560)}
                                  alt={`${displayTitle} - foto 4`}
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </div>
                            <div
                              onClick={() => openLightboxAt(4)}
                              className="relative w-full h-full min-h-0 overflow-hidden cursor-pointer group bg-gray-200"
                            >
                              {isPublicShared ? (
                                <ProtectedPublicImage
                                  src={getThumbnailImageUrl(allImages[4] || allImages[0], allImages[4] ? 640 : 1280)}
                                  alt={`${displayTitle} - foto 5`}
                                  fit="cover"
                                  onAuthExpired={onRefreshPublicProperty}
                                  className="group-hover:scale-102 transition-transform duration-300"
                                />
                              ) : (
                                <img
                                  src={getThumbnailImageUrl(allImages[4] || allImages[0], 560)}
                                  alt={`${displayTitle} - foto 5`}
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-102 transition-transform duration-300"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                              <div className="absolute inset-0 bg-black/55 group-hover:bg-black/65 transition-colors flex flex-col items-center justify-center text-center p-2 cursor-pointer z-10">
                                <span className="text-white text-sm sm:text-base md:text-lg font-semibold underline underline-offset-4 decoration-2 font-sans tracking-wide">
                                  Toate imaginile ({allImages.length})
                                </span>
                                {allImages.length > 5 && (
                                  <span className="text-gray-200 text-[11px] sm:text-xs mt-1 font-normal font-sans">
                                    +{allImages.length - 4} imagini
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="py-8 text-center rounded-lg border border-dashed border-gray-200 bg-gray-50 text-xs text-gray-500">
                          Nu există fotografii disponibile momentan.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 10 / 11. PROPRIETĂȚI SIMILARE (Evidențiată la final) */}
                  <SimilarPropertiesSection
                    items={resolvedSimilarProperties}
                    isRent={internalIsRent}
                    onAuthExpired={onRefreshPublicProperty}
                  />
                </>
              );
            })()}

            {/* Bottom action cards for watermark regeneration and local real-estate photo enhancement (internal CRM only) */}
            {!isPublicShared && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-xs font-sans flex flex-col justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
                      <Wand2 size={16} className="text-[#BE9662]" />
                    </div>
                    <div>
                      <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Curățare Watermark Fotografii
                      </h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Reprocesează toate cele {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"} ale proprietății prin inpainting pentru a ascunde watermark-urile.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateImages()}
                    disabled={isRegeneratingImages || isEnhancingImages || isEditingPhotos || imagesList.length === 0}
                    className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
                  >
                    {isRegeneratingImages ? (
                      <>
                        <Loader2 size={14} className="animate-spin text-[#BE9662]" />
                        <span>Se regenerează imaginile...</span>
                      </>
                    ) : (
                      <>
                        <Wand2 size={14} className="text-[#BE9662]" />
                        <span>Regenerează imagini (ascunde watermark)</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-xs font-sans flex flex-col justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
                      <Sparkles size={16} className="text-[#BE9662]" />
                    </div>
                    <div>
                      <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Îmbunătățire Calitate Fotografii
                      </h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Analizează toate cele {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"} ca un singur set și aplică corecții personalizate (expunere, balans de alb, recuperare umbre, reducere zgomot și claritate) pentru un aspect uniform, fără a modifica geometria camerelor.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleEnhanceImages()}
                    disabled={isEnhancingImages || isRegeneratingImages || isEditingPhotos || imagesList.length === 0}
                    className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
                  >
                    {isEnhancingImages ? (
                      <>
                        <Loader2 size={14} className="animate-spin text-[#BE9662]" />
                        <span>Se îmbunătățesc fotografiile...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} className="text-[#BE9662]" />
                        <span>Îmbunătățește toate fotografiile (Preset Pro)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Bottom spacing ensuring smooth scrolling and precise alignment for all jump links */}
            <div className={isPublicShared ? "h-[calc(100vh-104px)] pointer-events-none" : "h-[20vh] min-h-[160px] pointer-events-none"} aria-hidden="true" />

          </div>

          {/* Right Column: Sticky Sidebar with Owner Card first, then Property Carousel, Price, Title & Share - STRICTLY EXCLUDED on isPublicShared */}
          {!isPublicShared && (
            <div className="lg:col-span-4 p-4 sm:p-6 space-y-4 lg:sticky lg:top-0">
            
            {/* OWNER CARD (FIRST IN RIGHT COLUMN) - STRICTLY VISIBLE ONLY INTERNALLY IN CRM (!isPublicShared) */}
            {!isPublicShared && (
              <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs font-sans">
                <div className="px-6 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                      <User size={16} />
                    </div>
                    <div>
                      <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                        Date Proprietar
                      </h2>
                      <span className="text-[10px] text-gray-500 font-normal font-sans">
                        Privat CRM • Confidențial
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-600 bg-gray-100 px-2 py-1 rounded border border-gray-200">
                    <Lock size={10} className="text-gray-400" />
                    Ascuns pe share
                  </span>
                </div>

                <div className="p-5 space-y-4 text-[12px] font-sans">
                  <div>
                    <span className="text-[12px] font-semibold text-[#051D35] block mb-1 font-sans">
                      Nume Proprietar
                    </span>
                    <span className="font-normal text-gray-900 text-[12px] font-sans">
                      {lead.ownerName || "Nespecificat"}
                    </span>
                  </div>

                  <div>
                    <span className="text-[12px] font-semibold text-[#051D35] block mb-1 font-sans">
                      Telefon Direct
                    </span>
                    {lead.ownerPhone ? (
                      <div className="flex items-center gap-2">
                        <a 
                          href={`tel:${lead.ownerPhone}`}
                          className="text-[12px] font-normal text-[#051D35] hover:underline flex items-center gap-1 font-sans tabular-nums"
                        >
                          <Phone size={13} className="text-[#BE9662]" />
                          {lead.ownerPhone}
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyOwnerPhone}
                          className="p-1 text-gray-400 hover:text-gray-700 rounded transition-colors cursor-pointer"
                          title="Copiază telefon proprietar"
                        >
                          {copiedOwnerPhone ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[12px] text-gray-400 font-normal italic font-sans">Nu este specificat</span>
                    )}
                  </div>

                  {lead.ownerPhone && (
                    <div className="pt-2 border-t border-gray-100 flex gap-2 font-sans">
                      <a
                        href={`tel:${lead.ownerPhone.replace(/[^0-9+]/g, "")}`}
                        className="flex-1 h-8 rounded bg-[#051D35] text-white font-medium text-xs flex items-center justify-center gap-1 hover:bg-[#0a2b4a] transition-colors"
                      >
                        <Phone size={11} className="text-[#BE9662]" />
                        <span>Apelează</span>
                      </a>
                      <a
                        href={`https://wa.me/4${lead.ownerPhone.replace(/[^0-9]/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 h-8 rounded bg-emerald-600 text-white font-medium text-xs flex items-center justify-center gap-1 hover:bg-emerald-700 transition-colors"
                      >
                        <MessageSquare size={11} />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  )}

                  <p className="text-[10px] text-gray-400 font-normal italic pt-1 font-sans">
                    * Aceste date sunt confidențiale și sunt vizibile exclusiv consultanților agenției, nu apar pe link-ul distribuit clienților.
                  </p>
                </div>
              </div>
            )}

            {/* PROPERTY PHOTOS CARD: Standardized Card Header & Inline Drag-and-Drop / Browse */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs font-sans">
              {/* Standardized Card Header */}
              <div className="px-6 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                    <Camera size={16} />
                  </div>
                  <div>
                    <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                      Fotografii Imobil
                    </h2>
                    <span className="text-[10px] text-gray-500 font-normal font-sans">
                      {imagesList.length} {imagesList.length === 1 ? "fotografie" : "fotografii"}
                    </span>
                  </div>
                </div>
                <SectionEditButton
                  isEditing={isEditingPhotos}
                  isDirty={isPhotosDirty}
                  onStartEdit={() => setIsEditingPhotos(true)}
                  onCancel={handleCancelPhotos}
                  onSave={handleSavePhotos}
                  disabled={isSavingPhotos}
                />
              </div>

              {/* Card Content with Drag & Drop over card area */}
              <div
                className="relative p-5 space-y-3 font-sans select-none"
                onDragEnter={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.types.includes("Files")) setIsDraggingOverCard(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.types.includes("Files")) setIsDraggingOverCard(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsDraggingOverCard(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOverCard(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleAddPhotoFiles(e.dataTransfer.files);
                  }
                }}
              >
                {/* Drag and hold active overlay on content area */}
                {isDraggingOverCard && (
                  <div className="absolute inset-0 bg-[#051D35]/85 backdrop-blur-xs z-30 flex flex-col items-center justify-center text-white pointer-events-none p-4 text-center border-2 border-dashed border-[#BE9662] transition-all">
                    <div className="w-12 h-12 rounded-full bg-[#BE9662]/20 text-[#BE9662] flex items-center justify-center mb-2 animate-bounce">
                      <Upload size={24} />
                    </div>
                    <p className="font-title text-sm font-semibold tracking-wide">Plasează fotografiile aici</p>
                    <p className="text-xs text-gray-300 mt-1">Trage fișierele pentru a le adăuga în galerie</p>
                  </div>
                )}

                {/* Hidden file input for browsing */}
                <input
                  ref={photoFileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files) {
                      handleAddPhotoFiles(e.target.files);
                    }
                    e.target.value = "";
                  }}
                  className="hidden"
                />

                {/* Main large photo carousel preview */}
                <div className="relative aspect-[4/3] bg-gray-100 rounded-lg group select-none overflow-hidden border border-gray-200">
                  {imagesList.length > 0 ? (
                    <>
                      <img 
                        src={getThumbnailImageUrl(imagesList[carouselIndex] || imagesList[0], 720)} 
                        alt={`${displayTitle} - foto ${carouselIndex + 1}`}
                        decoding="async"
                        onClick={() => { setSelectedPhotoIndex(carouselIndex); setIsGalleryOpen(true); }}
                        className="w-full h-full object-cover cursor-pointer group-hover:scale-102 transition-transform duration-300" 
                        referrerPolicy="no-referrer"
                      />

                      {/* Counter Badge & Actions */}
                      <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
                        {isEditingPhotos && imagesList.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const idxToDelete = carouselIndex;
                              setImagesList(prev => prev.filter((_, i) => i !== idxToDelete));
                              setIsPhotosDirty(true);
                              if (carouselIndex >= imagesList.length - 1) {
                                setCarouselIndex(Math.max(0, imagesList.length - 2));
                              }
                            }}
                            className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-sans font-medium backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                            title="Șterge fotografia curentă"
                          >
                            <X size={11} />
                            <span>Șterge</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => { setSelectedPhotoIndex(carouselIndex); setIsGalleryOpen(true); }}
                          className="h-7 px-2 rounded-md bg-black/65 hover:bg-black/85 text-white text-[11px] font-normal backdrop-blur-xs flex items-center gap-1 transition-colors cursor-pointer tabular-nums"
                          title="Deschide galeria completă"
                        >
                          <Camera size={11} className="text-[#BE9662]" />
                          <span>{carouselIndex + 1} / {imagesList.length}</span>
                        </button>
                      </div>

                      {/* Prev / Next Buttons */}
                      {imagesList.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCarouselIndex((prev) => (prev === 0 ? imagesList.length - 1 : prev - 1));
                            }}
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                            title="Fotografia anterioară"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCarouselIndex((prev) => (prev === imagesList.length - 1 ? 0 : prev + 1));
                            }}
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center opacity-80 sm:opacity-0 group-hover:opacity-100 transition-all cursor-pointer backdrop-blur-xs shadow-sm z-10"
                            title="Fotografia următoare"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-2 p-4 text-center">
                      <Camera size={32} className="text-gray-300" />
                      <span className="text-xs font-normal">Nicio fotografie disponibilă</span>
                    </div>
                  )}
                </div>

                {/* Thumbnails Slots & Pagination */}
                <div className="space-y-2 pt-1">
                  {imagesList.length > 4 && (
                    <div className="flex items-center justify-between text-[11px] text-gray-500 font-sans px-1">
                      <span>Sloturi {slotPage * 4 + 1} - {Math.min((slotPage + 1) * 4, imagesList.length)} din {imagesList.length}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={slotPage === 0}
                          onClick={() => setSlotPage(p => Math.max(0, p - 1))}
                          className="w-5 h-5 rounded flex items-center justify-center border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Sloturile anterioare"
                        >
                          <ChevronLeft size={12} />
                        </button>
                        <span className="text-[10px] px-1 tabular-nums">{slotPage + 1}/{Math.ceil(imagesList.length / 4)}</span>
                        <button
                          type="button"
                          disabled={(slotPage + 1) * 4 >= imagesList.length}
                          onClick={() => setSlotPage(p => (p + 1) * 4 < imagesList.length ? p + 1 : p)}
                          className="w-5 h-5 rounded flex items-center justify-center border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Sloturile următoare"
                        >
                          <ChevronRight size={12} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 5-slot grid: 4 photo slots + 1 fixed browse slot */}
                  <div className="grid grid-cols-5 gap-2">
                    {[0, 1, 2, 3].map((offset) => {
                      const actualIndex = slotPage * 4 + offset;
                      const imgUrl = imagesList[actualIndex];
                      if (imgUrl) {
                        const isSelected = carouselIndex === actualIndex;
                        const isDragTarget = dropTargetIndex === actualIndex;
                        return (
                          <div
                            key={actualIndex}
                            draggable={true}
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", String(actualIndex));
                              setDraggedSlotIndex(actualIndex);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (draggedSlotIndex !== null && draggedSlotIndex !== actualIndex) {
                                setDropTargetIndex(actualIndex);
                              }
                            }}
                            onDragLeave={() => {
                              if (dropTargetIndex === actualIndex) setDropTargetIndex(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const fromIdxStr = e.dataTransfer.getData("text/plain");
                              const fromIdx = fromIdxStr !== "" ? parseInt(fromIdxStr, 10) : draggedSlotIndex;
                              if (fromIdx !== null && !isNaN(fromIdx) && fromIdx !== actualIndex) {
                                setImagesList(prev => {
                                  const next = [...prev];
                                  const [moved] = next.splice(fromIdx, 1);
                                  next.splice(actualIndex, 0, moved);
                                  return next;
                                });
                                setIsPhotosDirty(true);
                                setIsEditingPhotos(true);
                                setCarouselIndex(actualIndex);
                              }
                              setDraggedSlotIndex(null);
                              setDropTargetIndex(null);
                            }}
                            onDragEnd={() => {
                              setDraggedSlotIndex(null);
                              setDropTargetIndex(null);
                            }}
                            onClick={() => setCarouselIndex(actualIndex)}
                            className={`relative aspect-square rounded-lg overflow-hidden border cursor-pointer transition-all group ${
                              isSelected 
                                ? "border-[#BE9662] ring-2 ring-[#BE9662] shadow-xs" 
                                : "border-gray-200 hover:border-gray-400"
                            } ${isDragTarget ? "scale-105 ring-2 ring-[#051D35] border-[#051D35]" : ""}`}
                            title={`Foto ${actualIndex + 1} (Trage pentru rearanjare)`}
                          >
                            <img
                              src={getThumbnailImageUrl(imgUrl, 180)}
                              alt={`Foto ${actualIndex + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover select-none"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" />
                            <span className="absolute bottom-1 left-1 px-1 py-0 rounded bg-black/60 text-white text-[9px] pointer-events-none tabular-nums">
                              {actualIndex + 1}
                            </span>
                            {isEditingPhotos && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setImagesList(prev => prev.filter((_, i) => i !== actualIndex));
                                  setIsPhotosDirty(true);
                                  if (carouselIndex >= imagesList.length - 1) {
                                    setCarouselIndex(Math.max(0, imagesList.length - 2));
                                  }
                                }}
                                className="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-xs"
                                title="Șterge fotografia"
                              >
                                <X size={10} />
                              </button>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div
                          key={`empty-${offset}`}
                          className="aspect-square rounded-lg border border-dashed border-gray-200 bg-gray-50/50 flex items-center justify-center text-gray-300"
                        >
                          <span className="text-[10px] text-gray-300 tabular-nums">{slotPage * 4 + offset + 1}</span>
                        </div>
                      );
                    })}

                    {/* Slot 5: Fixed Browse Button */}
                    <button
                      type="button"
                      onClick={() => photoFileInputRef.current?.click()}
                      className="aspect-square rounded-lg border-2 border-dashed border-gray-300 hover:border-[#BE9662] hover:bg-amber-50/20 text-gray-400 hover:text-[#BE9662] flex items-center justify-center transition-all cursor-pointer group shadow-2xs"
                      title="Încarcă fotografii de pe dispozitiv"
                    >
                      <Plus size={20} className="group-hover:scale-125 group-hover:text-[#BE9662] transition-all duration-200" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* LINK ACCES PUBLIC - Standardized Card Header */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs font-sans">
              <div className="px-6 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between select-none">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center font-semibold">
                    <Share2 size={16} />
                  </div>
                  <div>
                    <h2 className="font-title text-[12px] font-semibold text-[#051D35]">
                      Link Acces Public
                    </h2>
                    <span className="text-[10px] text-emerald-700 font-normal font-sans">
                      Fără date proprietar
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-2 font-sans">
                <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded p-1 pl-2">
                  <span className="text-[12px] text-gray-600 font-normal truncate flex-1 select-all font-sans">
                    {publicShareUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="h-7 px-3 rounded text-[11px] font-semibold bg-[#051D35] text-white hover:bg-[#0a2b4a] transition-colors shrink-0 cursor-pointer font-sans flex items-center gap-1"
                    title="Deschide aplicația nativă pentru distribuire"
                  >
                    <Share2 size={11} className="text-[#BE9662]" />
                    <span>Distribuie</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="h-7 px-3 rounded text-[11px] font-medium bg-white text-gray-700 hover:bg-gray-100 border border-gray-200 transition-colors shrink-0 cursor-pointer font-sans"
                    title="Copiază linkul"
                  >
                    {isCopied ? "Copiat" : "Copiază"}
                  </button>
                </div>
              </div>
            </div>

            {/* Phase 7 External Portal Publishing Panel (feature-flagged OFF in Production) */}
            {(lead.id || lead.propertyId) && (
              <OrgPortalPublishingPanel propertyId={lead.id || lead.propertyId || ""} />
            )}

          </div>
        )}

        </div>
      </main>
      )}

      {/* Back to Top Button: Square button on the right side with arrow up icon */}
      {isPublicShared && showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-6 right-6 z-40 w-10 h-10 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-[#051D35] flex items-center justify-center shadow-xs hover:shadow-sm transition-all cursor-pointer select-none group"
          title="Înapoi sus"
          aria-label="Înapoi sus"
        >
          <ArrowUp size={18} className="text-gray-600 group-hover:text-[#051D35] transition-colors" />
        </button>
      )}

      {/* Lightbox Photo Gallery Modal */}
      {isGalleryOpen && galleryImages.length > 0 && (
        <div className="fixed inset-0 z-[350] bg-black/95 backdrop-blur-md flex flex-col">
          <div className="h-14 px-6 flex items-center justify-between text-white border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold bg-white/10 px-2 py-1 rounded tabular-nums">
                {Math.min(selectedPhotoIndex, galleryImages.length - 1) + 1} / {galleryImages.length}
              </span>
              <span className="text-xs text-gray-300 hidden sm:inline truncate max-w-md">
                {displayTitle}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsGalleryOpen(false)}
              className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title="Închide galeria (Esc)"
            >
              <X size={22} />
            </button>
          </div>

          <div className="flex-1 min-h-0 relative flex items-center justify-center p-4">
            {isPublicShared ? (
              <div className="w-full h-full max-w-[90vw] max-h-full">
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(galleryImages[selectedPhotoIndex] || galleryImages[0], 1280)}
                  alt={`${displayTitle} - ${selectedPhotoIndex + 1}`}
                  fit="contain"
                  priority="high"
                  theme="dark"
                  onAuthExpired={onRefreshPublicProperty}
                  className="rounded shadow-2xl"
                />
              </div>
            ) : (
              <img 
                src={getThumbnailImageUrl(galleryImages[selectedPhotoIndex] || galleryImages[0], 1600)} 
                alt={`${displayTitle} - ${selectedPhotoIndex + 1}`}
                decoding="async"
                className="max-h-full max-w-[90vw] object-contain rounded shadow-2xl transition-all"
                referrerPolicy="no-referrer"
              />
            )}

            {galleryImages.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedPhotoIndex(prev => (prev <= 0 ? galleryImages.length - 1 : prev - 1))}
                className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
                title="Fotografia anterioară"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            {galleryImages.length > 1 && (
              <button
                type="button"
                onClick={() => setSelectedPhotoIndex(prev => (prev >= galleryImages.length - 1 ? 0 : prev + 1))}
                className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
                title="Următoarea fotografie"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          <div className="h-20 bg-black/60 border-t border-white/10 px-4 flex items-center justify-start sm:justify-center gap-2 overflow-x-auto no-scrollbar shrink-0">
            {galleryImages.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedPhotoIndex(idx)}
                className={`relative block w-14 h-12 rounded overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                  selectedPhotoIndex === idx 
                    ? "border-[#BE9662] scale-105" 
                    : "border-transparent opacity-50 hover:opacity-100"
                }`}
              >
                {isPublicShared ? (
                  <ProtectedPublicImage
                    src={getThumbnailImageUrl(img, 160)}
                    alt={`thumb-${idx}`}
                    fit="cover"
                    lazy={true}
                    theme="dark"
                    onAuthExpired={onRefreshPublicProperty}
                  />
                ) : (
                  <img src={getThumbnailImageUrl(img, 140)} alt={`thumb-${idx}`} loading="lazy" decoding="async" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
