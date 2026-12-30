import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Building2,
  Compass,
  CornerDownLeft,
  CreditCard,
  FileSignature,
  Globe,
  GraduationCap,
  Hash,
  Headphones,
  Layers,
  LayoutDashboard,
  Loader2,
  MessageCircle,
  MessageSquare,
  Receipt,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  searchAdministrativPagesAndSections,
  type AdminSearchIndexItem,
} from "../../../core/agency/cfg_admin-search-index";
import {
  fetchAdminTeamMembers,
  type AdminTeamMember,
} from "../../../core/agency/svc_admin-workspace-team";
import { ROLE_DISPLAY_LABELS } from "../../../core/tenancy/svc_rbac";
import { crmApiClient } from "../../../core/crm/svc_crm-client";
import { academyService } from "../../../services/academyService";
import type { ContractTemplate } from "../../../types/contracts";
import type { AcademyGuide } from "../../../core/academy/typ_academy";
import { normalizeSearchText } from "../../../utils/crmSearchMatcher";
import { resolveStaffDisplayCode } from "../../../utils/entityIdFormat";
import {
  MolSearchResultRow,
  MolSearchResultSection,
} from "../../molecules/common/mol_search-result-group";

export interface OrgAdminHeaderSearchProps {
  tenantId?: string;
  onSelectPageOrSection: (item: AdminSearchIndexItem) => void;
  onSelectMember: (member: AdminTeamMember) => void;
  onSelectDocumentTemplate: (template: ContractTemplate) => void;
  onSelectAcademyGuide: (guide: AcademyGuide, chapterId?: string) => void;
}

interface MatchedAcademyItem {
  id: string;
  guide: AcademyGuide;
  chapterId?: string;
  chapterTitle?: string;
}

const CACHE_TTL_MS = 60_000;

function getPageIcon(routeId: string): React.ReactNode {
  const props = { size: 13 };
  switch (routeId) {
    case "dashboard":
      return <LayoutDashboard {...props} />;
    case "rapoarte-call-center":
    case "echipa-call-center":
      return <Headphones {...props} />;
    case "rapoarte-agenti":
    case "echipa-agenti":
      return <UserCheck {...props} />;
    case "echipa-back-office":
    case "echipa-management":
      return <SlidersHorizontal {...props} />;
    case "echipa-administratori":
      return <ShieldCheck {...props} />;
    case "comunicare-chat":
      return <MessageSquare {...props} />;
    case "comunicare-academie":
      return <GraduationCap {...props} />;
    case "documente":
      return <FileSignature {...props} />;
    case "configurare-identitate-date-generale":
    case "configurare-identitate-branding":
      return <Building2 {...props} />;
    case "configurare-module":
      return <Layers {...props} />;
    case "configurare-publicare":
      return <Globe {...props} />;
    case "configurare-social-media":
      return <Share2 {...props} />;
    case "configurare-whatsapp":
      return <MessageCircle {...props} />;
    case "abonament-configurare":
      return <CreditCard {...props} />;
    case "abonament-metode-de-plata":
      return <Wallet {...props} />;
    case "abonament-facturi":
      return <Receipt {...props} />;
    default:
      return <Compass {...props} />;
  }
}

/**
 * Contextual search bar for the Administrativ workspace.
 * Searches Administrativ pages, in-page sections, team members (agents/staff),
 * document templates, and Academy guides/chapters, opening the corresponding
 * page, section, detail view, or editor on click.
 */
export const OrgAdminHeaderSearch: React.FC<OrgAdminHeaderSearchProps> = React.memo(
  ({
    tenantId,
    onSelectPageOrSection,
    onSelectMember,
    onSelectDocumentTemplate,
    onSelectAcademyGuide,
  }) => {
    const [query, setQuery] = useState("");
    const [isOpen, setIsOpen] = useState(false);

    const [teamMembers, setTeamMembers] = useState<AdminTeamMember[]>([]);
    const [academyGuides, setAcademyGuides] = useState<AcademyGuide[]>([]);
    const [templates, setTemplates] = useState<ContractTemplate[]>([]);
    const [isSearchingRemote, setIsSearchingRemote] = useState(false);

    const containerRef = useRef<HTMLDivElement>(null);
    const loadedCollectionsAtRef = useRef<{ tenantId?: string; ts: number }>({ ts: 0 });
    const loadingCollectionsRef = useRef(false);
    const templateReqSeqRef = useRef(0);

    // Close dropdown when clicking outside
    useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
          setIsOpen(false);
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // Lazy-load team members & academy guides on first focus/search (cached 60s)
    const ensureAdminCollectionsLoaded = useCallback(async () => {
      if (!tenantId) return;
      const now = Date.now();
      if (
        loadingCollectionsRef.current ||
        (loadedCollectionsAtRef.current.tenantId === tenantId &&
          now - loadedCollectionsAtRef.current.ts < CACHE_TTL_MS)
      ) {
        return;
      }

      loadingCollectionsRef.current = true;
      try {
        const [membersRes, guidesRes] = await Promise.allSettled([
          fetchAdminTeamMembers(),
          academyService.listGuides({ tenantId, includeDrafts: true }),
        ]);
        if (membersRes.status === "fulfilled") {
          setTeamMembers(membersRes.value);
        }
        if (guidesRes.status === "fulfilled") {
          setAcademyGuides(guidesRes.value);
        }
        loadedCollectionsAtRef.current = { tenantId, ts: Date.now() };
      } finally {
        loadingCollectionsRef.current = false;
      }
    }, [tenantId]);

    // Debounced on-demand search for document templates + ensuring collections are warm
    useEffect(() => {
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        templateReqSeqRef.current += 1;
        setTemplates([]);
        setIsSearchingRemote(false);
        return;
      }

      const seq = ++templateReqSeqRef.current;
      setIsSearchingRemote(true);

      const timer = window.setTimeout(() => {
        void (async () => {
          try {
            const [, tplList] = await Promise.all([
              ensureAdminCollectionsLoaded(),
              crmApiClient
                .searchCollection<ContractTemplate>("contract_templates", trimmed, { limit: 12 })
                .catch(() => [] as ContractTemplate[]),
            ]);
            if (templateReqSeqRef.current === seq) {
              setTemplates(tplList);
            }
          } finally {
            if (templateReqSeqRef.current === seq) {
              setIsSearchingRemote(false);
            }
          }
        })();
      }, 280);

      return () => window.clearTimeout(timer);
    }, [query, ensureAdminCollectionsLoaded]);

    const trimmedQuery = query.trim();
    const normalizedQuery = useMemo(
      () => normalizeSearchText(trimmedQuery).replace(/^#+/, ""),
      [trimmedQuery]
    );
    const queryTokens = useMemo(
      () => normalizedQuery.split(/\s+/).filter(Boolean),
      [normalizedQuery]
    );

    const matchedPagesAndSections = useMemo(
      () => searchAdministrativPagesAndSections(trimmedQuery),
      [trimmedQuery]
    );

    const matchedMembers = useMemo(() => {
      if (queryTokens.length === 0) return [];
      return teamMembers
        .filter((member, idx) => {
          const code = resolveStaffDisplayCode(member.staffId, undefined, idx) || "";
          const roleDisplay = ROLE_DISPLAY_LABELS[member.role] || member.role;
          const haystack = normalizeSearchText(
            `${member.name} ${member.firstName} ${member.lastName} ${member.email} ${member.phone} ${code} ${roleDisplay}`
          );
          return queryTokens.every((tok) => haystack.includes(tok));
        })
        .slice(0, 8);
    }, [teamMembers, queryTokens]);

    const matchedTemplates = useMemo(() => {
      if (queryTokens.length === 0) return [];
      return templates
        .filter((tpl) => {
          const haystack = normalizeSearchText(
            `${tpl.name || ""} ${tpl.documentType || ""} ${tpl.templateCode || ""} ${tpl.fileName || ""}`
          );
          return queryTokens.every((tok) => haystack.includes(tok));
        })
        .slice(0, 8);
    }, [templates, queryTokens]);

    const matchedAcademy = useMemo<MatchedAcademyItem[]>(() => {
      if (queryTokens.length === 0) return [];
      const results: MatchedAcademyItem[] = [];

      for (const guide of academyGuides) {
        const guideHaystack = normalizeSearchText(
          `${guide.title} ${guide.summary || ""} ${guide.authorName || ""}`
        );
        if (queryTokens.every((tok) => guideHaystack.includes(tok))) {
          results.push({ id: `guide:${guide.id}`, guide });
        } else if (Array.isArray(guide.chapters)) {
          const matchingChapter = guide.chapters.find((chapter) => {
            const chapterHaystack = normalizeSearchText(`${guide.title} ${chapter.title}`);
            return queryTokens.every((tok) => chapterHaystack.includes(tok));
          });
          if (matchingChapter) {
            results.push({
              id: `guide:${guide.id}:ch:${matchingChapter.id}`,
              guide,
              chapterId: matchingChapter.id,
              chapterTitle: matchingChapter.title,
            });
          }
        }
        if (results.length >= 6) break;
      }

      return results;
    }, [academyGuides, queryTokens]);

    const totalResults =
      matchedPagesAndSections.length +
      matchedMembers.length +
      matchedTemplates.length +
      matchedAcademy.length;

    const handlePickPageOrSection = useCallback(
      (item: AdminSearchIndexItem) => {
        setIsOpen(false);
        setQuery("");
        onSelectPageOrSection(item);
      },
      [onSelectPageOrSection]
    );

    const handlePickMember = useCallback(
      (member: AdminTeamMember) => {
        setIsOpen(false);
        setQuery("");
        onSelectMember(member);
      },
      [onSelectMember]
    );

    const handlePickTemplate = useCallback(
      (template: ContractTemplate) => {
        setIsOpen(false);
        setQuery("");
        onSelectDocumentTemplate(template);
      },
      [onSelectDocumentTemplate]
    );

    const handlePickGuide = useCallback(
      (item: MatchedAcademyItem) => {
        setIsOpen(false);
        setQuery("");
        onSelectAcademyGuide(item.guide, item.chapterId);
      },
      [onSelectAcademyGuide]
    );

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        return;
      }
      if (e.key === "Enter" && trimmedQuery.length > 0) {
        e.preventDefault();
        if (matchedPagesAndSections.length > 0) {
          handlePickPageOrSection(matchedPagesAndSections[0]);
        } else if (matchedMembers.length > 0) {
          handlePickMember(matchedMembers[0]);
        } else if (matchedTemplates.length > 0) {
          handlePickTemplate(matchedTemplates[0]);
        } else if (matchedAcademy.length > 0) {
          handlePickGuide(matchedAcademy[0]);
        }
      }
    };

    return (
      <div
        ref={containerRef}
        className="group flex-1 h-full min-w-0 static md:relative flex items-center bg-white hover:bg-gray-50/60 focus-within:bg-gray-50 transition-colors"
      >
        <div className="relative flex-1 h-full min-w-0 flex items-center">
          <div className="absolute inset-y-0 left-4 flex items-center justify-center pointer-events-none text-gray-400 group-focus-within:text-gray-700 group-hover:text-gray-500 transition-colors">
            <Search size={16} className="shrink-0 block" />
          </div>
          <input
            type="text"
            data-tag-inline="true"
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              setIsOpen(next.trim().length > 0);
            }}
            onFocus={() => {
              void ensureAdminCollectionsLoaded();
              if (query.trim().length > 0) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Caută pagini, secțiuni, membri, documente, ghiduri..."
            className="w-full h-full pl-11 pr-10 py-0 text-[15px] sm:text-[13px] leading-normal text-gray-900 placeholder:text-[13px] placeholder:leading-normal placeholder:text-gray-400 bg-transparent border-0 rounded-none focus:outline-none focus:ring-0 font-sans cursor-text"
          />
          {query && (
            <div className="absolute inset-y-0 right-3 flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setIsOpen(false);
                }}
                className="w-6 h-6 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors focus:outline-none cursor-pointer flex items-center justify-center"
                title="Șterge căutarea"
              >
                <X size={14} className="shrink-0 block" />
              </button>
            </div>
          )}
        </div>

        {isOpen && trimmedQuery.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-0 w-full bg-white border-b border-x-0 md:border md:border-t-0 border-gray-200 shadow-2xl z-50 max-h-[calc(100dvh-3.5rem)] md:max-h-[480px] overflow-y-auto divide-y divide-gray-100">
            {/* 1. Pagini & Secțiuni */}
            {matchedPagesAndSections.length > 0 && (
              <MolSearchResultSection
                headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
                icon={<Compass size={12} className="text-brand-gold" />}
                title={`Pagini & Secțiuni (${matchedPagesAndSections.length})`}
              >
                {matchedPagesAndSections.map((item) => (
                  <MolSearchResultRow
                    key={item.id}
                    onClick={() => handlePickPageOrSection(item)}
                    rowHoverClassName="hover:bg-gray-50/80"
                    iconBoxClassName="bg-brand-navy/5 border-brand-navy/10 text-brand-navy"
                    icon={
                      item.kind === "section" ? (
                        <Hash size={13} className="text-brand-gold" />
                      ) : (
                        getPageIcon(item.routeId)
                      )
                    }
                    title={item.title}
                    subtitle={<span>{item.breadcrumb}</span>}
                    trailing={
                      <span className="text-[12px] sm:text-[10px] font-normal px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-600 shrink-0">
                        {item.kind === "page" ? "Pagină" : "Secțiune"}
                      </span>
                    }
                  />
                ))}
              </MolSearchResultSection>
            )}

            {/* 2. Echipă (Agenți, Call Center, Back Office, Management, Administratori) */}
            {matchedMembers.length > 0 && (
              <MolSearchResultSection
                headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
                icon={<Users size={12} className="text-brand-gold" />}
                title={`Echipă (${matchedMembers.length})`}
              >
                {matchedMembers.map((member, idx) => {
                  const code = resolveStaffDisplayCode(member.staffId, undefined, idx);
                  const roleLabel = ROLE_DISPLAY_LABELS[member.role] || member.role;
                  return (
                    <MolSearchResultRow
                      key={member.id || member.userId || member.email}
                      onClick={() => handlePickMember(member)}
                      rowHoverClassName="hover:bg-gray-50/80"
                      iconBoxClassName="bg-brand-navy/5 border-brand-navy/10 text-brand-navy"
                      icon={<UserCheck size={13} />}
                      title={member.name}
                      codeBadge={code}
                      codeBadgeIcon={<UserCheck size={10} className="text-gray-400 shrink-0" />}
                      subtitle={
                        <span>{[member.email, member.phone].filter(Boolean).join(" • ")}</span>
                      }
                      trailing={
                        <span className="text-[12px] sm:text-[10px] font-medium px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-brand-navy shrink-0">
                          {roleLabel}
                        </span>
                      }
                    />
                  );
                })}
              </MolSearchResultSection>
            )}

            {/* 3. Documente (Șabloane) */}
            {matchedTemplates.length > 0 && (
              <MolSearchResultSection
                headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
                icon={<FileSignature size={12} className="text-brand-gold" />}
                title={`Documente (${matchedTemplates.length})`}
              >
                {matchedTemplates.map((tpl) => (
                  <MolSearchResultRow
                    key={tpl.id || tpl.templateCode || tpl.name}
                    onClick={() => handlePickTemplate(tpl)}
                    rowHoverClassName="hover:bg-gray-50/80"
                    iconBoxClassName="bg-brand-gold/10 border-brand-gold/25 text-brand-navy"
                    icon={<FileSignature size={13} className="text-brand-gold" />}
                    title={tpl.name || "Șablon document"}
                    codeBadge={tpl.templateCode}
                    codeBadgeIcon={<FileSignature size={10} className="text-gray-400 shrink-0" />}
                    subtitle={
                      <span>
                        {[tpl.documentType, tpl.fileName].filter(Boolean).join(" • ")}
                      </span>
                    }
                    trailing={
                      <span className="text-[12px] sm:text-[10px] font-medium px-2 py-0.5 rounded border border-brand-gold/30 bg-brand-gold/10 text-brand-navy shrink-0">
                        Editează
                      </span>
                    }
                  />
                ))}
              </MolSearchResultSection>
            )}

            {/* 4. Academie (Ghiduri & Capitole) */}
            {matchedAcademy.length > 0 && (
              <MolSearchResultSection
                headerClassName="bg-gray-50/90 text-gray-500 border-gray-100"
                icon={<GraduationCap size={12} className="text-brand-gold" />}
                title={`Academie (${matchedAcademy.length})`}
              >
                {matchedAcademy.map((entry) => (
                  <MolSearchResultRow
                    key={entry.id}
                    onClick={() => handlePickGuide(entry)}
                    rowHoverClassName="hover:bg-gray-50/80"
                    iconBoxClassName="bg-brand-navy/5 border-brand-navy/10 text-brand-gold"
                    icon={<BookOpen size={13} />}
                    title={entry.chapterTitle ? `${entry.guide.title} — ${entry.chapterTitle}` : entry.guide.title}
                    subtitle={
                      <span>
                        {entry.chapterTitle
                          ? `Capitol în ghid • ${entry.guide.chapters.length} capitole`
                          : entry.guide.summary || `${entry.guide.chapters.length} capitole`}
                      </span>
                    }
                    trailing={
                      <span className="text-[12px] sm:text-[10px] font-medium px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700 shrink-0">
                        {entry.guide.status === "published" ? "Publicat" : "Ciornă"}
                      </span>
                    }
                  />
                ))}
              </MolSearchResultSection>
            )}

            {/* Loading indicator */}
            {isSearchingRemote && (
              <div className="px-4 py-2.5 flex items-center gap-2 text-[13px] sm:text-xs text-gray-500 bg-gray-50/40">
                <Loader2 size={13} className="animate-spin text-brand-gold shrink-0" />
                <span>Se caută în Administrativ...</span>
              </div>
            )}

            {/* Empty state */}
            {!isSearchingRemote && totalResults === 0 && (
              <div className="px-4 py-6 text-center space-y-1">
                <p className="text-[13px] sm:text-xs font-medium text-gray-700">
                  Niciun rezultat pentru „{trimmedQuery}”
                </p>
                <p className="text-[12px] sm:text-[11px] text-gray-400">
                  Încearcă un nume de pagină, secțiune, membru din echipă, document sau ghid.
                </p>
              </div>
            )}

            {/* Footer hint */}
            {totalResults > 0 && (
              <div className="px-4 py-2 bg-gray-50/70 flex items-center justify-between text-[12px] sm:text-[10px] text-gray-400">
                <span>{totalResults} rezultate în Administrativ</span>
                <span className="hidden sm:inline-flex items-center gap-1">
                  <CornerDownLeft size={10} />
                  <span>Enter pentru primul rezultat</span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

OrgAdminHeaderSearch.displayName = "OrgAdminHeaderSearch";
