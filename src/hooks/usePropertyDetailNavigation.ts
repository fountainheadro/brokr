import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  Briefcase,
  Building2,
  Bus,
  Camera,
  Compass,
  FileText,
  Globe,
  Home,
  MapPin,
  User,
  UserCheck,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Lead } from "../services/leadsService";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { printCurrentDocumentPage } from "../utils/pdfPrintHelper";
import { getPublicShareUrl } from "../utils/shareUtils";

export interface PropertyNavSection {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const PUBLIC_NAV_BASE: PropertyNavSection[] = [
  { id: "photos", label: "Poze", icon: Camera },
  { id: "introducere", label: "Introducere", icon: FileText },
  { id: "agent", label: "Agent", icon: UserCheck },
  { id: "pret-conditii", label: "Preț și condiții", icon: BadgePercent },
  { id: "localizare-harta", label: "Localizare", icon: MapPin },
  { id: "apartament", label: "Apartament", icon: Home },
  { id: "bloc", label: "Bloc", icon: Building2 },
  { id: "imprejurimi", label: "Cartier", icon: Compass },
  { id: "transport", label: "Transport", icon: Bus },
];

export interface UsePropertyDetailNavigationParams {
  lead: Lead;
  isPublicShared: boolean;
  internalIsRent: boolean;
  internalSectionTitles: {
    persoanaTitle: string;
    agentTitle: string;
    imobilTitle: string;
    blocTitle: string;
    imprejurimiTitle: string;
    transportTitle: string;
  };
  tenantId?: string;
  tenantSubdomain?: string;
  platformRootDomain?: string;
  displayTitle: string;
  formattedPrice: string;
}

export function usePropertyDetailNavigation({
  lead,
  isPublicShared,
  internalIsRent,
  internalSectionTitles,
  tenantId,
  tenantSubdomain,
  platformRootDomain,
  displayTitle,
  formattedPrice,
}: UsePropertyDetailNavigationParams) {
  const visiblePublicNavSections: PropertyNavSection[] = useMemo(
    () =>
      PUBLIC_NAV_BASE.map((sect) =>
        sect.id === "apartament"
          ? { ...sect, label: internalSectionTitles.imobilTitle }
          : sect
      ),
    [internalSectionTitles.imobilTitle]
  );

  const internalNavSections: PropertyNavSection[] = useMemo(() => {
    return [
      { id: "sec-agent", label: internalSectionTitles.agentTitle, icon: UserCheck },
      { id: "sec-intermediere", label: "Intermediere", icon: Briefcase },
      { id: "sec-persoana", label: internalSectionTitles.persoanaTitle, icon: User },
      {
        id: "sec-profil-locator",
        label: internalIsRent ? "Profil locator" : "Profil proprietar",
        icon: UserCheck,
      },
      {
        id: internalIsRent ? "sec-chirias-dorit" : "sec-cumparator-dorit",
        label: internalIsRent ? "Profil chiriaș" : "Profil cumpărător",
        icon: UserCheck,
      },
      { id: "sec-alte-informatii", label: "Note", icon: FileText },
      { id: "sec-pret-conditii", label: "Preț și condiții", icon: BadgePercent },
      { id: "sec-imobil", label: internalSectionTitles.imobilTitle, icon: Home },
      { id: "sec-bloc", label: internalSectionTitles.blocTitle, icon: Building2 },
      { id: "sec-imprejurimi", label: internalSectionTitles.imprejurimiTitle, icon: Compass },
      { id: "sec-transport", label: internalSectionTitles.transportTitle, icon: Bus },
      { id: "sec-publicare", label: "Publicare", icon: Globe },
      { id: "sec-localizare", label: "Localizare", icon: MapPin },
      { id: "sec-introducere", label: "Introducere", icon: FileText },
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
    isPublicShared ? visiblePublicNavSections[0]?.id || "photos" : "sec-agent"
  );
  const [showBackToTop, setShowBackToTop] = useState<boolean>(false);

  const mainScrollRef = useRef<HTMLElement>(null);
  const isManualScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const publicShareUrl =
    lead?.propertyId || lead?.id
      ? getPublicShareUrl(lead, {
          agencySubdomain: tenantSubdomain,
          rootDomain: platformRootDomain,
        })
      : "";

  // Reset active section and scroll position on property change; publish public snapshot internally
  useEffect(() => {
    setActiveSection(
      isPublicShared
        ? visiblePublicNavSections[0]?.id || "photos"
        : internalNavSections[0]?.id || "sec-agent"
    );
    if (isPublicShared) {
      window.scrollTo(0, 0);
    } else {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
      if (lead?.propertyId || lead?.id) {
        void publishPublicShareSnapshot(lead, { tenantId });
      }
    }
  }, [lead?.id, lead?.propertyId, isPublicShared, tenantId]);

  const getScrollContainer = useCallback((node: HTMLElement | null): HTMLElement | Window => {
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
  }, []);

  // Scroll-spy for public window scroll or internal scrollable container
  useEffect(() => {
    const handleScroll = () => {
      if (isManualScrollingRef.current) return;

      if (isPublicShared) {
        const scrollY =
          window.pageYOffset || document.documentElement.scrollTop || window.scrollY || 0;
        setShowBackToTop(scrollY > 200);

        const isAtBottom =
          window.innerHeight + scrollY >= document.documentElement.scrollHeight - 60;
        if (isAtBottom && visiblePublicNavSections.length > 0) {
          setActiveSection(visiblePublicNavSections[visiblePublicNavSections.length - 1].id);
          return;
        }
        if (scrollY <= 80) {
          setActiveSection(visiblePublicNavSections[0]?.id || "photos");
          return;
        }

        const headerRect = document.querySelector("header")?.getBoundingClientRect();
        const headerHeight = headerRect ? Math.max(0, headerRect.bottom) : 77;
        const sectionGap =
          parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
        const triggerLine = headerHeight + sectionGap;
        let currentSectionId = visiblePublicNavSections[0]?.id || "photos";
        for (const sect of visiblePublicNavSections) {
          const el = document.getElementById(sect.id);
          if (el && el.getBoundingClientRect().top <= triggerLine + 10) {
            currentSectionId = sect.id;
          }
        }
        setActiveSection(currentSectionId);
        return;
      }

      const scrollContainer = mainScrollRef.current;
      if (!scrollContainer) return;

      const isAtBottom =
        scrollContainer.scrollTop + scrollContainer.clientHeight >=
        scrollContainer.scrollHeight - 40;
      if (isAtBottom && internalNavSections.length > 0) {
        setActiveSection(internalNavSections[internalNavSections.length - 1].id);
        return;
      }
      if (scrollContainer.scrollTop <= 40 && internalNavSections.length > 0) {
        setActiveSection(internalNavSections[0].id);
        return;
      }

      const triggerLine = scrollContainer.getBoundingClientRect().top + 70;
      let currentSectionId = internalNavSections[0]?.id || "sec-agent";
      for (const sect of internalNavSections) {
        const el = document.getElementById(sect.id);
        if (el && el.getBoundingClientRect().top <= triggerLine) {
          currentSectionId = sect.id;
        }
      }
      setActiveSection(currentSectionId);
    };

    if (isPublicShared) {
      window.addEventListener("scroll", handleScroll, { passive: true });
      return () => {
        window.removeEventListener("scroll", handleScroll);
        if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      };
    }

    const scrollContainer = mainScrollRef.current;
    if (!scrollContainer) return;
    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      scrollContainer.removeEventListener("scroll", handleScroll);
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, [isPublicShared, internalNavSections, visiblePublicNavSections]);

  const scrollToSection = useCallback(
    (sectionId: string) => {
      setActiveSection(sectionId);
      isManualScrollingRef.current = true;
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = setTimeout(() => {
        isManualScrollingRef.current = false;
      }, 850);

      if (sectionId === "photos" || (!isPublicShared && sectionId === "sec-agent")) {
        if (isPublicShared) {
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else if (mainScrollRef.current instanceof HTMLElement) {
          mainScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      const el = document.getElementById(sectionId);
      if (!el) return;

      if (isPublicShared) {
        const headerEl = document.querySelector("header");
        const headerRect = headerEl?.getBoundingClientRect();
        const fullHeaderHeight = headerRect?.height || 96;
        const tabsOnlyHeight = 48;
        const sectionGap =
          parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
        const currentScroll =
          window.pageYOffset || document.documentElement.scrollTop || window.scrollY || 0;
        const rawTargetY = el.getBoundingClientRect().top + currentScroll;
        const isScrollingDown = rawTargetY - fullHeaderHeight > currentScroll;
        const restingHeaderHeight = isScrollingDown
          ? Math.min(fullHeaderHeight, tabsOnlyHeight)
          : fullHeaderHeight;
        const topOffset = restingHeaderHeight + sectionGap;
        const targetTop = rawTargetY - topOffset;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
        return;
      }

      const scrollContainer = mainScrollRef.current || getScrollContainer(el);
      if (scrollContainer instanceof HTMLElement) {
        const containerRect = scrollContainer.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const targetTop = scrollContainer.scrollTop + (elRect.top - containerRect.top) - 16;
        scrollContainer.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
      } else {
        const elRect = el.getBoundingClientRect().top;
        const bodyRect = document.body.getBoundingClientRect().top;
        window.scrollTo({ top: Math.max(0, elRect - bodyRect - 16), behavior: "smooth" });
      }
    },
    [getScrollContainer, isPublicShared]
  );

  const handleNativeShare = useCallback(async () => {
    if (!isPublicShared) {
      void publishPublicShareSnapshot(lead, { tenantId, force: true });
    }
    const currentUrl = publicShareUrl || window.location.href;
    const shareData = {
      title: displayTitle,
      text: `${displayTitle} • ${formattedPrice} • brokr.`,
      url: currentUrl,
    };

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        console.warn("navigator.share failed, fallback to copy:", err);
      }
    }

    const copiedOk = await copyTextToClipboard(currentUrl);
    if (copiedOk) {
      toast.success("Linkul public al proprietății a fost copiat în clipboard!");
    } else {
      toast.error("Vă rugăm să copiați linkul manual.");
    }
  }, [displayTitle, formattedPrice, isPublicShared, lead, publicShareUrl, tenantId]);

  const handlePrint = useCallback(() => {
    void printCurrentDocumentPage(displayTitle);
  }, [displayTitle]);

  return {
    visiblePublicNavSections,
    internalNavSections,
    activeSection,
    showBackToTop,
    mainScrollRef,
    publicShareUrl,
    scrollToSection,
    handleNativeShare,
    handlePrint,
  };
}
