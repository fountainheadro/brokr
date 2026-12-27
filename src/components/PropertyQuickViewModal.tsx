import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  X, 
  User, 
  MapPin, 
  Tag, 
  Users, 
  Plus, 
  MessageCircle, 
  Trash2, 
  Share2, 
  Building2, 
  Check, 
  Copy, 
  ExternalLink,
  Globe,
  Link2,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { contactsService, Contact, isOwnerContactType } from "../services/contactsService";
import {
  Lead,
  getLeadRole,
  getRecordStatusDisplayLabel,
  getRecordTransactionSection,
  isCerereRecord,
  isClientLeadRecord,
  leadsService,
} from "../services/leadsService";
import { needsCanonicalHydration } from "../core/crm/svc_lead-projection";
import { getInternalEntityUrl, getPublicShareUrl } from "../utils/shareUtils";
import { publishPublicShareSnapshot } from "../services/publicShareService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../core/crm/ctx_entity-navigation";
import { getThumbnailImageUrl } from "../utils/imageUtils";
import { copyTextToClipboard } from "../utils/clipboardUtils";
import { sanitizeExternalHttpUrl } from "../utils/urlUtils";
import { getLeadRoleDisplayLabel, getRoleTagClasses } from "../utils/leadPresentationUtils";

const formatWhatsAppLink = (phone: string) => {
  const cleanPhone = phone.replace(/\D/g, "");
  const finalPhone = cleanPhone.startsWith("0") ? `40${cleanPhone.substring(1)}` : cleanPhone;
  return `https://wa.me/${finalPhone}`;
};

interface PropertyQuickViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: Lead | null;
  contacts: Contact[];
  onContactClick: (contact: Contact) => void;
  onAddContactClick: () => void;
  onOpenDetails?: (lead: Lead) => void;
}

export const PropertyQuickViewModal: React.FC<PropertyQuickViewModalProps> = ({ 
  isOpen, 
  onClose, 
  lead, 
  contacts,
  onContactClick,
  onAddContactClick,
  onOpenDetails,
}) => {
  const { tenant, platformRootDomain } = useTenantContext();
  const entityNav = useEntityNavigation();
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const shareTimerRef = useRef<number | null>(null);
  const phoneTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      if (phoneTimerRef.current !== null) window.clearTimeout(phoneTimerRef.current);
    };
  }, []);

  if (!isOpen || !lead) return null;

  const role = getLeadRole(lead);
  const transactionSection = getRecordTransactionSection(lead);
  const isRentTx = transactionSection === "Inchiriere";
  const isClientLead = isClientLeadRecord(lead);
  const isCerere = isCerereRecord(lead);
  const isLeadOrCerere = isClientLead || isCerere;
  const ownerDisplayLabel = isRentTx ? "Locator" : "Proprietar";
  const renterBuyerContacts = contacts.filter(c => c.type === "Renter" || c.type === "Buyer");
  const ownerContacts = contacts.filter((c) => isOwnerContactType(c.type));

  const publicShareUrl =
    !isLeadOrCerere && (lead.propertyId || lead.id)
      ? getPublicShareUrl(lead, {
          agencySubdomain: tenant?.subdomain,
          rootDomain: platformRootDomain,
        })
      : "";

  const internalShareUrl =
    lead.propertyId || lead.id
      ? getInternalEntityUrl(lead, isCerere ? "cerere" : isClientLead ? "lead" : "property", {
          agencySubdomain: tenant?.subdomain,
          rootDomain: platformRootDomain,
        })
      : "";

  const handleShare = async () => {
    if (isLeadOrCerere) {
      if (!internalShareUrl) return;
      const copiedOk = await copyTextToClipboard(internalShareUrl);
      if (copiedOk) {
        setCopiedShare(true);
        if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
        shareTimerRef.current = window.setTimeout(() => {
          setCopiedShare(false);
          shareTimerRef.current = null;
        }, 2000);
        toast.success("Linkul intern a fost copiat! (doar echipa agenției)");
      } else {
        toast.success("Link intern: " + internalShareUrl);
      }
      return;
    }

    if (!publicShareUrl) return;
    if (needsCanonicalHydration(lead) && lead.id) {
      void leadsService.getLead(lead.id).then((canonical) => {
        if (canonical) {
          void publishPublicShareSnapshot(canonical, { tenantId: tenant?.id, force: true });
        }
      });
    } else {
      void publishPublicShareSnapshot(lead, { tenantId: tenant?.id, force: true });
    }
    const copiedOk = await copyTextToClipboard(publicShareUrl);
    if (copiedOk) {
      setCopiedShare(true);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => {
        setCopiedShare(false);
        shareTimerRef.current = null;
      }, 2000);
      toast.success("Linkul public de prezentare a fost copiat!");
    } else {
      toast.success("Link: " + publicShareUrl);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    const copiedOk = await copyTextToClipboard(phone);
    if (copiedOk) {
      setCopiedPhone(true);
      if (phoneTimerRef.current !== null) window.clearTimeout(phoneTimerRef.current);
      phoneTimerRef.current = window.setTimeout(() => {
        setCopiedPhone(false);
        phoneTimerRef.current = null;
      }, 2000);
      toast.success("Numărul de telefon a fost copiat!");
    } else {
      toast.error("Nu s-a putut copia numărul.");
    }
  };

  const internalId = lead.propertyId || (lead.id ? lead.id.slice(0, 5) : "");
  const rooms = lead.extractedData?.crmData?.caracteristici?.detalii?.camere || lead.rooms;
  const suprafata = lead.extractedData?.crmData?.caracteristici?.suprafete?.utila || (lead.usefulArea ? String(lead.usefulArea) : undefined);

  // Extract thumbnail
  const images = lead.extractedData?.crmData?.imagini;
  const rawFirstImage = (images && typeof images === 'object') ? (
    images?.living?.[0] || images?.camera?.[0] || images?.bucatarie?.[0] || images?.alteSpatii?.[0]
  ) : null;
  const displayImage = typeof rawFirstImage === 'object' && rawFirstImage !== null
    ? rawFirstImage.original
    : (typeof rawFirstImage === 'string' ? rawFirstImage : (lead.coverImage || lead.coverThumbUrl || null));

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[350] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-xl shadow-2xl border border-gray-200 w-full max-w-2xl overflow-hidden z-10 flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/50 shrink-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-gold/10 border border-brand-gold/20 flex items-center justify-center text-brand-gold shrink-0">
                <Building2 size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-title text-[14px] sm:text-sm font-semibold text-gray-900 truncate">
                    {lead.title}
                  </h3>
                  {internalId && (
                    <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-sans font-normal px-2 py-1 rounded bg-brand-navy/5 text-brand-navy border border-brand-navy/15 shrink-0 tabular-nums">
                      <Building2 size={10} className="text-gray-400 shrink-0" />
                      <span>{internalId.replace(/^#+/, "")}</span>
                    </span>
                  )}
                  <span
                    className={`text-[12px] sm:text-[10px] font-normal px-2 py-1 rounded border tracking-wide uppercase ${getRoleTagClasses(
                      role,
                      transactionSection
                    )}`}
                  >
                    {getLeadRoleDisplayLabel(role, transactionSection)}
                  </span>
                </div>
                <p className="text-[13px] sm:text-[11px] text-gray-500 font-normal truncate mt-1">
                  Detalii lead, proprietate și contacte interesate
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-3">
              {/* Share / Internal Link Button */}
              <button
                type="button"
                onClick={handleShare}
                className="h-[44px] sm:h-8 px-3 rounded-md border border-gray-200 bg-white hover:bg-amber-50/50 hover:border-brand-gold/40 text-gray-700 hover:text-brand-navy text-[13px] sm:text-xs font-semibold flex items-center gap-2 transition-all shadow-2xs cursor-pointer"
                title={
                  isLeadOrCerere
                    ? "Copiază link intern (doar pentru echipa agenției)"
                    : isRentTx
                      ? "Copiază link public de prezentare (fără date locator)"
                      : "Copiază link public de prezentare (fără date proprietar)"
                }
              >
                {copiedShare ? (
                  <Check size={13} className="text-emerald-600" />
                ) : isLeadOrCerere ? (
                  <Link2 size={13} className="text-brand-gold" />
                ) : (
                  <Share2 size={13} className="text-brand-gold" />
                )}
                <span>{copiedShare ? "Copiat!" : isLeadOrCerere ? "Link intern" : "Distribuie"}</span>
              </button>

              {publicShareUrl && (
                <a
                  href={publicShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-[44px] sm:w-8 h-[44px] sm:h-8 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-900 transition-colors shadow-2xs"
                  title="Deschide pagina publică a leadului"
                >
                  <Globe size={13} />
                </a>
              )}

              {sanitizeExternalHttpUrl(lead.url) && (
                <a
                  href={sanitizeExternalHttpUrl(lead.url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-[44px] sm:w-8 h-[44px] sm:h-8 flex items-center justify-center rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-gray-900 transition-colors shadow-2xs"
                  title="Deschide anunțul sursă"
                >
                  <ExternalLink size={13} />
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                title="Închide"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Body Content */}
          <div className="p-5 space-y-4 text-[13px] sm:text-xs overflow-y-auto">

            {/* Property Overview Card */}
            <div className="p-4 bg-gray-50/50 border border-gray-200 rounded-lg space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy uppercase tracking-wider flex items-center gap-2">
                  <Tag size={12} className="text-brand-gold" />
                  <span>Informații Imobil</span>
                </h4>
                <span className="text-[16px] sm:text-base font-normal text-brand-navy font-sans tabular-nums">
                  {lead.price || "Preț la cerere"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-8 grid grid-cols-2 gap-4 text-[13px] sm:text-xs">
                  <div className="p-3 rounded-md bg-white border border-gray-200">
                    <span className="block text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase mb-1">Tranzacție</span>
                    <span className="font-normal text-gray-800">{lead.transactionType || "Vânzare"}</span>
                  </div>

                  <div className="p-3 rounded-md bg-white border border-gray-200">
                    <span className="block text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase mb-1">Categorie</span>
                    <span className="font-normal text-gray-800">{lead.categoria || "Apartament"}</span>
                  </div>

                  <div className="p-3 rounded-md bg-white border border-gray-200">
                    <span className="block text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase mb-1">Camere</span>
                    <span className="font-normal text-gray-800">{rooms ? `${rooms} camere` : "-"}</span>
                  </div>

                  <div className="p-3 rounded-md bg-white border border-gray-200">
                    <span className="block text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase mb-1">Suprafață utilă</span>
                    <span className="font-normal text-gray-800">{suprafata ? `${suprafata} mp` : "-"}</span>
                  </div>

                  <div className="p-3 rounded-md bg-white border border-gray-200 col-span-2 flex items-center gap-2">
                    <MapPin size={13} className="text-brand-gold shrink-0" />
                    <span className="text-gray-700 font-normal truncate">{lead.zone || "București"}</span>
                  </div>
                </div>

                {/* Thumbnail */}
                <div className="sm:col-span-4">
                  <div className="w-full h-28 rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center shadow-2xs">
                    {displayImage ? (
                      <img 
                        src={getThumbnailImageUrl(displayImage, 640)} 
                        alt={lead.title}
                        decoding="async"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-gray-300">
                        <Building2 size={24} className="text-gray-300 mb-1" />
                        <span className="text-[12px] sm:text-[10px] font-semibold uppercase text-gray-400">Fără imagine</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Split Sections: Proprietar & Contacte interesate */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              {/* Section 1: Proprietar */}
              <div className="p-4 bg-white border border-gray-200 rounded-lg space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <h4 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-2">
                      <User size={13} className="text-brand-navy" />
                      <span>{ownerDisplayLabel}</span>
                    </h4>
                    <button
                      type="button"
                      onClick={onAddContactClick}
                      className="h-6 px-2 text-[13px] sm:text-[11px] font-medium text-brand-navy hover:bg-gray-100 rounded transition-colors flex items-center gap-1"
                      title="Adaugă contact"
                    >
                      <Plus size={12} className="text-brand-gold" />
                      <span>Adaugă</span>
                    </button>
                  </div>

                  {/* Primary Owner Box */}
                  <div className="mt-3 p-3 rounded-md bg-gray-50 border border-gray-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {entityNav.isAvailable && isMeaningfulPersonLabel(lead.ownerName) ? (
                        <button
                          type="button"
                          onClick={() => {
                            entityNav.openContact({
                              name: lead.ownerName,
                              phone: lead.ownerPhone,
                              recordId: lead.id,
                              roleHint: "owner",
                              transactionHint: isRentTx ? "Inchiriere" : "Vanzare",
                            });
                            onClose();
                          }}
                          className="font-normal text-gray-900 hover:text-brand-navy hover:underline text-[13px] sm:text-xs truncate text-left cursor-pointer"
                          title={`Deschide detalii contact: ${lead.ownerName}`}
                        >
                          {lead.ownerName}
                        </button>
                      ) : (
                        <span className="font-normal text-gray-900 text-[13px] sm:text-xs truncate">
                          {lead.ownerName || "Nespecificat"}
                        </span>
                      )}
                      <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                        Principal
                      </span>
                    </div>

                    {lead.ownerPhone && lead.ownerPhone !== "Nespecificat" ? (
                      <div className="flex items-center justify-between pt-2 border-t border-gray-200/60">
                        <span className="font-sans font-normal text-gray-800 text-[13px] sm:text-xs tabular-nums">
                          {lead.ownerPhone}
                        </span>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(lead.ownerPhone)}
                            className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-white transition-colors"
                            title="Copiază telefon"
                          >
                            {copiedPhone ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                          </button>

                          <a
                            href={formatWhatsAppLink(lead.ownerPhone)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-6 px-2 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[12px] sm:text-[10px] font-semibold flex items-center gap-1 border border-emerald-200 transition-colors"
                            title="WhatsApp"
                          >
                            <MessageCircle size={10} />
                            <span>WA</span>
                          </a>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[13px] sm:text-[11px] text-gray-400 font-normal italic">Telefon nespecificat</p>
                    )}
                  </div>

                  {/* Additional Owner Contacts */}
                  {ownerContacts.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <span className="text-[12px] sm:text-[10px] font-semibold text-gray-400 uppercase block">
                        Alte contacte {isRentTx ? "locator" : "proprietar"} ({ownerContacts.length})
                      </span>
                      {ownerContacts.map((contact, idx) => (
                        <div
                          key={contact.id || idx}
                          onClick={() => { onContactClick(contact); onClose(); }}
                          className="flex items-center justify-between p-2 rounded bg-gray-50 hover:bg-gray-100/70 border border-gray-200 transition-colors cursor-pointer text-[13px] sm:text-xs group"
                        >
                          <span className="font-normal text-gray-800 group-hover:text-brand-navy group-hover:underline">
                            {contact.firstName} {contact.lastName}
                          </span>
                          <span className="font-sans font-normal text-gray-500 text-[13px] sm:text-[11px] tabular-nums">{contact.phone}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Contacte Interesate */}
              <div className="p-4 bg-white border border-gray-200 rounded-lg space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <h4 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-2">
                      <Users size={13} className="text-brand-gold" />
                      <span>Contacte Interesate ({renterBuyerContacts.length})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={onAddContactClick}
                      className="h-6 px-2 text-[13px] sm:text-[11px] font-medium text-brand-navy hover:bg-gray-100 rounded transition-colors flex items-center gap-1"
                      title="Adaugă client"
                    >
                      <Plus size={12} className="text-brand-gold" />
                      <span>Adaugă</span>
                    </button>
                  </div>

                  {renterBuyerContacts.length > 0 ? (
                    <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                      {renterBuyerContacts.map((contact, idx) => (
                        <div
                          key={contact.id || idx}
                          onClick={() => { onContactClick(contact); onClose(); }}
                          className="flex items-center justify-between p-3 rounded bg-gray-50 hover:bg-gray-100/70 border border-gray-200 transition-colors cursor-pointer text-[13px] sm:text-xs group"
                        >
                          <div>
                            <span className="font-normal text-gray-900 block group-hover:text-brand-navy group-hover:underline">
                              {contact.firstName} {contact.lastName}
                            </span>
                            <span
                              className={`text-[11px] sm:text-[9px] font-normal px-2 py-1 rounded border mt-1 inline-block ${getRoleTagClasses(
                                contact.type === "Buyer" ? "Cumparator" : "Chirias",
                                contact.type === "Buyer" ? "Vanzare" : "Inchiriere"
                              )}`}
                            >
                              {contact.type === "Buyer" ? "Cumpărător" : "Chiriaș"}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="font-sans font-normal text-gray-600 text-[13px] sm:text-[11px] tabular-nums">{contact.phone}</span>
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!contact.id) return;
                                try {
                                  await contactsService.deleteContact(contact.id);
                                  toast.success('Contact șters');
                                } catch {
                                  toast.error('Eroare la ștergere');
                                }
                              }}
                              className="p-1 text-gray-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                              title="Șterge contact"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-col items-center justify-center py-6 text-center bg-gray-50 rounded border border-dashed border-gray-200">
                      <Users size={20} className="text-gray-300 mb-1" />
                      <p className="text-[13px] sm:text-[11px] text-gray-400">Niciun contact alocat</p>
                    </div>
                  )}
                </div>
              </div>

            </div>

          </div>

          {/* Footer Bar */}
          <div className="px-5 py-4 flex items-center justify-between border-t border-gray-100 bg-gray-50/50 shrink-0">
            <span className="text-[13px] sm:text-[11px] text-gray-400 font-sans">
              Status: <strong className="font-semibold text-gray-700">{getRecordStatusDisplayLabel(lead)}</strong>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-[44px] sm:h-8 px-3 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors cursor-pointer text-[13px] sm:text-xs font-medium"
              >
                Închide
              </button>
              {onOpenDetails && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenDetails(lead);
                    onClose();
                  }}
                  className="h-[44px] sm:h-8 px-3 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <span>Deschide detalii</span>
                  <ArrowUpRight size={13} className="text-brand-gold" />
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
