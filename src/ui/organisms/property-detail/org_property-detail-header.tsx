import React from "react";
import {
  Plus,
  Presentation,
  Printer,
  RadioTower,
  Share2,
  Trash2,
} from "lucide-react";
import type { PropertyNavSection } from "../../../hooks/usePropertyDetailNavigation";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { sanitizeExternalHttpUrl } from "../../../utils/urlUtils";

export interface OrgPropertyDetailHeaderProps {
  isPublicShared: boolean;
  showTopNavbar: boolean;
  visiblePublicNavSections: PropertyNavSection[];
  activeSection: string;
  onSelectSection: (sectionId: string) => void;
  onNativeShare: () => void;
  onPrint: () => void;
  onDelete?: () => void;
  isAlreadyDeleted?: boolean;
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
    onDelete,
    isAlreadyDeleted = false,
    onAddActivity,
    publicShareUrl,
    sourceUrl,
    submenuLeftContent,
  }) => {
    const [confirmingPermanentDelete, setConfirmingPermanentDelete] = React.useState(false);

    React.useEffect(() => {
      setConfirmingPermanentDelete(false);
    }, [isAlreadyDeleted]);

    if (isPublicShared) {
      return (
        <header className="fixed top-0 left-0 right-0 w-full z-40 bg-white select-none shadow-none">
          {showTopNavbar && (
            <div className="w-full h-12 bg-white">
              <div className="w-full max-w-[1024px] mx-auto px-4 sm:px-6 lg:px-0 h-12 flex items-center justify-between">
                <div className="flex items-center h-full">
                  <a
                    href="/"
                    className="flex items-center select-none group focus:outline-none"
                    title="Acasă - brokr"
                  >
                    <span className="font-title text-[22px] font-extrabold tracking-tight text-brand-navy leading-none flex items-center">
                      brokr<span className="text-brand-gold">.</span>
                    </span>
                  </a>
                </div>

                <div className="flex items-center gap-2 h-full shrink-0">
                  <button
                    type="button"
                    onClick={onNativeShare}
                    className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-brand-navy transition-colors shrink-0 cursor-pointer select-none group"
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

          <div className="w-full border-b border-gray-200 h-10 bg-white">
            <div className="w-full max-w-[1024px] mx-auto px-4 sm:px-6 lg:px-0 h-10 flex items-stretch justify-between gap-4 overflow-x-auto no-scrollbar">
              <div className="flex items-stretch shrink-0 overflow-x-auto no-scrollbar">
                {visiblePublicNavSections.map((sect) => {
                  const Icon = sect.icon;
                  const isActive = activeSection === sect.id;

                  return (
                    <button
                      key={sect.id}
                      type="button"
                      onClick={() => onSelectSection(sect.id)}
                      className={`h-full px-4 rounded-none flex items-center gap-2.5 text-[13px] transition-colors whitespace-nowrap cursor-pointer select-none group font-sans focus:outline-none border-b-4 ${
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

    return (
      <>
        {showTopNavbar && (
          <nav className="h-12 shrink-0 bg-white border-b border-gray-200 select-none z-30">
            <div className="w-full px-4 h-12 flex items-center justify-between">
              <div className="flex items-center h-full">
                <span className="font-title text-[22px] font-extrabold tracking-tight text-brand-navy leading-none flex items-center">
                  brokr<span className="text-brand-gold">.</span>
                </span>
              </div>

              <div className="flex items-center gap-2 h-full shrink-0">
                <button
                  type="button"
                  onClick={onPrint}
                  className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-gray-900 transition-colors shrink-0 cursor-pointer select-none group"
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
                  className="h-9 w-9 rounded-lg flex items-center justify-center bg-transparent hover:bg-gray-100 text-gray-500 hover:text-brand-navy transition-colors shrink-0 cursor-pointer select-none group"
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

        <MolPageSubmenuBar surface="muted" className="select-none z-20">
          <div className="flex items-center gap-2.5 min-w-0 overflow-x-auto no-scrollbar">
            {submenuLeftContent}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onDelete &&
              (isAlreadyDeleted && confirmingPermanentDelete ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingPermanentDelete(false);
                      onDelete();
                    }}
                    className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                    title="Confirmă ștergerea definitivă"
                  >
                    Șterge definitiv
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingPermanentDelete(false)}
                    className="h-7 px-2 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    Anulează
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (isAlreadyDeleted) {
                      setConfirmingPermanentDelete(true);
                    } else {
                      onDelete();
                    }
                  }}
                  className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 text-gray-500 hover:text-red-600 transition-colors shrink-0 cursor-pointer shadow-2xs group"
                  title={isAlreadyDeleted ? "Șterge definitiv proprietatea" : "Mută în Șterse"}
                  aria-label={isAlreadyDeleted ? "Șterge definitiv proprietatea" : "Mută în Șterse"}
                >
                  <Trash2
                    size={14}
                    className="text-gray-500 group-hover:text-red-600 transition-colors"
                  />
                </button>
              ))}

            <button
              type="button"
              onClick={onPrint}
              className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy transition-colors shrink-0 cursor-pointer shadow-2xs group"
              title="Tipărește oferta"
            >
              <Printer
                size={14}
                className="text-gray-500 group-hover:text-brand-navy transition-colors"
              />
            </button>

            <button
              type="button"
              onClick={onNativeShare}
              className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy transition-colors shrink-0 cursor-pointer shadow-2xs group"
              title="Distribuie proprietatea prin aplicația nativă a dispozitivului"
            >
              <Share2
                size={14}
                className="text-gray-500 group-hover:text-brand-navy transition-colors"
              />
            </button>

            {publicShareUrl && (
              <a
                href={publicShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy transition-colors shrink-0 cursor-pointer shadow-2xs group"
                title="Deschide pagina publică a leadului"
              >
                <Presentation
                  size={14}
                  className="text-gray-500 group-hover:text-brand-navy transition-colors"
                />
              </a>
            )}

            {safeExternalUrl ? (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-brand-navy transition-colors shrink-0 cursor-pointer shadow-2xs group"
                title="Deschide anunțul sursă extern"
              >
                <RadioTower
                  size={14}
                  className="text-gray-500 group-hover:text-brand-navy transition-colors"
                />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-7 w-7 flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 text-gray-300 cursor-not-allowed shrink-0"
                title="Fără link sursă extern"
              >
                <RadioTower size={14} className="text-gray-300" />
              </button>
            )}

            {onAddActivity && (
              <button
                type="button"
                onClick={onAddActivity}
                aria-label="Adaugă activitate pentru această proprietate"
                className="h-7 w-7 sm:w-auto px-0 sm:px-3 inline-flex items-center justify-center sm:gap-2 text-xs font-medium bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors cursor-pointer shrink-0 shadow-xs group"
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
