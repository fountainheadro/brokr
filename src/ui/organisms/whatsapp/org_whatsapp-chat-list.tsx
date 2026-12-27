import React, { useMemo } from "react";
import {
  Archive,
  Check,
  CheckCheck,
  Clock,
  MessageSquarePlus,
  Search,
  UserCheck,
  AlertCircle,
} from "lucide-react";
import type { WhatsAppConversation } from "../../../core/whatsapp/typ_whatsapp";
import {
  formatChatTimestamp,
  formatPhoneForDisplay,
  getInitials,
  isCustomerServiceWindowOpen,
} from "../../../core/whatsapp/utl_whatsapp-phone";

export type WhatsAppListFilter = "all" | "unread" | "mine" | "archived";

export interface OrgWhatsAppChatListProps {
  conversations: WhatsAppConversation[];
  selectedConversationId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeFilter: WhatsAppListFilter;
  onFilterChange: (filter: WhatsAppListFilter) => void;
  currentUserId?: string | null;
  isLoading: boolean;
  onSelectConversation: (conversation: WhatsAppConversation) => void;
  onOpenNewChat: () => void;
}

export const OrgWhatsAppChatList: React.FC<OrgWhatsAppChatListProps> = React.memo(
  ({
    conversations,
    selectedConversationId,
    searchQuery,
    onSearchChange,
    activeFilter,
    onFilterChange,
    currentUserId,
    isLoading,
    onSelectConversation,
    onOpenNewChat,
  }) => {
    const counts = useMemo(() => {
      let openCount = 0;
      let unreadCount = 0;
      let mineCount = 0;
      let archivedCount = 0;
      for (const conv of conversations) {
        if (conv.status === "archived") {
          archivedCount++;
        } else {
          openCount++;
          if (conv.unreadCount > 0) unreadCount++;
          if (currentUserId && conv.assignedAgentUid === currentUserId) mineCount++;
        }
      }
      return { openCount, unreadCount, mineCount, archivedCount };
    }, [conversations, currentUserId]);

    const filteredConversations = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return conversations.filter((conv) => {
        if (activeFilter === "archived") {
          if (conv.status !== "archived") return false;
        } else {
          if (conv.status === "archived") return false;
          if (activeFilter === "unread" && conv.unreadCount <= 0) return false;
          if (activeFilter === "mine" && (!currentUserId || conv.assignedAgentUid !== currentUserId)) {
            return false;
          }
        }
        if (!q) return true;
        const haystack = [
          conv.contactName,
          conv.displayPhone,
          conv.phoneE164,
          conv.contactCode || "",
          conv.lastMessageText,
          conv.assignedAgentName || "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }, [conversations, searchQuery, activeFilter, currentUserId]);

    const filters: Array<{ id: WhatsAppListFilter; label: string; count: number }> = [
      { id: "all", label: "Toate", count: counts.openCount },
      { id: "unread", label: "Necitite", count: counts.unreadCount },
      { id: "mine", label: "Ale mele", count: counts.mineCount },
      { id: "archived", label: "Arhivate", count: counts.archivedCount },
    ];

    return (
      <div className="w-full md:w-[340px] lg:w-[360px] shrink-0 h-full bg-white border-r border-gray-200 flex flex-col min-h-0">
        {/* Search & Filter Header */}
        <div className="p-3 border-b border-gray-100 space-y-2.5 shrink-0">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Caută contact, telefon sau mesaj..."
              className="w-full h-[48px] sm:h-9 pl-9 pr-3 text-[15px] sm:text-[13px] bg-gray-50 border border-gray-200 rounded-lg text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy/40 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {filters.map((f) => {
              const isActive = activeFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onFilterChange(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-medium transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                    isActive
                      ? "bg-brand-navy text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200/70 hover:text-gray-900"
                  }`}
                >
                  <span>{f.label}</span>
                  {f.count > 0 && (
                    <span
                      className={`text-[12px] sm:text-[10px] tabular-nums px-1 rounded ${
                        isActive
                          ? "bg-white/20 text-white"
                          : f.id === "unread"
                            ? "bg-brand-gold text-brand-navy font-semibold"
                            : "text-gray-500"
                      }`}
                    >
                      {f.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100 min-h-0">
          {isLoading && conversations.length === 0 ? (
            <div className="p-6 text-center text-[15px] sm:text-[13px] text-gray-400">
              Se încarcă conversațiile...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center flex flex-col items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-gray-100 text-gray-400 flex items-center justify-center">
                {activeFilter === "archived" ? (
                  <Archive size={20} />
                ) : (
                  <MessageSquarePlus size={20} />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                  {searchQuery.trim()
                    ? "Nicio conversație găsită"
                    : activeFilter === "archived"
                      ? "Nu ai conversații arhivate"
                      : "Începe prima conversație WhatsApp"}
                </p>
                <p className="text-[14px] sm:text-[12px] text-gray-500 max-w-[230px] leading-relaxed">
                  {searchQuery.trim()
                    ? "Încearcă un alt nume sau număr de telefon."
                    : "Alege un contact din CRM sau introdu un număr de telefon pentru a iniția un chat."}
                </p>
              </div>
              {!searchQuery.trim() && activeFilter !== "archived" && (
                <button
                  type="button"
                  onClick={onOpenNewChat}
                  className="px-3.5 py-1.5 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 transition-colors cursor-pointer"
                >
                  Conversație nouă
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === selectedConversationId;
              const windowOpen = isCustomerServiceWindowOpen(conv.windowExpiresAt);
              const displayName = conv.contactName || formatPhoneForDisplay(conv.phoneE164);

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectConversation(conv)}
                  className={`w-full px-3.5 py-3 flex items-start gap-3 text-left transition-colors cursor-pointer focus:outline-none ${
                    isSelected
                      ? "bg-brand-navy/[0.06] border-l-[3px] border-l-brand-gold"
                      : "hover:bg-gray-50 border-l-[3px] border-l-transparent"
                  }`}
                >
                  {/* Avatar */}
                  <div className="relative shrink-0 mt-0.5">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-[14px] sm:text-[12px] font-bold tracking-tight ${
                        conv.contactId
                          ? "bg-brand-navy text-white"
                          : "bg-gray-200 text-gray-700"
                      }`}
                    >
                      {getInitials(displayName)}
                    </div>
                    <span
                      title={
                        windowOpen
                          ? "Fereastră 24h activă (mesaje libere)"
                          : "Fereastră 24h expirată (necesită șablon aprobat)"
                      }
                      className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                        windowOpen ? "bg-emerald-500" : "bg-gray-300"
                      }`}
                    />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                        {displayName}
                      </span>
                      <span
                        className={`text-[13px] sm:text-[11px] tabular-nums shrink-0 ${
                          conv.unreadCount > 0 ? "text-brand-navy font-semibold" : "text-gray-400"
                        }`}
                      >
                        {formatChatTimestamp(conv.lastMessageAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        {conv.lastMessageDirection === "outbound" && (
                          <span className="shrink-0">
                            {conv.lastMessageStatus === "read" ? (
                              <CheckCheck size={13} className="text-sky-500" />
                            ) : conv.lastMessageStatus === "delivered" ? (
                              <CheckCheck size={13} className="text-gray-400" />
                            ) : conv.lastMessageStatus === "sent" ? (
                              <Check size={13} className="text-gray-400" />
                            ) : conv.lastMessageStatus === "failed" ? (
                              <AlertCircle size={13} className="text-red-500" />
                            ) : (
                              <Clock size={12} className="text-gray-400" />
                            )}
                          </span>
                        )}
                        <p
                          className={`text-[14px] sm:text-[12px] truncate ${
                            conv.unreadCount > 0 ? "text-gray-900 font-medium" : "text-gray-500"
                          }`}
                        >
                          {conv.lastMessageText || "Conversație inițiată"}
                        </p>
                      </div>

                      {conv.unreadCount > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-brand-gold text-brand-navy text-[12px] sm:text-[10px] font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                          {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums">
                        {formatPhoneForDisplay(conv.phoneE164)}
                      </span>
                      {conv.contactCode && (
                        <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.2 rounded bg-brand-navy/5 text-brand-navy">
                          {conv.contactCode}
                        </span>
                      )}
                      {conv.assignedAgentName && (
                        <span className="inline-flex items-center gap-0.5 text-[12px] sm:text-[10px] text-gray-500 truncate max-w-[115px]">
                          <UserCheck size={10} className="text-brand-gold shrink-0" />
                          <span className="truncate">{conv.assignedAgentName}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }
);

OrgWhatsAppChatList.displayName = "OrgWhatsAppChatList";
