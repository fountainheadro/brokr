import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Building2,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  PanelRight,
  Paperclip,
  Send,
  UserCheck,
  X,
} from "lucide-react";
import type {
  WhatsAppConversation,
  WhatsAppMessage,
} from "../../../core/whatsapp/typ_whatsapp";
import { getApiAuthHeaders } from "../../../lib/apiAuth";
import type { StaffMember } from "../../../services/staffService";
import { type Lead, isPropertyRecord } from "../../../services/leadsService";
import {
  formatChatDayDivider,
  formatPhoneForDisplay,
  formatWindowRemainingLabel,
  getInitials,
  isCustomerServiceWindowOpen,
} from "../../../core/whatsapp/utl_whatsapp-phone";

export interface OrgWhatsAppChatThreadProps {
  conversation: WhatsAppConversation | null;
  messages: WhatsAppMessage[];
  isLoadingMessages: boolean;
  isSending: boolean;
  staffMembers: StaffMember[];
  properties: Lead[];
  showContextPanel: boolean;
  onToggleContextPanel: () => void;
  onBackMobile?: () => void;
  onSendText: (text: string) => Promise<void>;
  onSendAttachment: (file: File, caption: string) => Promise<void>;
  onShareProperty: (property: Lead) => Promise<void>;
  onOpenTemplateModal: () => void;
  onAssignAgent: (agentUid: string | null, agentName: string | null) => Promise<void>;
  onToggleArchive: () => Promise<void>;
  onSimulateInboundPrompt?: () => void;
  isSandboxMode: boolean;
  draftText: string;
  onDraftTextChange: (value: string) => void;
}

const WhatsAppAuthMedia: React.FC<{
  mediaUrl: string;
  kind: "image" | "document";
  fileName?: string | null;
}> = React.memo(({ mediaUrl, kind, fileName }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (kind !== "image" || !mediaUrl.startsWith("/api/whatsapp/media/")) return;
    let active = true;
    let createdUrl: string | null = null;
    setIsLoading(true);
    void (async () => {
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch(mediaUrl, { headers });
        if (!res.ok) return;
        const blob = await res.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(createdUrl);
      } catch {
        // Ignore transient preview error
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [mediaUrl, kind]);

  const handleDownload = async () => {
    try {
      let targetUrl = blobUrl;
      let shouldRevoke = false;
      if (!targetUrl) {
        const headers = await getApiAuthHeaders();
        const res = await fetch(mediaUrl, { headers });
        if (!res.ok) return;
        const blob = await res.blob();
        targetUrl = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
      const a = document.createElement("a");
      a.href = targetUrl;
      a.download = fileName || (kind === "image" ? "imagine-whatsapp.jpg" : "document-whatsapp.pdf");
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (shouldRevoke && targetUrl) {
        window.setTimeout(() => URL.revokeObjectURL(targetUrl!), 5000);
      }
    } catch {
      // non-blocking
    }
  };

  if (kind === "image") {
    return (
      <div className="mb-2 rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
        {blobUrl ? (
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="block w-full cursor-pointer"
            title="Descarcă imaginea"
          >
            <img
              src={blobUrl}
              alt={fileName || "Imagine atașată"}
              className="max-h-[260px] w-full object-cover"
            />
          </button>
        ) : (
          <div className="h-[140px] flex items-center justify-center text-[13px] sm:text-[11px] text-gray-400 gap-1.5">
            {isLoading ? <Loader2 size={14} className="animate-spin text-brand-gold" /> : <ImageIcon size={14} />}
            <span>{isLoading ? "Se încarcă imaginea..." : fileName || "Imagine atașată"}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleDownload()}
      className="w-full mb-2 flex items-center gap-2.5 p-2.5 rounded-lg bg-gray-50 border border-gray-200 hover:border-brand-navy/30 transition-colors text-left cursor-pointer"
    >
      <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0">
        <FileText size={15} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] sm:text-[12px] font-medium text-brand-navy truncate">
          {fileName || "Document atașat"}
        </div>
        <div className="text-[12px] sm:text-[10px] text-gray-400">Descarcă documentul</div>
      </div>
      <ExternalLink size={13} className="text-gray-400 shrink-0" />
    </button>
  );
});
WhatsAppAuthMedia.displayName = "WhatsAppAuthMedia";

export const OrgWhatsAppChatThread: React.FC<OrgWhatsAppChatThreadProps> = React.memo(
  ({
    conversation,
    messages,
    isLoadingMessages,
    isSending,
    staffMembers,
    properties,
    showContextPanel,
    onToggleContextPanel,
    onBackMobile,
    onSendText,
    onSendAttachment,
    onShareProperty,
    onOpenTemplateModal,
    onAssignAgent,
    onToggleArchive,
    onSimulateInboundPrompt,
    isSandboxMode,
    draftText,
    onDraftTextChange,
  }) => {
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const [pendingFilePreview, setPendingFilePreview] = useState<string | null>(null);
    const [isPropertyPickerOpen, setIsPropertyPickerOpen] = useState(false);
    const [propertySearch, setPropertySearch] = useState("");

    const windowOpen = isCustomerServiceWindowOpen(conversation?.windowExpiresAt);
    const windowLabel = formatWindowRemainingLabel(conversation?.windowExpiresAt);

    useEffect(() => {
      if (!scrollContainerRef.current) return;
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }, [messages.length, conversation?.id]);

    useEffect(() => {
      if (!pendingFile) {
        setPendingFilePreview(null);
        return;
      }
      if (pendingFile.type.startsWith("image/")) {
        const url = URL.createObjectURL(pendingFile);
        setPendingFilePreview(url);
        return () => URL.revokeObjectURL(url);
      }
      setPendingFilePreview(null);
    }, [pendingFile]);

    const filteredProperties = useMemo(() => {
      const q = propertySearch.trim().toLowerCase();
      return properties
        .filter((p) => isPropertyRecord(p))
        .filter((p) => {
          if (!q) return true;
          const hay = `${p.title || ""} ${p.propertyId || ""} ${p.zone || ""} ${p.price || ""}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 12);
    }, [properties, propertySearch]);

    const groupedMessages = useMemo(() => {
      const items: Array<
        | { kind: "divider"; key: string; label: string }
        | { kind: "message"; key: string; message: WhatsAppMessage }
      > = [];
      let lastDayKey = "";
      for (const msg of messages) {
        const dateObj = new Date(msg.timestamp || msg.createdAt);
        const dayKey = Number.isNaN(dateObj.getTime())
          ? ""
          : `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`;
        if (dayKey && dayKey !== lastDayKey) {
          lastDayKey = dayKey;
          items.push({
            kind: "divider",
            key: `div_${dayKey}`,
            label: formatChatDayDivider(msg.timestamp || msg.createdAt),
          });
        }
        items.push({ kind: "message", key: msg.id, message: msg });
      }
      return items;
    }, [messages]);

    if (!conversation) {
      return (
        <div className="flex-1 h-full bg-gray-50 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white border border-gray-200 shadow-xs flex items-center justify-center mb-4">
            <MessageSquare size={26} className="text-brand-gold" />
          </div>
          <h3 className="font-title text-[18px] sm:text-[16px] font-semibold text-brand-navy">
            WhatsApp Business CRM
          </h3>
          <p className="text-[15px] sm:text-[13px] text-gray-500 max-w-sm mt-1.5 leading-relaxed">
            Selectează o conversație din lista din stânga sau inițiază un chat nou pentru a
            comunica direct cu clienții din CRM.
          </p>
        </div>
      );
    }

    const displayName =
      conversation.contactName || formatPhoneForDisplay(conversation.phoneE164);

    const handleSend = async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (isSending) return;
      if (pendingFile) {
        const fileToSend = pendingFile;
        const caption = draftText.trim();
        setPendingFile(null);
        onDraftTextChange("");
        await onSendAttachment(fileToSend, caption);
        return;
      }
      const clean = draftText.trim();
      if (!clean) return;
      onDraftTextChange("");
      await onSendText(clean);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (windowOpen || isSandboxMode) {
          void handleSend();
        }
      }
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) {
        return;
      }
      setPendingFile(file);
      e.target.value = "";
    };

    return (
      <div className="flex-1 h-full flex flex-col min-w-0 min-h-0 bg-[#f6f7f9]">
        {/* Active Thread Header */}
        <div className="h-[58px] pl-0 pr-4 md:px-4 bg-white border-b border-gray-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 h-full min-w-0">
            {onBackMobile && (
              <button
                type="button"
                onClick={onBackMobile}
                className="md:hidden h-full w-[63px] sm:w-[55px] border-r border-gray-200 bg-white hover:bg-gray-50 text-gray-500 hover:text-brand-navy flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                aria-label="Înapoi la listă"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-full bg-brand-navy text-white text-[14px] sm:text-[12px] font-bold flex items-center justify-center shrink-0">
              {getInitials(displayName)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  {displayName}
                </h3>
                {conversation.contactCode && (
                  <span className="text-[12px] sm:text-[10px] font-medium px-1.5 py-0.5 rounded bg-brand-navy/5 text-brand-navy shrink-0">
                    {conversation.contactCode}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[13px] sm:text-[11px] text-gray-500">
                <span className="tabular-nums">{formatPhoneForDisplay(conversation.phoneE164)}</span>
                <span>•</span>
                {windowOpen ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Fereastră 24h activă{windowLabel ? ` (${windowLabel})` : ""}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    Fereastră 24h închisă (șablon necesar)
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Agent Assignment */}
            <div className="hidden sm:flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2 h-[44px] sm:h-8">
              <UserCheck size={13} className="text-brand-gold shrink-0" />
              <select
                value={conversation.assignedAgentUid || ""}
                onChange={(e) => {
                  const uid = e.target.value || null;
                  const found = staffMembers.find((m) => m.id === uid);
                  void onAssignAgent(uid, found?.name || null);
                }}
                className="bg-transparent text-[14px] sm:text-[12px] text-gray-700 focus:outline-none max-w-[130px] cursor-pointer"
                title="Alocare agent responsabil"
              >
                <option value="">Nealocat</option>
                {staffMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void onToggleArchive()}
              className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg border border-gray-200 bg-white text-gray-500 hover:text-brand-navy hover:bg-gray-50 flex items-center justify-center transition-colors cursor-pointer"
              title={
                conversation.status === "archived"
                  ? "Dezarhivează conversația"
                  : "Arhivează conversația"
              }
            >
              {conversation.status === "archived" ? (
                <ArchiveRestore size={15} />
              ) : (
                <Archive size={15} />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleContextPanel}
              className={`w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                showContextPanel
                  ? "border-brand-gold bg-brand-gold/10 text-brand-navy"
                  : "border-gray-200 bg-white text-gray-500 hover:text-brand-navy hover:bg-gray-50"
              }`}
              title="Panou Context CRM"
            >
              <PanelRight size={15} />
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-2.5 min-h-0"
        >
          {isLoadingMessages && messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[15px] sm:text-[13px] text-gray-400 gap-2">
              <Loader2 size={16} className="animate-spin text-brand-gold" />
              <span>Se încarcă istoricul mesajelor...</span>
            </div>
          ) : groupedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10">
              <div className="bg-white border border-gray-200 rounded-xl px-5 py-4 max-w-md shadow-2xs space-y-2">
                <p className="text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                  Niciun mesaj în această conversație
                </p>
                <p className="text-[14px] sm:text-[12px] text-gray-500 leading-relaxed">
                  Pentru a iniția o conversație WhatsApp Business, trimite un șablon aprobat
                  {isSandboxMode
                    ? " sau simulează un mesaj primit de la client pentru a deschide fereastra de 24h."
                    : "."}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={onOpenTemplateModal}
                    className="px-3 py-1.5 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <FileText size={13} className="text-brand-gold" />
                    <span>Trimite șablon</span>
                  </button>
                  {isSandboxMode && onSimulateInboundPrompt && (
                    <button
                      type="button"
                      onClick={onSimulateInboundPrompt}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-brand-navy text-[14px] sm:text-[12px] font-medium hover:bg-gray-50 cursor-pointer"
                    >
                      Simulează răspuns client
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            groupedMessages.map((entry) => {
              if (entry.kind === "divider") {
                return (
                  <div key={entry.key} className="flex items-center justify-center my-3">
                    <span className="px-3 py-1 rounded-full bg-white border border-gray-200 text-[13px] sm:text-[11px] font-medium text-gray-500 shadow-2xs">
                      {entry.label}
                    </span>
                  </div>
                );
              }
              const msg = entry.message;
              const isOutbound = msg.direction === "outbound";
              const timeStr = new Date(msg.timestamp || msg.createdAt).toLocaleTimeString(
                "ro-RO",
                { hour: "2-digit", minute: "2-digit" }
              );

              return (
                <div
                  key={entry.key}
                  className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[78%] sm:max-w-[68%] rounded-xl px-3.5 py-2.5 shadow-2xs border ${
                      isOutbound
                        ? "bg-[#fffaf0] border-brand-gold/30 text-gray-900 rounded-br-xs"
                        : "bg-white border-gray-200 text-gray-900 rounded-bl-xs"
                    }`}
                  >
                    {msg.type === "template" && msg.templateName && (
                      <div className="mb-1.5 inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-brand-navy/5 text-brand-navy">
                        <FileText size={10} className="text-brand-gold" />
                        <span>Șablon: {msg.templateName}</span>
                      </div>
                    )}

                    {/* Image Attachment */}
                    {msg.type === "image" && msg.mediaUrl && (
                      <WhatsAppAuthMedia
                        mediaUrl={msg.mediaUrl}
                        kind="image"
                        fileName={msg.mediaFileName}
                      />
                    )}

                    {/* Document Attachment */}
                    {msg.type === "document" && msg.mediaUrl && (
                      <WhatsAppAuthMedia
                        mediaUrl={msg.mediaUrl}
                        kind="document"
                        fileName={msg.mediaFileName}
                      />
                    )}

                    {/* Property Share Card */}
                    {msg.type === "property_card" && msg.propertyShareTitle && (
                      <div className="mb-2 p-2.5 rounded-lg bg-white border border-brand-navy/15 space-y-1">
                        <div className="flex items-center gap-1.5 text-[12px] sm:text-[10px] font-semibold uppercase tracking-wide text-brand-gold">
                          <Building2 size={11} />
                          <span>Prezentare Proprietate</span>
                        </div>
                        <div className="text-[14px] sm:text-[12px] font-semibold text-brand-navy">
                          {msg.propertyShareTitle}
                        </div>
                        {msg.propertySharePrice && (
                          <div className="text-[14px] sm:text-[12px] font-bold text-gray-800">
                            {msg.propertySharePrice}
                          </div>
                        )}
                        {msg.propertyShareUrl && (
                          <a
                            href={msg.propertyShareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-brand-navy underline pt-0.5"
                          >
                            <span>Deschide prezentarea publică</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    )}

                    {/* Body text */}
                    {msg.body && (
                      <p className="text-[15px] sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.body}
                      </p>
                    )}

                    {msg.status === "failed" && msg.errorMessage && (
                      <div className="mt-1.5 text-[13px] sm:text-[11px] text-red-600 flex items-center gap-1">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>{msg.errorMessage}</span>
                      </div>
                    )}

                    {/* Meta footer */}
                    <div className="mt-1 flex items-center justify-end gap-1.5 text-[12px] sm:text-[10px] text-gray-400">
                      {isOutbound && msg.sentByName && (
                        <span className="truncate max-w-[120px]">{msg.sentByName} •</span>
                      )}
                      <span className="tabular-nums">{timeStr}</span>
                      {isOutbound && (
                        <span className="inline-flex items-center">
                          {msg.status === "read" ? (
                            <CheckCheck size={13} className="text-sky-500" />
                          ) : msg.status === "delivered" ? (
                            <CheckCheck size={13} className="text-gray-400" />
                          ) : msg.status === "sent" ? (
                            <Check size={13} className="text-gray-400" />
                          ) : msg.status === "failed" ? (
                            <AlertCircle size={12} className="text-red-500" />
                          ) : (
                            <Clock size={11} className="text-gray-400" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pending Attachment Preview */}
        {pendingFile && (
          <div className="px-4 py-2 bg-white border-t border-gray-200 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {pendingFilePreview ? (
                <img
                  src={pendingFilePreview}
                  alt={pendingFile.name}
                  className="w-10 h-10 rounded-md object-cover border border-gray-200 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-md bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
                  <FileText size={16} />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[14px] sm:text-[12px] font-medium text-brand-navy truncate">
                  {pendingFile.name}
                </div>
                <div className="text-[13px] sm:text-[11px] text-gray-400">
                  {(pendingFile.size / 1024).toFixed(0)} KB
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingFile(null)}
              className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Closed 24h Window Banner (in live Meta mode) */}
        {!windowOpen && !isSandboxMode && (
          <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-200 flex items-center justify-between gap-3 shrink-0">
            <p className="text-[14px] sm:text-[12px] text-amber-900">
              Fereastra de 24 ore a expirat. Pentru a redeschide conversația pe WhatsApp, trimite un
              șablon aprobat.
            </p>
            <button
              type="button"
              onClick={onOpenTemplateModal}
              className="px-3 py-1.5 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 shrink-0 cursor-pointer"
            >
              Alege șablon
            </button>
          </div>
        )}

        {/* Composer */}
        <div className="px-4 py-3 bg-white border-t border-gray-200 shrink-0 relative">
          {/* Quick Share Property Popover */}
          {isPropertyPickerOpen && (
            <div className="absolute bottom-[68px] left-4 z-30 w-[320px] sm:w-[360px] bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-gray-100 flex items-center justify-between">
                <span className="text-[14px] sm:text-[12px] font-semibold text-brand-navy inline-flex items-center gap-1.5">
                  <Building2 size={13} className="text-brand-gold" />
                  <span>Trimite o proprietate din portofoliu</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsPropertyPickerOpen(false)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="p-2.5 border-b border-gray-100">
                <input
                  type="text"
                  value={propertySearch}
                  onChange={(e) => setPropertySearch(e.target.value)}
                  placeholder="Caută după ID, titlu sau zonă..."
                  className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/40"
                />
              </div>
              <div className="max-h-[220px] overflow-y-auto divide-y divide-gray-100">
                {filteredProperties.length === 0 ? (
                  <div className="p-4 text-center text-[14px] sm:text-[12px] text-gray-400">
                    Nicio proprietate disponibilă.
                  </div>
                ) : (
                  filteredProperties.map((prop) => (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => {
                        setIsPropertyPickerOpen(false);
                        void onShareProperty(prop);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <div className="text-[14px] sm:text-[12px] font-medium text-brand-navy truncate">
                        {prop.propertyId ? `#${prop.propertyId} — ` : ""}
                        {prop.title || "Proprietate"}
                      </div>
                      <div className="text-[13px] sm:text-[11px] text-gray-500 flex items-center justify-between mt-0.5">
                        <span className="truncate">{prop.zone || "Zonă nespecificată"}</span>
                        <span className="font-semibold text-brand-navy shrink-0">
                          {prop.price ? `${prop.price} €` : ""}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSend} className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileSelect}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSending || (!windowOpen && !isSandboxMode)}
              className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg border border-gray-200 bg-gray-50 text-gray-600 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              title="Atașează imagine sau PDF (max 10 MB)"
            >
              <Paperclip size={16} />
            </button>

            <button
              type="button"
              onClick={() => setIsPropertyPickerOpen((prev) => !prev)}
              disabled={isSending || (!windowOpen && !isSandboxMode)}
              className={`w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-40 ${
                isPropertyPickerOpen
                  ? "border-brand-gold bg-brand-gold/10 text-brand-navy"
                  : "border-gray-200 bg-gray-50 text-gray-600 hover:text-brand-navy hover:bg-gray-100"
              }`}
              title="Trimite o proprietate din portofoliu"
            >
              <Building2 size={16} />
            </button>

            <button
              type="button"
              onClick={onOpenTemplateModal}
              disabled={isSending}
              className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg border border-gray-200 bg-gray-50 text-gray-600 hover:text-brand-navy hover:bg-gray-100 disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              title="Trimite șablon aprobat WhatsApp"
            >
              <FileText size={16} />
            </button>

            <div className="flex-1 min-w-0">
              <textarea
                rows={1}
                value={draftText}
                onChange={(e) => onDraftTextChange(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending || (!windowOpen && !isSandboxMode)}
                placeholder={
                  !windowOpen && !isSandboxMode
                    ? "Folosește un șablon aprobat pentru a redeschide fereastra de 24h..."
                    : pendingFile
                      ? "Adaugă o descriere opțională pentru fișier..."
                      : "Scrie un mesaj WhatsApp... (Enter pentru trimitere)"
                }
                className="w-full min-h-[38px] max-h-[120px] px-3.5 py-2 text-[15px] sm:text-[13px] bg-gray-50 border border-gray-200 rounded-lg text-gray-900 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-brand-navy/40 resize-none leading-snug"
              />
            </div>

            <button
              type="submit"
              disabled={
                isSending ||
                (!windowOpen && !isSandboxMode) ||
                (!draftText.trim() && !pendingFile)
              }
              className="h-[48px] sm:h-9 px-3.5 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              {isSending ? (
                <Loader2 size={15} className="animate-spin" />
              ) : pendingFile ? (
                <ImageIcon size={15} className="text-brand-gold" />
              ) : (
                <Send size={15} className="text-brand-gold" />
              )}
              <span className="hidden sm:inline">Trimite</span>
            </button>
          </form>
        </div>
      </div>
    );
  }
);

OrgWhatsAppChatThread.displayName = "OrgWhatsAppChatThread";
