import React, { useMemo, useState } from "react";
import { Loader2, MessageSquarePlus, Phone, Search, User, X } from "lucide-react";
import type { Contact } from "../../../services/contactsService";
import {
  formatPhoneForDisplay,
  getInitials,
  normalizePhoneToE164,
} from "../../../core/whatsapp/utl_whatsapp-phone";

export interface OrgWhatsAppNewChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  contacts: Contact[];
  isSubmitting: boolean;
  onStartConversation: (payload: {
    phone: string;
    contactName?: string;
    contactId?: string | null;
    contactCode?: string | null;
  }) => Promise<void> | void;
}

export const OrgWhatsAppNewChatModal: React.FC<OrgWhatsAppNewChatModalProps> = React.memo(
  ({ isOpen, onClose, contacts, isSubmitting, onStartConversation }) => {
    const [search, setSearch] = useState("");
    const [manualPhone, setManualPhone] = useState("");
    const [manualName, setManualName] = useState("");
    const [error, setError] = useState<string | null>(null);

    const resolveContactName = (c: Contact): string =>
      `${c.firstName || ""} ${c.lastName || ""}`.trim() ||
      c.company ||
      c.companyDetails?.denumireSocietate ||
      "";

    const contactsWithPhone = useMemo(() => {
      const q = search.trim().toLowerCase();
      return contacts
        .filter((c) => Boolean(normalizePhoneToE164(c.phone)))
        .filter((c) => {
          if (!q) return true;
          const fullName = resolveContactName(c);
          const hay = `${fullName} ${c.phone || ""} ${c.email || ""} ${c.contactId || ""}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 30);
    }, [contacts, search]);

    if (!isOpen) return null;

    const handleManualSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const e164 = normalizePhoneToE164(manualPhone);
      if (!e164) {
        setError("Introdu un număr de telefon valid (ex: 0723 911 931 sau +40723911931).");
        return;
      }
      setError(null);
      await onStartConversation({
        phone: e164,
        contactName: manualName.trim() || formatPhoneForDisplay(e164),
      });
    };

    return (
      <div className="fixed inset-0 z-[450] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
          <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center">
                <MessageSquarePlus size={16} className="text-brand-gold" />
              </div>
              <div>
                <h3 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy">
                  Conversație WhatsApp nouă
                </h3>
                <p className="text-[13px] sm:text-[11px] text-gray-500">
                  Alege un contact din CRM sau introdu direct un număr de telefon.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {/* Manual phone form */}
            <form onSubmit={handleManualSubmit} className="bg-gray-50 border border-gray-200 rounded-lg p-3.5 space-y-2.5">
              <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-1.5">
                <Phone size={13} className="text-brand-gold" />
                <span>Scrie către un număr de telefon</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="tel"
                  value={manualPhone}
                  onChange={(e) => {
                    setManualPhone(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="07xx xxx xxx sau +40..."
                  className="h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                />
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nume (opțional)"
                  className="h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                />
              </div>
              {error && <p className="text-[13px] sm:text-[11px] text-red-600">{error}</p>}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting || !manualPhone.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmitting && <Loader2 size={13} className="animate-spin" />}
                  <span>Deschide chat</span>
                </button>
              </div>
            </form>

            {/* CRM Contacts picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-1.5">
                  <User size={13} className="text-brand-gold" />
                  <span>Contacte din CRM</span>
                </span>
                <span className="text-[13px] sm:text-[11px] text-gray-400">
                  {contactsWithPhone.length} afișate
                </span>
              </div>
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrează după nume, telefon sau cod contact..."
                  className="w-full h-[48px] sm:h-9 pl-9 pr-3 text-[15px] sm:text-[13px] bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                />
              </div>
              <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-[250px] overflow-y-auto">
                {contactsWithPhone.length === 0 ? (
                  <div className="p-5 text-center text-[14px] sm:text-[12px] text-gray-400">
                    Niciun contact cu număr de telefon găsit.
                  </div>
                ) : (
                  contactsWithPhone.map((c) => {
                    const fullName = resolveContactName(c);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          onStartConversation({
                            phone: c.phone,
                            contactName: fullName || formatPhoneForDisplay(c.phone),
                            contactId: c.id || null,
                            contactCode: c.contactId || null,
                          })
                        }
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-gray-50 text-left transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-full bg-brand-navy text-white text-[13px] sm:text-[11px] font-bold flex items-center justify-center shrink-0">
                            {getInitials(fullName || c.phone)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[15px] sm:text-[13px] font-medium text-brand-navy truncate">
                              {fullName || "Contact fără nume"}
                            </div>
                            <div className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                              {formatPhoneForDisplay(c.phone)}
                            </div>
                          </div>
                        </div>
                        {c.contactId && (
                          <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 shrink-0">
                            {c.contactId}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

OrgWhatsAppNewChatModal.displayName = "OrgWhatsAppNewChatModal";
