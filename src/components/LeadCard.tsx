import React, { useCallback, useMemo } from "react";
import {
  MapPin,
  Users,
  ChevronRight,
  Share2,
  ExternalLink,
  Building2,
  User,
  Phone,
  Briefcase,
  Tag,
  Link2,
  Check,
  X,
} from "lucide-react";
import { Lead, getRecordTransactionSection } from "../services/leadsService";
import { Contact } from "../services/contactsService";
import type { StaffMember } from "../services/staffService";
import toast from "react-hot-toast";
import { getInternalEntityUrl, getPublicShareUrl } from "../utils/shareUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { getActiveCrmTenantId } from "../core/crm/svc_crm-client";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import {
  EMPTY_CONTACTS,
  EMPTY_STAFF,
  buildTelHref,
  buildWhatsAppBusinessHref,
  extractLeadPresentation,
  formatCardPriceWithEuro,
  getLeadRoleDisplayLabel,
  getRoleTagClasses,
  resolveCardPhone,
  type InterestedPropertySummary,
} from "../utils/leadPresentationUtils";
import { MolSingleRowPropertyTags } from "../ui/molecules/common/mol_single-row-property-tags";

export { resolveCardPhone, buildTelHref, buildWhatsAppBusinessHref };

export const WhatsAppBusinessIcon: React.FC<{ size?: number; className?: string }> = React.memo(({
  size = 13,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    <path d="M9.75 8.5h2.6a1.75 1.75 0 0 1 0 3.5h-2.6V8.5z" />
    <path d="M9.75 12h3a1.75 1.75 0 0 1 0 3.5h-3V12z" />
  </svg>
));

WhatsAppBusinessIcon.displayName = "WhatsAppBusinessIcon";

export type LeadCardContext = "lead" | "cerere" | "property";

interface LeadCardProps {
  lead: Lead;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  cardContext?: LeadCardContext;
  onClick: () => void;
  onContactClick?: (contact: Contact) => void;
  onInterestedPropertyClick?: (item: InterestedPropertySummary) => void;
  onQuickViewClick?: () => void;
  quickViewLabel?: string;
  compactTypography?: boolean;
  marketReviewStatus?: "approved" | "rejected" | null;
  onApproveMarketLead?: () => void;
  onRejectMarketLead?: () => void;
}

/**
 * Memoized summary card for Leads, Cereri, and Properties grids.
 */
export const LeadCard: React.FC<LeadCardProps> = React.memo(({
  lead,
  contacts = EMPTY_CONTACTS,
  staffMembers = EMPTY_STAFF,
  cardContext = "property",
  onClick,
  onContactClick,
  onInterestedPropertyClick,
  onQuickViewClick,
  quickViewLabel = "Detalii",
  compactTypography = false,
  marketReviewStatus = null,
  onApproveMarketLead,
  onRejectMarketLead,
}) => {
  const { tenant, platformRootDomain } = useTenantContext();

  const {
    role,
    internalId,
    firstImage,
    specsLine,
    displayZone,
    zonesLine,
    compactTypeRoomsZoneLine,
    clientCategoryLine,
    budgetPriceDisplay,
    primaryOwnerContact,
    ownerDisplayName,
    primaryContact,
    primaryContactDisplayName,
    primaryContactCode,
    agentDisplayName,
    agentDisplayCode,
    interestedContacts,
    interestedProperties,
    extractedPhone,
    telHref,
    whatsappBusinessHref,
    externalAdUrl,
  } = useMemo(
    () => extractLeadPresentation(lead, contacts, staffMembers),
    [lead, contacts, staffMembers]
  );

  const renderInteresatDeSection = () => (
    <>
      <div
        className="h-px w-full bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]"
        aria-hidden="true"
      />
      <div
        onClick={onClick}
        className="px-4 py-2.5 bg-white hover:bg-gray-50/30 transition-colors"
      >
        <MolSingleRowPropertyTags
          label="Interesat:"
          items={interestedProperties}
          onItemClick={onInterestedPropertyClick}
          onFallbackClick={onClick}
        />
      </div>
    </>
  );

  const handleShare = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!lead.propertyId && !lead.id) return;
      void publishPublicShareSnapshot(lead, {
        tenantId: (lead as { tenantId?: string })?.tenantId || tenant?.id || getActiveCrmTenantId(),
      });
      const shareUrl = getPublicShareUrl(lead, {
        agencySubdomain: tenant?.subdomain,
        rootDomain: platformRootDomain,
      });
      const copied = await copyTextToClipboard(shareUrl);
      toast.success(copied ? "Linkul public a fost copiat!" : `Link: ${shareUrl}`);
    },
    [lead, tenant?.id, tenant?.subdomain, platformRootDomain]
  );

  const handleCopyInternalLink = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!lead.id && !lead.propertyId) return;
      const internalUrl = getInternalEntityUrl(lead, cardContext, {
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
    [lead, cardContext, tenant?.subdomain, platformRootDomain]
  );

  const transactionSection = getRecordTransactionSection(lead);
  const roleTagClasses = getRoleTagClasses(role, transactionSection);
  const roleDisplayLabel = getLeadRoleDisplayLabel(role, transactionSection);

  if (cardContext === "lead") {
    const isClientLead = role === "Chirias" || role === "Cumparator";
    const categoryTitleLabel =
      role === "Chirias" ? "Categorie chiriaș" : "Categorie cumpărător";
    const clickableContact = primaryContact || primaryOwnerContact;

    return (
      <div className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs">
        {/* Header: ID and Type of Lead */}
        <div
          onClick={onClick}
          className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2"
        >
          <span className="font-title text-[12px] font-normal text-gray-900 group-hover:text-[#051D35] transition-colors leading-snug tabular-nums truncate">
            {internalId ? `#${internalId}` : ""}
          </span>
          <span
            className={`font-title text-[12px] font-normal px-2 py-0.5 leading-snug rounded border shrink-0 ml-auto ${roleTagClasses}`}
          >
            {roleDisplayLabel}
          </span>
        </div>

        {/* Body: 2 Columns */}
        <div
          onClick={onClick}
          className="p-4 flex-1 flex items-stretch justify-between gap-3 bg-white hover:bg-gray-50/30 transition-colors"
        >
          {/* Column 1 */}
          <div className="flex-1 min-w-0 flex flex-col justify-start gap-1.5">
            {isClientLead ? (
              <>
                {/* Row 1: Property type + rooms + zones in one row with ellipsis */}
                <h3
                  className="font-title text-[12px] font-semibold text-gray-900 group-hover:text-[#051D35] transition-colors leading-snug truncate"
                  title={compactTypeRoomsZoneLine || lead.title}
                >
                  {compactTypeRoomsZoneLine || lead.title}
                </h3>

                {/* Row 2: Categorie chiriaș / cumpărător */}
                <div
                  className="flex items-center gap-1.5 text-[11px] leading-snug min-w-0"
                  title={`${categoryTitleLabel}: ${clientCategoryLine || "-"}`}
                >
                  <Tag size={11} className="text-[#BE9662] shrink-0" />
                  <span
                    className={`truncate ${
                      clientCategoryLine ? "text-gray-700 font-normal" : "text-gray-400 font-normal"
                    }`}
                  >
                    {clientCategoryLine || "-"}
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* Row 1: Apartment / Property title */}
                <h3
                  className="font-title text-[12px] font-semibold text-gray-900 group-hover:text-[#051D35] transition-colors leading-snug line-clamp-2"
                  title={lead.title}
                >
                  {lead.title}
                </h3>

                {/* Row 2: Property type + rooms + zones in one row with ellipsis */}
                {compactTypeRoomsZoneLine && (
                  <div
                    className="text-[11px] text-gray-700 font-normal leading-snug truncate"
                    title={compactTypeRoomsZoneLine}
                  >
                    {compactTypeRoomsZoneLine}
                  </div>
                )}
              </>
            )}

            {/* Row 3: Contact */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (clickableContact && onContactClick) {
                  onContactClick(clickableContact);
                } else {
                  onClick();
                }
              }}
              title={
                primaryContactDisplayName
                  ? `Contact: ${primaryContactDisplayName}${
                      primaryContactCode ? ` (${primaryContactCode})` : ""
                    }`
                  : "Contact"
              }
              className="flex items-center gap-1.5 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug"
            >
              <User size={11} className="text-[#BE9662] shrink-0" />
              <span className={`truncate ${primaryContactDisplayName ? "" : "text-gray-400"}`}>
                {primaryContactDisplayName || "-"}
              </span>
              {primaryContactCode && (
                <span className="shrink-0 tabular-nums text-gray-500">({primaryContactCode})</span>
              )}
            </button>

            {/* Row 4: Contact agent */}
            <div
              className="flex items-center gap-1.5 text-[11px] leading-snug min-w-0"
              title={
                agentDisplayName
                  ? `Agent: ${agentDisplayName}${agentDisplayCode ? ` (${agentDisplayCode})` : ""}`
                  : "Agent"
              }
            >
              <Briefcase size={11} className="text-[#BE9662] shrink-0" />
              <span
                className={`truncate ${
                  agentDisplayName ? "text-gray-700 font-normal" : "text-gray-400 font-normal"
                }`}
              >
                {agentDisplayName || "-"}
              </span>
              {agentDisplayName && agentDisplayCode && (
                <span className="shrink-0 tabular-nums text-gray-500">({agentDisplayCode})</span>
              )}
            </div>

            {/* Row 5: Zone values on one row with ellipsis */}
            <div
              className="flex items-center gap-1.5 text-[11px] leading-snug min-w-0"
              title={zonesLine ? `Zone: ${zonesLine}` : "Zone: -"}
            >
              <MapPin size={11} className="text-[#BE9662] shrink-0" />
              <span
                className={`truncate ${
                  zonesLine ? "text-gray-700 font-normal" : "text-gray-400 font-normal"
                }`}
              >
                {zonesLine || "-"}
              </span>
            </div>
          </div>

          {/* Column 2: Price only (no image on Lead cards) */}
          <div className="shrink-0 flex flex-col items-end justify-start">
            {(() => {
              const cardMaxPriceDisplay =
                budgetPriceDisplay === "Preț la cerere" ? "La cerere" : budgetPriceDisplay;
              return (
                <div
                  className="text-right leading-tight"
                  title={`Preț maxim: ${cardMaxPriceDisplay}`}
                >
                  <div className="text-[10px] font-medium text-gray-500 leading-tight">
                    Preț maxim
                  </div>
                  <div className="text-[12px] font-semibold text-[#051D35] font-sans tracking-normal leading-snug tabular-nums whitespace-nowrap">
                    {cardMaxPriceDisplay}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Interesat de section after body items with 4px dashed divider */}
        {renderInteresatDeSection()}

        {/* Footer: Phone, WhatsApp, and Internal Link aligned to the left */}
        <div
          onClick={onClick}
          className="px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 hover:bg-gray-100/60 transition-all text-[11px] select-none"
        >
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {telHref ? (
              <a
                href={telHref}
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`Apelează contact (${extractedPhone})`}
                aria-label={`Apelează contact (${extractedPhone})`}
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

            {whatsappBusinessHref ? (
              <a
                href={whatsappBusinessHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`WhatsApp contact (${extractedPhone})`}
                aria-label={`WhatsApp contact (${extractedPhone})`}
              >
                <WhatsAppBusinessIcon size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr WhatsApp contact"
                aria-label="Fără număr WhatsApp contact"
              >
                <WhatsAppBusinessIcon size={13} />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyInternalLink}
              disabled={!lead.id && !lead.propertyId}
              className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Copiază link intern către acest lead (doar pentru echipa agenției)"
              aria-label="Copiază link intern"
            >
              <Link2 size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 cursor-pointer group h-full flex flex-col overflow-hidden shadow-xs"
    >
      {/* Top Meta Bar */}
      <div
        onClick={onClick}
        className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2"
      >
        <span className="font-title text-[12px] font-normal text-gray-900 group-hover:text-[#051D35] transition-colors leading-snug tabular-nums truncate">
          {internalId ? `#${internalId}` : ""}
        </span>
        <span
          className={`font-title text-[12px] font-normal px-2 py-0.5 leading-snug rounded border shrink-0 ml-auto ${roleTagClasses}`}
        >
          {roleDisplayLabel}
        </span>
      </div>

      {/* Main Content Area */}
      <div
        onClick={onClick}
        className="p-4 flex-1 flex items-stretch justify-between gap-3 bg-white hover:bg-gray-50/30 transition-colors"
      >
        {/* Left Info Column */}
        <div className="flex-1 min-w-0 flex flex-col justify-start gap-1.5">
          {/* Title inside card body above price */}
          <h3 className="font-title text-[12px] font-semibold text-gray-900 group-hover:text-[#051D35] transition-colors leading-snug line-clamp-2">
            {lead.title}
          </h3>

          {/* Row 2: Price */}
          {cardContext === "cerere" ? (
            <div
              className={`${compactTypography ? "text-[12px] font-normal" : "text-[14px] font-semibold"} text-[#051D35] font-sans tracking-normal leading-snug`}
              title={`Preț maxim: ${formatCardPriceWithEuro(lead.price, "La cerere")}`}
            >
              <span className="text-[11px] font-medium text-gray-500 mr-1">Preț maxim:</span>
              <span className="tabular-nums">{formatCardPriceWithEuro(lead.price, "La cerere")}</span>
            </div>
          ) : (
            <div className={`${compactTypography ? "text-[12px] font-normal" : "text-[14px] font-semibold"} text-[#051D35] font-sans tracking-normal leading-snug`}>
              {formatCardPriceWithEuro(lead.price)}
            </div>
          )}

          {/* Row 3: Type of property, number of rooms, surface area */}
          {specsLine && (
            <div className="text-[11px] text-gray-700 font-normal leading-snug">
              {specsLine}
            </div>
          )}

          {/* Row 4: Area / Zone (Property cards keep Zone here; Cerere cards show Zone right after Agent) */}
          {cardContext === "property" && (
            <div className="flex items-center gap-1 text-[11px] text-gray-700 font-normal truncate leading-snug">
              <MapPin size={11} className="text-[#BE9662] shrink-0" />
              <span className="truncate">{displayZone}</span>
            </div>
          )}

          {/* Row 4b: Profil chiriaș on Cereri cards */}
          {cardContext === "cerere" && role === "Chirias" && clientCategoryLine && (
            <div
              className="flex items-center gap-1 text-[11px] text-gray-700 font-normal truncate leading-snug"
              title={`Profil chiriaș: ${clientCategoryLine}`}
            >
              <Tag size={11} className="text-[#BE9662] shrink-0" />
              <span className="truncate">{clientCategoryLine}</span>
            </div>
          )}

          {/* Row 5: Contact link button */}
          {cardContext === "cerere" ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const targetContact = primaryContact || primaryOwnerContact;
                  if (targetContact && onContactClick) {
                    onContactClick(targetContact);
                  } else {
                    onClick();
                  }
                }}
                title={
                  primaryContactDisplayName || ownerDisplayName
                    ? `Contact: ${primaryContactDisplayName || ownerDisplayName}${
                        primaryContactCode ? ` (${primaryContactCode})` : ""
                      }`
                    : "Contact"
                }
                className="flex items-center gap-1 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug"
              >
                <User size={11} className="text-[#BE9662] shrink-0" />
                <span
                  className={`truncate ${
                    primaryContactDisplayName || ownerDisplayName ? "" : "text-gray-400"
                  }`}
                >
                  {primaryContactDisplayName || ownerDisplayName || "-"}
                </span>
                {(primaryContactCode || primaryOwnerContact?.contactId) && (
                  <span className="shrink-0 tabular-nums text-gray-500">
                    ({primaryContactCode || primaryOwnerContact?.contactId})
                  </span>
                )}
              </button>

              {/* Agent row */}
              <div
                className="flex items-center gap-1 text-[11px] leading-snug min-w-0"
                title={
                  agentDisplayName
                    ? `Agent: ${agentDisplayName}${agentDisplayCode ? ` (${agentDisplayCode})` : ""}`
                    : "Agent"
                }
              >
                <Briefcase size={11} className="text-[#BE9662] shrink-0" />
                <span
                  className={`truncate ${
                    agentDisplayName ? "text-gray-700 font-normal" : "text-gray-400 font-normal"
                  }`}
                >
                  {agentDisplayName || "-"}
                </span>
                {agentDisplayName && agentDisplayCode && (
                  <span className="shrink-0 tabular-nums text-gray-500">({agentDisplayCode})</span>
                )}
              </div>

              {/* Zone values row right after Agent (single row with ellipsis) */}
              <div
                className="flex items-center gap-1 text-[11px] leading-snug min-w-0"
                title={zonesLine ? `Zone: ${zonesLine}` : "Zone: -"}
              >
                <MapPin size={11} className="text-[#BE9662] shrink-0" />
                <span
                  className={`truncate ${
                    zonesLine ? "text-gray-700 font-normal" : "text-gray-400 font-normal"
                  }`}
                >
                  {zonesLine || "-"}
                </span>
              </div>
            </>
          ) : (
            ownerDisplayName && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (primaryOwnerContact && onContactClick) {
                    onContactClick(primaryOwnerContact);
                  } else {
                    onClick();
                  }
                }}
                title={`Contact: ${ownerDisplayName}${
                  primaryOwnerContact?.contactId ? ` (${primaryOwnerContact.contactId})` : ""
                }`}
                className="flex items-center gap-1 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug"
              >
                <User size={11} className="text-[#BE9662] shrink-0" />
                <span className="truncate">{ownerDisplayName}</span>
                {primaryOwnerContact?.contactId && (
                  <span className="shrink-0 tabular-nums">({primaryOwnerContact.contactId})</span>
                )}
              </button>
            )
          )}

          {/* Row 6: Interested contacts under owner */}
          {interestedContacts.map((contact, idx) => {
            const contactName =
              `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
              contact.phone ||
              "Contact interesat";
            return (
              <button
                key={contact.id || idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onContactClick) {
                    onContactClick(contact);
                  } else {
                    onClick();
                  }
                }}
                className="flex items-center gap-1 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer leading-snug"
              >
                <Users size={11} className="text-[#BE9662] shrink-0" />
                <span className="truncate">{contactName}</span>
                {contact.contactId && (
                  <span className="shrink-0 tabular-nums">({contact.contactId})</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Thumbnail: only on Property cards (removed on Cereri) */}
        {cardContext === "property" && (
          <div className="w-1/3 max-w-[33%] shrink-0 self-stretch relative rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center shadow-2xs min-h-[96px]">
            {firstImage ? (
              <img
                src={getThumbnailImageUrl(firstImage, 640)}
                alt={lead.title}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#BE9662] bg-gray-50">
                <Building2 size={18} className="text-[#BE9662]" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interesat de section after body items for Cereri with 4px dashed divider */}
      {cardContext === "cerere" && renderInteresatDeSection()}

      {/* Footer Area */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          (onQuickViewClick ?? onClick)();
        }}
        className={`px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between hover:bg-gray-100/60 transition-all ${compactTypography ? "text-[11px]" : "text-[12px]"} select-none`}
      >
        <div
          className="flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Contact Actions: Phone, then WhatsApp Business */}
          {telHref ? (
            <a
              href={telHref}
              className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer`}
              title={`Apelează ${extractedPhone}`}
              aria-label={`Apelează ${extractedPhone}`}
            >
              <Phone size={13} />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-300 cursor-not-allowed`}
              title="Fără număr de telefon disponibil"
              aria-label="Fără număr de telefon disponibil"
            >
              <Phone size={13} />
            </button>
          )}

          {whatsappBusinessHref ? (
            <a
              href={whatsappBusinessHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer`}
              title={`Deschide în WhatsApp Business (${extractedPhone})`}
              aria-label={`Deschide în WhatsApp Business (${extractedPhone})`}
            >
              <WhatsAppBusinessIcon size={13} />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-300 cursor-not-allowed`}
              title="Fără număr pentru WhatsApp Business"
              aria-label="Fără număr pentru WhatsApp Business"
            >
              <WhatsAppBusinessIcon size={13} />
            </button>
          )}

          {/* Internal Link (for Cereri & Proprietăți) */}
          <button
            type="button"
            onClick={handleCopyInternalLink}
            disabled={!lead.id && !lead.propertyId}
            className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer`}
            title={
              cardContext === "cerere"
                ? "Copiază link intern către această cerere (doar pentru echipa agenției)"
                : "Copiază link intern către această proprietate (doar pentru echipa agenției)"
            }
            aria-label="Copiază link intern"
          >
            <Link2 size={13} />
          </button>

          {/* External Original Ad URL (Proprietăți only) */}
          {cardContext === "property" &&
            (externalAdUrl ? (
              <a
                href={externalAdUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer`}
                title="Deschide anunțul original pe platforma externă"
                aria-label="Deschide anunțul original pe platforma externă"
              >
                <ExternalLink size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-300 cursor-not-allowed`}
                title="Fără link sursă extern"
                aria-label="Fără link sursă extern"
              >
                <ExternalLink size={13} />
              </button>
            ))}
        </div>

        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {cardContext === "property" ? (
            <>
              <button
                type="button"
                onClick={handleShare}
                className={`h-6 w-6 rounded-md flex items-center justify-center ${compactTypography ? "text-[11px]" : ""} text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer`}
                title="Distribuie link public extern"
                aria-label="Distribuie link public extern"
              >
                <Share2 size={13} />
              </button>
              {onApproveMarketLead && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onApproveMarketLead();
                  }}
                  className={`h-6 w-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    marketReviewStatus === "approved"
                      ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200/80"
                      : "text-gray-600 hover:text-emerald-700 hover:bg-emerald-50"
                  }`}
                  title={
                    marketReviewStatus === "approved"
                      ? "Aprobat (click pentru a anula)"
                      : "Aprobă proprietatea"
                  }
                  aria-label="Aprobă proprietatea"
                >
                  <Check size={13} />
                </button>
              )}
              {onRejectMarketLead && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRejectMarketLead();
                  }}
                  className={`h-6 w-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                    marketReviewStatus === "rejected"
                      ? "bg-red-100 text-red-700 hover:bg-red-200/80"
                      : "text-gray-600 hover:text-red-700 hover:bg-red-50"
                  }`}
                  title={
                    marketReviewStatus === "rejected"
                      ? "Refuzat (click pentru a anula)"
                      : "Refuză proprietatea"
                  }
                  aria-label="Refuză proprietatea"
                >
                  <X size={13} />
                </button>
              )}
            </>
          ) : (
            <div className={`flex items-center gap-1 ${compactTypography ? "text-[11px]" : "text-[12px]"} font-semibold text-gray-600 group-hover:text-[#051D35] transition-colors`}>
              <span>{quickViewLabel}</span>
              <ChevronRight size={13} className="text-[#BE9662]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

LeadCard.displayName = "LeadCard";

