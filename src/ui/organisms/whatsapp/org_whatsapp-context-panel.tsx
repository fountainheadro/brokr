import React, { useMemo } from "react";
import {
  Building2,
  ClipboardList,
  ExternalLink,
  Inbox,
  Mail,
  Phone,
  Send,
  User,
  X,
} from "lucide-react";
import type { WhatsAppConversation } from "../../../core/whatsapp/typ_whatsapp";
import type { Contact } from "../../../services/contactsService";
import {
  type Lead,
  isCerereRecord,
  isClientLeadRecord,
  isPropertyRecord,
} from "../../../services/leadsService";
import {
  formatPhoneForDisplay,
  getInitials,
  phonesMatch,
} from "../../../core/whatsapp/utl_whatsapp-phone";

export interface OrgWhatsAppContextPanelProps {
  conversation: WhatsAppConversation;
  contacts: Contact[];
  leads: Lead[];
  onClose: () => void;
  onSelectContact?: (contact: Contact) => void;
  onSelectLead?: (lead: Lead) => void;
  onQuickShareProperty?: (property: Lead) => void;
}

export const OrgWhatsAppContextPanel: React.FC<OrgWhatsAppContextPanelProps> = React.memo(
  ({
    conversation,
    contacts,
    leads,
    onClose,
    onSelectContact,
    onSelectLead,
    onQuickShareProperty,
  }) => {
    const matchedContact = useMemo(() => {
      if (conversation.contactId) {
        const byId = contacts.find((c) => c.id === conversation.contactId);
        if (byId) return byId;
      }
      return contacts.find((c) => phonesMatch(c.phone, conversation.phoneE164)) || null;
    }, [contacts, conversation.contactId, conversation.phoneE164]);

    const relatedRecords = useMemo(() => {
      const matchedLeads: Lead[] = [];
      const matchedCereri: Lead[] = [];
      const matchedProperties: Lead[] = [];
      const linkedSet = new Set([
        ...(conversation.linkedLeadIds || []),
        ...(conversation.linkedPropertyIds || []),
      ]);

      for (const item of leads) {
        const isMatch =
          linkedSet.has(item.id || "") ||
          (item.propertyId && linkedSet.has(item.propertyId)) ||
          phonesMatch(item.ownerPhone, conversation.phoneE164) ||
          (matchedContact?.id &&
            (item.contactId === matchedContact.id ||
              (item.extractedData as any)?.contactId === matchedContact.id));
        if (!isMatch) continue;
        if (isPropertyRecord(item)) matchedProperties.push(item);
        else if (isCerereRecord(item)) matchedCereri.push(item);
        else if (isClientLeadRecord(item)) matchedLeads.push(item);
      }

      return { matchedLeads, matchedCereri, matchedProperties };
    }, [leads, conversation, matchedContact]);

    const matchedContactName = matchedContact
      ? `${matchedContact.firstName || ""} ${matchedContact.lastName || ""}`.trim() ||
        matchedContact.company ||
        matchedContact.companyDetails?.denumireSocietate ||
        ""
      : "";

    const displayName =
      matchedContactName ||
      conversation.contactName ||
      formatPhoneForDisplay(conversation.phoneE164);

    return (
      <aside className="w-[300px] xl:w-[320px] shrink-0 h-full bg-white border-l border-gray-200 flex flex-col min-h-0">
        <div className="h-[58px] px-4 border-b border-gray-200 flex items-center justify-between shrink-0">
          <span className="text-[15px] sm:text-[13px] font-semibold text-brand-navy">Context CRM</span>
          <button
            type="button"
            onClick={onClose}
            className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
            title="Închide panoul CRM"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 min-h-0">
          {/* Contact summary */}
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-brand-navy text-white text-[15px] sm:text-[13px] font-bold flex items-center justify-center shrink-0">
                {getInitials(displayName)}
              </div>
              <div className="min-w-0">
                <div className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  {displayName}
                </div>
                <div className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                  {formatPhoneForDisplay(conversation.phoneE164)}
                </div>
              </div>
            </div>

            {matchedContact ? (
              <div className="space-y-1.5 text-[14px] sm:text-[12px] text-gray-600 pt-1 border-t border-gray-200/70">
                {matchedContact.contactId && (
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400">Cod contact</span>
                    <span className="font-medium text-brand-navy">{matchedContact.contactId}</span>
                  </div>
                )}
                {matchedContact.email && (
                  <div className="flex items-center gap-1.5 truncate">
                    <Mail size={12} className="text-gray-400 shrink-0" />
                    <span className="truncate">{matchedContact.email}</span>
                  </div>
                )}
                {matchedContact.responsible && (
                  <div className="flex items-center gap-1.5 truncate">
                    <User size={12} className="text-gray-400 shrink-0" />
                    <span className="truncate">Agent: {matchedContact.responsible}</span>
                  </div>
                )}
                {onSelectContact && (
                  <button
                    type="button"
                    onClick={() => onSelectContact(matchedContact)}
                    className="mt-2 w-full h-[44px] sm:h-8 rounded-lg border border-brand-navy/20 bg-white text-brand-navy text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Deschide fișa contactului</span>
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>
            ) : (
              <div className="text-[13px] sm:text-[11px] text-gray-500 bg-white border border-dashed border-gray-200 rounded-lg p-2.5">
                Acest număr nu este încă asociat unui contact existent din CRM.
              </div>
            )}
          </div>

          {/* Linked Properties */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wide text-gray-500 inline-flex items-center gap-1.5">
                <Building2 size={12} className="text-brand-gold" />
                Proprietăți asociate ({relatedRecords.matchedProperties.length})
              </span>
            </div>
            {relatedRecords.matchedProperties.length === 0 ? (
              <p className="text-[14px] sm:text-[12px] text-gray-400">Nicio proprietate asociată.</p>
            ) : (
              <div className="space-y-2">
                {relatedRecords.matchedProperties.slice(0, 5).map((prop) => (
                  <div
                    key={prop.id}
                    className="p-2.5 rounded-lg border border-gray-200 bg-white hover:border-brand-navy/30 transition-colors space-y-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectLead?.(prop)}
                      className="text-left w-full cursor-pointer"
                    >
                      <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy line-clamp-2">
                        {prop.title || prop.propertyId || "Proprietate"}
                      </div>
                      <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 flex items-center justify-between">
                        <span>{prop.zone || "Zonă nespecificată"}</span>
                        <span className="font-semibold text-brand-navy">
                          {prop.price ? `${prop.price} €` : ""}
                        </span>
                      </div>
                    </button>
                    {onQuickShareProperty && (
                      <button
                        type="button"
                        onClick={() => onQuickShareProperty(prop)}
                        className="w-full h-[40px] sm:h-7 rounded bg-gray-50 hover:bg-brand-gold/15 text-[13px] sm:text-[11px] font-medium text-brand-navy inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <Send size={11} className="text-brand-gold" />
                        <span>Trimite prezentarea în chat</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Linked Cereri */}
          <div className="space-y-2">
            <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wide text-gray-500 inline-flex items-center gap-1.5">
              <ClipboardList size={12} className="text-brand-gold" />
              Cereri ({relatedRecords.matchedCereri.length})
            </span>
            {relatedRecords.matchedCereri.length === 0 ? (
              <p className="text-[14px] sm:text-[12px] text-gray-400">Nicio cerere activă.</p>
            ) : (
              <div className="space-y-1.5">
                {relatedRecords.matchedCereri.slice(0, 5).map((cerere) => (
                  <button
                    key={cerere.id}
                    type="button"
                    onClick={() => onSelectLead?.(cerere)}
                    className="w-full p-2.5 rounded-lg border border-gray-200 bg-white hover:border-brand-navy/30 text-left transition-colors cursor-pointer"
                  >
                    <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                      {cerere.title || cerere.ownerName || "Cerere"}
                    </div>
                    <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 flex items-center justify-between">
                      <span>{cerere.status || "Nou"}</span>
                      <span>{cerere.price ? `${cerere.price} €` : ""}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Linked Leads */}
          <div className="space-y-2">
            <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wide text-gray-500 inline-flex items-center gap-1.5">
              <Inbox size={12} className="text-brand-gold" />
              Lead-uri ({relatedRecords.matchedLeads.length})
            </span>
            {relatedRecords.matchedLeads.length === 0 ? (
              <p className="text-[14px] sm:text-[12px] text-gray-400">Niciun lead asociat.</p>
            ) : (
              <div className="space-y-1.5">
                {relatedRecords.matchedLeads.slice(0, 5).map((lead) => (
                  <button
                    key={lead.id}
                    type="button"
                    onClick={() => onSelectLead?.(lead)}
                    className="w-full p-2.5 rounded-lg border border-gray-200 bg-white hover:border-brand-navy/30 text-left transition-colors cursor-pointer"
                  >
                    <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                      {lead.title || lead.ownerName || "Lead"}
                    </div>
                    <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 flex items-center justify-between">
                      <span>{lead.status || "Nou"}</span>
                      <span className="inline-flex items-center gap-1">
                        <Phone size={10} />
                        {lead.ownerPhone || ""}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }
);

OrgWhatsAppContextPanel.displayName = "OrgWhatsAppContextPanel";
