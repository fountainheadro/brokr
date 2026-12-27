import React, { useCallback, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  ClipboardList,
  GitCompareArrows,
  Link2,
  Phone,
  User,
} from "lucide-react";
import toast from "react-hot-toast";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { useEntityNavigation } from "../../../core/crm/ctx_entity-navigation";
import {
  formatMatchingScorePercent,
  getMatchingScoreBand,
} from "../../../core/matching/cfg_matching-score-colors";
import {
  buildCererePriceRangeDisplay,
  resolveMatchingGroupCode,
  sanitizeSafeMatchingMediaUrl,
} from "../../../core/matching/svc_matching-extractor";
import type {
  MatchingWorkspaceCerereSummary,
  MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";
import { getThumbnailImageUrl } from "../../../utils/imageUtils";
import {
  buildTelHref,
  buildWhatsAppBusinessHref,
  type InterestedPropertySummary,
} from "../../../utils/leadPresentationUtils";
import { copyTextToClipboard } from "../../../utils/clipboardUtils";
import { getInternalMatchingUrl } from "../../../utils/shareUtils";
import { MolSingleRowPropertyTags } from "../common/mol_single-row-property-tags";

export interface ConsolidatedCerereMatchesGroup {
  cerereId: string;
  matchingCode: string;
  cerere: MatchingWorkspaceCerereSummary;
  /** Matches for this Cerere in the active tab, sorted highest overallScore -> lowest */
  matches: MatchingWorkspaceMatchItem[];
  topMatch: MatchingWorkspaceMatchItem;
}

export interface MolMatchingCerereCardProps {
  group: ConsolidatedCerereMatchesGroup;
  onOpenDetails: (group: ConsolidatedCerereMatchesGroup) => void;
  onOpenRecord?: (recordId: string) => void;
}

const WhatsAppMiniIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    <path d="M9.75 8.5h2.6a1.75 1.75 0 0 1 0 3.5h-2.6V8.5z" />
    <path d="M9.75 12h3a1.75 1.75 0 0 1 0 3.5h-3V12z" />
  </svg>
);

function cleanCallablePhone(raw?: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "nespecificat" || lower === "n/a" || lower === "-") return "";
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9 ? trimmed : "";
}

/**
 * Classic CRM grid card for Matching (identical size, proportions, typography, and surface
 * language to Închirieri/Vânzări > Proprietăți LeadCard).
 * Consolidates all matching properties for a single Cerere into one card, ordered by highest
 * score first, and opens the dedicated Matching Details page on click.
 */
export const MolMatchingCerereCard: React.FC<MolMatchingCerereCardProps> = React.memo(
  ({ group, onOpenDetails, onOpenRecord }) => {
    const [imageError, setImageError] = useState(false);
    const { tenant, platformRootDomain } = useTenantContext();
    const entityNav = useEntityNavigation();

    const { cerere, matches, topMatch, matchingCode: groupMatchingCode } = group;
    const topProperty = topMatch.property;

    const matchingCode =
      groupMatchingCode ||
      cerere.matchingCode ||
      resolveMatchingGroupCode(topMatch.scope, cerere.code);

    const cerereCodeClean = (cerere.code || "").replace(/^#+/, "");
    const cerereTitle = cerere.title || `Cerere ${cerereCodeClean}`;
    const cererePriceDisplay =
      cerere.priceRange ||
      buildCererePriceRangeDisplay({
        priceMin: cerere.priceMin,
        priceMax: cerere.priceMax,
        directPrice: cerere.price,
      });

    const topScore = topMatch.evaluation.overallScore;
    const scoreBand = getMatchingScoreBand(topScore);
    const scoreDisplay = formatMatchingScorePercent(topScore);

    const safeThumbUrl = sanitizeSafeMatchingMediaUrl(topProperty.coverThumbUrl);
    const hasThumb = Boolean(safeThumbUrl && !imageError);

    const cerereContactLabel =
      cerere.clientName && cerere.clientName !== "Client nespecificat" ? cerere.clientName : "";
    const cererePhone = cleanCallablePhone(cerere.clientPhone);
    const cerereTelHref = cererePhone ? buildTelHref(cererePhone) : "";
    const cerereWaHref = cererePhone ? buildWhatsAppBusinessHref(cererePhone) : "";

    const matchedPropertyItems = useMemo<InterestedPropertySummary[]>(
      () =>
        matches.map((m) => ({
          id: m.property.id,
          code: (m.property.code || "").replace(/^#+/, ""),
          title: `${m.property.title} (${formatMatchingScorePercent(m.evaluation.overallScore)})`,
          kind: "proposed",
        })),
      [matches]
    );

    const handleCardClick = () => onOpenDetails(group);

    const handleCopyInternalLink = useCallback(
      async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!cerere.id) return;
        const internalUrl = getInternalMatchingUrl(cerere.id, topMatch.scope, {
          agencySubdomain: tenant?.subdomain,
          rootDomain: platformRootDomain,
        });
        const copied = await copyTextToClipboard(internalUrl);
        toast.success(
          copied
            ? "Linkul intern a fost copiat! (doar echipa agenției)"
            : `Link intern: ${internalUrl}`
        );
      },
      [cerere.id, topMatch.scope, tenant?.subdomain, platformRootDomain]
    );

    return (
      <div
        onClick={handleCardClick}
        className="bg-white rounded-xl border border-gray-200 hover:border-brand-gold/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs"
      >
        {/* Top Meta Bar: Matching ID (RM/SM) + "pentru" + Cerere ID tag on left, color-coded matching % on right */}
        <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span
              className="table-id-badge shrink-0"
              title={`ID Matching ${matchingCode}`}
            >
              <GitCompareArrows size={11} className="text-gray-400 shrink-0" />
              <span>{matchingCode}</span>
            </span>
            {cerereCodeClean && (
              <>
                <span className="text-[12px] sm:text-[11px] font-medium text-gray-600 leading-none">pentru</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenRecord) {
                      onOpenRecord(cerere.id);
                    } else {
                      handleCardClick();
                    }
                  }}
                  className="table-id-badge-interactive shrink-0 cursor-pointer"
                  title={`Deschide cererea ${cerereCodeClean}`}
                >
                  <ClipboardList size={11} className="text-gray-400 shrink-0" />
                  <span>{cerereCodeClean}</span>
                </button>
              </>
            )}
          </div>

          <span
            className={`inline-flex items-center px-2 py-1 rounded border text-[12px] sm:text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 ml-auto ${scoreBand.badgeClass}`}
            title={`Potrivire maximă: ${scoreDisplay} (${scoreBand.label})`}
          >
            {scoreDisplay}
          </span>
        </div>

        {/* Main Content Area: Cerere Title, Cerere Price Range, Cerere Contact, Agent + Property Thumbnail */}
        <div className="p-4 flex-1 flex items-stretch justify-between gap-3 bg-white hover:bg-gray-50/30 transition-colors">
          <div className="flex-1 min-w-0 flex flex-col justify-start gap-1.5">
            {/* Row 1: Title of the cerere */}
            <h3
              className="font-title text-[13px] sm:text-[12px] font-semibold text-gray-900 group-hover:text-brand-navy transition-colors leading-snug line-clamp-2"
              title={cerereTitle}
            >
              {cerereTitle}
            </h3>

            {/* Row 2: Price range of the cerere (identical style/color to Închirieri/Vânzări card) */}
            <div className="text-[13px] sm:text-[12px] font-semibold text-brand-navy font-sans tracking-normal leading-snug tabular-nums">
              {cererePriceDisplay}
            </div>

            {/* Row 3: Cerere contact (identical style to Cereri card) */}
            {cerereContactLabel ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (entityNav.isAvailable) {
                    entityNav.openContact({
                      id: cerere.contactId,
                      name: cerereContactLabel,
                      phone: cerere.clientPhone,
                      recordId: cerere.id,
                      recordCode: cerere.code,
                      roleHint: "cerere",
                      transactionHint: topMatch.scope === "sale" ? "Vanzare" : "Inchiriere",
                    });
                  }
                }}
                title={`Contact: ${cerereContactLabel}`}
                className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-700 hover:text-brand-navy hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug w-fit"
              >
                <User size={11} className="text-brand-gold shrink-0" />
                <span className="truncate">{cerereContactLabel}</span>
              </button>
            ) : (
              <div
                className="flex items-center gap-1.5 text-[12px] sm:text-[11px] leading-snug min-w-0"
                title="Contact"
              >
                <User size={11} className="text-brand-gold shrink-0" />
                <span className="truncate text-gray-400 font-normal">-</span>
              </div>
            )}

            {/* Row 4: Agent contact (identical style to Cereri card) */}
            {cerere.agentName ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (entityNav.isAvailable) {
                    entityNav.openStaff({
                      id: cerere.agentId,
                      name: cerere.agentName,
                      recordId: cerere.id,
                    });
                  }
                }}
                title={`Agent: ${cerere.agentName}`}
                className="flex items-center gap-1.5 text-[12px] sm:text-[11px] text-gray-700 hover:text-brand-navy hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug w-fit"
              >
                <Briefcase size={11} className="text-brand-gold shrink-0" />
                <span className="truncate">{cerere.agentName}</span>
              </button>
            ) : (
              <div
                className="flex items-center gap-1.5 text-[12px] sm:text-[11px] leading-snug min-w-0"
                title="Agent"
              >
                <Briefcase size={11} className="text-brand-gold shrink-0" />
                <span className="truncate text-gray-400 font-normal">-</span>
              </div>
            )}
          </div>

          {/* Right Thumbnail (exact classic LeadCard thumbnail geometry; hidden on mobile) */}
          <div className="hidden md:flex w-1/3 max-w-[33%] shrink-0 self-stretch relative rounded-lg overflow-hidden bg-gray-100 border border-gray-200 items-center justify-center shadow-2xs min-h-[96px]">
            {hasThumb ? (
              <img
                src={getThumbnailImageUrl(safeThumbUrl, 640)}
                alt={topProperty.title}
                loading="lazy"
                decoding="async"
                onError={() => setImageError(true)}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-brand-gold bg-gray-50">
                <Building2 size={18} className="text-brand-gold" />
              </div>
            )}
          </div>
        </div>

        {/* Dashed Divider + "Potrivire cu:" single-row property ID tags */}
        <div
          className="h-px w-full bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]"
          aria-hidden="true"
        />
        <div className="px-4 py-2.5 bg-white hover:bg-gray-50/30 transition-colors">
          <MolSingleRowPropertyTags
            label="Potrivire cu:"
            items={matchedPropertyItems}
            onItemClick={(item) => {
              if (item.id && onOpenRecord) {
                onOpenRecord(item.id);
              } else {
                handleCardClick();
              }
            }}
            onFallbackClick={handleCardClick}
          />
        </div>

        {/* Footer Area (classic LeadCard footer strip) */}
        <div
          onClick={handleCardClick}
          className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 hover:bg-gray-100/60 transition-all text-[12px] sm:text-[11px] select-none"
        >
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {cerereTelHref ? (
              <a
                href={cerereTelHref}
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`Apelează contact cerere (${cererePhone})`}
                aria-label={`Apelează contact cerere (${cererePhone})`}
              >
                <Phone size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr de telefon contact"
                aria-label="Fără număr de telefon contact"
              >
                <Phone size={13} />
              </button>
            )}

            {cerereWaHref ? (
              <a
                href={cerereWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`WhatsApp contact cerere (${cererePhone})`}
                aria-label={`WhatsApp contact cerere (${cererePhone})`}
              >
                <WhatsAppMiniIcon size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr WhatsApp contact"
                aria-label="Fără număr WhatsApp contact"
              >
                <WhatsAppMiniIcon size={13} />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyInternalLink}
              disabled={!cerere.id}
              className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-brand-navy hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Copiază link intern către acest matching (doar pentru echipa agenției)"
              aria-label="Copiază link intern"
            >
              <Link2 size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  }
);

MolMatchingCerereCard.displayName = "MolMatchingCerereCard";
