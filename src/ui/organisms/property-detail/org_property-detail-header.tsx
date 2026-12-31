import React, { useCallback, useEffect, useRef } from "react";
import {
  Plus,
  Presentation,
  Printer,
  RadioTower,
  Share2,
} from "lucide-react";
import type { PropertyNavSection } from "../../../hooks/usePropertyDetailNavigation";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import {
  MolSubmenuOverflowMenu,
  type SubmenuOverflowMenuItem,
} from "../../molecules/common/mol_submenu-overflow-menu";
import { sanitizeExternalHttpUrl } from "../../../utils/urlUtils";
import { useScrollDirectionHeader } from "../../../hooks/useScrollDirectionHeader";

export interface OrgPropertyDetailHeaderProps {
  isPublicShared: boolean;
  showTopNavbar: boolean;
  visiblePublicNavSections: PropertyNavSection[];
  activeSection: string;
  onSelectSection: (sectionId: string) => void;
  onNativeShare: () => void;
  onPrint: () => void;
  onAddActivity?: () => void;
  publicShareUrl: string;
  sourceUrl?: string;
  submenuLeftContent?: React.ReactNode;
}

export const OrgPropertyDetailHeader: React.FC<OrgPropertyDetailHeaderProps> = React.memo(
  ({
    isPublicShared,
    showTopNavbar,
    visiblePublicNavSections,
    activeSection,
    onSelectSection,
    onNativeShare,
    onPrint,
    onAddActivity,
    publicShareUrl,
    sourceUrl,
    submenuLeftContent,
  }) => {
    const publicTabsContainerRef = useRef<HTMLDivElement | null>(null);
    const publicTabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const isLogoBarVisible = useScrollDirectionHeader({
      enabled: showTopNavbar,
    });

    const centerActivePublicTab = useCallback(
      (behavior: ScrollBehavior) => {
        if (!isPublicShared) return;
        const container = publicTabsContainerRef.current;
        if (!container) return;

        // Only scroll horizontally when the menu items overflow the tab container/viewport width
        if (container.scrollWidth <= container.clientWidth) return;

        const activeButton = publicTabButtonRefs.current[activeSection];
        if (!activeButton) return;

        const containerRect = container.getBoundingClientRect();
        const buttonRect = activeButton.getBoundingClientRect();
        const buttonCenterInScrollSpace =
          buttonRect.left - containerRect.left + container.scrollLeft + buttonRect.width / 2;
        const targetScrollLeft = buttonCenterInScrollSpace - container.clientWidth / 2;
        const maxScrollLeft = container.scrollWidth - container.clientWidth;
        const clampedScrollLeft = Math.max(0, Math.min(maxScrollLeft, targetScrollLeft));

        if (Math.abs(container.scrollLeft - clampedScrollLeft) >= 1) {
          container.scrollTo({
            left: clampedScrollLeft,
            behavior,
          });
        }
      },
      [activeSection, isPublicShared]
    );

    useEffect(() => {
      if (!isPublicShared) return;
      const rafId = window.requestAnimationFrame(() => {
        centerActivePublicTab("smooth");
      });
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [centerActivePublicTab, isPublicShared, visiblePublicNavSections]);

    useEffect(() => {
      if (!isPublicShared) return;
      const handleResize = () => {
        centerActivePublicTab("auto");
      };
      window.addEventListener("resize", handleResize, { passive: true });
      return () => {
        window.removeEventListener("resize", handleResize);
      };
    }, [centerActivePublicTab, isPublicShared]);

    if (isPublicShared) {
      return (
        <header
          className={`fixed top-0 left-0 right-0 w-full z-40 bg-white select-none shadow-none transition-transform duration-200 ease-out will-change-transform ${
            showTopNavbar && !isLogoBarVisible
              ? "-translate-y-[56px] sm:-translate-y-12"
              : "translate-y-0"
          }`}
        >
          {showTopNavbar && (
            <div className="w-full h-[56px] sm:h-12 bg-white">
              <div className="w-full max-w-[1024px] mx-auto px-4 sm:px-6 lg:px-0 h-[56px] sm:h-12 flex items-center justify-between">
                <div className="flex items-center h-full">
                  <a
                    href="/"
                    className="flex items-center select-none group focus:outline-none"
                    title="Acasă - brokr"
                  >
                    <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none flex items-center">
                      brokr<span className="text-brand-gold">.</span>
                    </span>
                  </a>
                </div>

                <div className="flex items-center gap-2 h-full shrink-0">
                  <button
                    type="button"
                    onClick={onNativeShare}
                    className="h-[40px] sm:h-9 w-[40px] sm:w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-brand-navy transition-colors shrink-0 cursor-pointer select-none group"
                    title="Distribuie proprietatea prin aplicația nativă a dispozitivului"
                  >
                    <Share2
                      size={17}
                      className="text-gray-500 group-hover:text-brand-navy transition-colors"
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="w-full border-b border-gray-200 h-[48px] sm:h-12 box-border bg-white">
            <div
              ref={publicTabsContainerRef}
              className="w-full max-w-[1024px] mx-auto px-4 sm:px-6 lg:px-0 h-full flex items-center sm:items-stretch justify-between gap-4 overflow-x-auto no-scrollbar"
            >
              <div className="flex items-center sm:items-stretch shrink-0 overflow-x-auto no-scrollbar">
                {visiblePublicNavSections.map((sect) => {
                  const Icon = sect.icon;
                  const isActive = activeSection === sect.id;

                  return (
                    <button
                      key={sect.id}
                      ref={(el) => {
                        publicTabButtonRefs.current[sect.id] = el;
                      }}
                      type="button"
                      onClick={() => onSelectSection(sect.id)}
                      className={`h-[32px] max-h-[32px] sm:h-full sm:max-h-none px-3 sm:px-4 rounded-none flex items-center gap-2 sm:gap-2.5 text-[15px] sm:text-[13px] transition-colors whitespace-nowrap cursor-pointer select-none group font-sans focus:outline-none border-b-2 sm:border-b-4 ${
                        isActive
                          ? "text-gray-900 font-semibold border-b-brand-gold"
                          : "text-gray-700 hover:bg-gray-50 hover:text-gray-900 font-medium border-b-transparent"
                      }`}
                    >
                      <Icon
                        size={15}
                        className={
                          isActive
                            ? "text-brand-gold"
                            : "text-gray-500 group-hover:text-gray-900 transition-colors"
                        }
                      />
                      <span className="truncate">
                        {sect.id === "photos" ? "Poze" : sect.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </header>
      );
    }

    const safeExternalUrl = sanitizeExternalHttpUrl(sourceUrl);

    const overflowItems: SubmenuOverflowMenuItem[] = [
      {
        id: "print",
        label: "Tipărește oferta",
        title: "Tipărește oferta",
        icon: <Printer size={14} />,
        onClick: onPrint,
      },
      {
        id: "share",
        label: "Distribuie proprietatea",
        title: "Distribuie proprietatea prin aplicația nativă a dispozitivului",
        icon: <Share2 size={14} />,
        onClick: onNativeShare,
      },
      ...(publicShareUrl
        ? [
            {
              id: "public-page",
              label: "Pagina publică",
              title: "Deschide pagina publică a leadului",
              icon: <Presentation size={14} />,
              href: publicShareUrl,
            } satisfies SubmenuOverflowMenuItem,
          ]
        : []),
      safeExternalUrl
        ? {
            id: "external-source",
            label: "Anunț sursă extern",
            title: "Deschide anunțul sursă extern",
            icon: <RadioTower size={14} />,
            href: safeExternalUrl,
          }
        : {
            id: "external-source-disabled",
            label: "Fără link sursă extern",
            title: "Fără link sursă extern",
            icon: <RadioTower size={14} />,
            disabled: true,
          },
    ];

    return (
      <>
        {showTopNavbar && (
          <nav
            className={`h-[56px] sm:h-12 shrink-0 bg-white border-b border-gray-200 select-none z-30 transition-[margin-top,opacity] duration-200 ease-out will-change-[margin-top] ${
              isLogoBarVisible
                ? "mt-0 opacity-100"
                : "-mt-[56px] sm:-mt-12 opacity-0 pointer-events-none"
            }`}
          >
            <div className="w-full px-4 h-[56px] sm:h-12 flex items-center justify-between">
              <div className="flex items-center h-full">
                <span className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none flex items-center">
                  brokr<span className="text-brand-gold">.</span>
                </span>
              </div>

              <div className="flex items-center gap-2 h-full shrink-0">
                <button
                  type="button"
                  onClick={onPrint}
                  className="h-[40px] sm:h-9 w-[40px] sm:w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-gray-900 transition-colors shrink-0 cursor-pointer select-none group"
                  title="Tipărește oferta"
                >
                  <Printer
                    size={17}
                    className="text-gray-500 group-hover:text-gray-900 transition-colors"
                  />
                </button>

                <button
                  type="button"
                  onClick={onNativeShare}
                  className="h-[40px] sm:h-9 w-[40px] sm:w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-brand-navy transition-colors shrink-0 cursor-pointer select-none group"
                  title="Distribuie proprietatea"
                >
                  <Share2
                    size={17}
                    className="text-gray-500 group-hover:text-brand-navy transition-colors"
                  />
                </button>
              </div>
            </div>
          </nav>
        )}

        <MolPageSubmenuBar variant="detail" surface="muted" className="select-none z-20">
          <div className="flex items-center gap-2.5 flex-1 h-full min-w-0 overflow-x-auto no-scrollbar">
            {submenuLeftContent}
          </div>
          <div className="flex items-center gap-2 h-full shrink-0">
            <MolSubmenuOverflowMenu items={overflowItems} />

            {onAddActivity && (
              <button
                type="button"
                onClick={onAddActivity}
                aria-label="Adaugă activitate pentru această proprietate"
                className="h-full aspect-square sm:aspect-auto px-0 sm:px-2.5 inline-flex items-center justify-center sm:gap-2 text-[13px] sm:text-xs font-medium bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shrink-0 shadow-xs group"
                title="Adaugă activitate pentru această proprietate"
              >
                <Plus size={13} className="text-brand-gold" />
                <span className="hidden sm:inline">Activitate</span>
              </button>
            )}
          </div>
        </MolPageSubmenuBar>
      </>
    );
  }
);

OrgPropertyDetailHeader.displayName = "OrgPropertyDetailHeader";
