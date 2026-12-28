import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import {
  MessageSquare,
  MessageSquarePlus,
  Phone,
  RefreshCw,
  Settings,
  TestTube2,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { MolPageHeaderBar } from "../../molecules/common/mol_page-header-bar";
import { MolPageSubmenuBar } from "../../molecules/common/mol_page-submenu-bar";
import { whatsappService } from "../../../services/whatsappService";
import {
  DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY,
  DEFAULT_WHATSAPP_TEMPLATES,
  type WhatsAppChatLaunchTarget,
  type WhatsAppConfigResponse,
  type WhatsAppConversation,
  type WhatsAppMessage,
} from "../../../core/whatsapp/typ_whatsapp";
import {
  buildConversationDocId,
  formatPhoneForDisplay,
  normalizePhoneToE164,
} from "../../../core/whatsapp/utl_whatsapp-phone";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { canManageAgencyMembersRole } from "../../../core/tenancy/svc_rbac";
import type { Contact } from "../../../services/contactsService";
import type { Lead } from "../../../services/leadsService";
import type { StaffMember } from "../../../services/staffService";
import {
  OrgWhatsAppChatList,
  type WhatsAppListFilter,
} from "./org_whatsapp-chat-list";
import { OrgWhatsAppChatThread } from "./org_whatsapp-chat-thread";
import { OrgWhatsAppTemplateModal } from "./org_whatsapp-template-modal";
import { OrgWhatsAppNewChatModal } from "./org_whatsapp-new-chat-modal";
import { OrgWhatsAppContextPanel } from "./org_whatsapp-context-panel";

export interface OrgWorkspaceWhatsAppChatProps {
  contacts: Contact[];
  leads: Lead[];
  staffMembers: StaffMember[];
  agencyName?: string;
  pendingTarget?: WhatsAppChatLaunchTarget | null;
  onConsumePendingTarget?: () => void;
  onUnreadCountChange?: (totalUnread: number) => void;
  onSelectContact?: (contact: Contact) => void;
  onSelectLead?: (lead: Lead) => void;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Nu s-a putut citi fișierul selectat."));
    reader.readAsDataURL(file);
  });
}

export const OrgWorkspaceWhatsAppChat: React.FC<OrgWorkspaceWhatsAppChatProps> = React.memo(
  ({
    contacts,
    leads,
    staffMembers,
    agencyName = "brokr.",
    pendingTarget,
    onConsumePendingTarget,
    onUnreadCountChange,
    onSelectContact,
    onSelectLead,
  }) => {
    const navigate = useNavigate();
    const { tenantContext } = useTenantContext();
    const isAdmin = canManageAgencyMembersRole(tenantContext?.role);

    const [configData, setConfigData] = useState<WhatsAppConfigResponse | null>(null);
    const [conversations, setConversations] = useState<WhatsAppConversation[]>([]);
    const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
    const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
    const [isLoadingConvs, setIsLoadingConvs] = useState(true);
    const [isLoadingMsgs, setIsLoadingMsgs] = useState(false);
    const [isSending, setIsSending] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [activeFilter, setActiveFilter] = useState<WhatsAppListFilter>("all");
    const [draftText, setDraftText] = useState("");
    const [showContextPanel, setShowContextPanel] = useState(true);
    const [mobileShowThread, setMobileShowThread] = useState(false);

    const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
    const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
    const [isSimulateModalOpen, setIsSimulateModalOpen] = useState(false);
    const [simPhone, setSimPhone] = useState("");
    const [simName, setSimName] = useState("");
    const [simBody, setSimBody] = useState("");

    const selectedConvIdRef = useRef<string | null>(selectedConvId);
    selectedConvIdRef.current = selectedConvId;

    const selectedConversation = useMemo(
      () => conversations.find((c) => c.id === selectedConvId) || null,
      [conversations, selectedConvId]
    );

    const isSandboxMode = configData?.runtime?.mode !== "live_meta";
    const displayBusinessPhone =
      configData?.config?.displayPhone || DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY;
    const templates = configData?.config?.templates?.length
      ? configData.config.templates
      : DEFAULT_WHATSAPP_TEMPLATES;

    const loadConfig = useCallback(async () => {
      try {
        const res = await whatsappService.getConfig();
        setConfigData(res);
      } catch {
        // Non-blocking fallback
      }
    }, []);

    const loadConversations = useCallback(
      async (silent = false) => {
        if (!silent) setIsLoadingConvs(true);
        try {
          const res = await whatsappService.listConversations({ status: "all", limit: 150 });
          setConversations(res.conversations || []);
          onUnreadCountChange?.(res.totalUnread || 0);
        } catch (err: any) {
          if (!silent) {
            toast.error(err?.message || "Nu s-au putut încărca conversațiile WhatsApp.");
          }
        } finally {
          if (!silent) setIsLoadingConvs(false);
        }
      },
      [onUnreadCountChange]
    );

    const loadMessages = useCallback(async (conversationId: string, silent = false) => {
      if (!silent) setIsLoadingMsgs(true);
      try {
        const res = await whatsappService.listMessages(conversationId, { limit: 120 });
        if (selectedConvIdRef.current === conversationId) {
          setMessages(res.messages || []);
        }
      } catch (err: any) {
        if (!silent) {
          toast.error(err?.message || "Nu s-au putut încărca mesajele conversației.");
        }
      } finally {
        if (!silent) setIsLoadingMsgs(false);
      }
    }, []);

    useEffect(() => {
      void loadConfig();
      void loadConversations(false);
    }, [loadConfig, loadConversations]);

    // Lightweight foreground polling (every 8s) for live webhook updates & delivery receipts
    useEffect(() => {
      const interval = window.setInterval(() => {
        if (document.visibilityState !== "visible") return;
        void loadConversations(true);
        if (selectedConvIdRef.current) {
          void loadMessages(selectedConvIdRef.current, true);
        }
      }, 8000);
      return () => window.clearInterval(interval);
    }, [loadConversations, loadMessages]);

    // Load messages & clear unread when conversation selection changes
    useEffect(() => {
      if (!selectedConvId) {
        setMessages([]);
        return;
      }
      void loadMessages(selectedConvId, false);
      const current = conversations.find((c) => c.id === selectedConvId);
      if (current && current.unreadCount > 0) {
        void whatsappService
          .updateConversation(selectedConvId, { markRead: true })
          .then(({ conversation }) => {
            setConversations((prev) =>
              prev.map((c) => (c.id === conversation.id ? conversation : c))
            );
            const unread = conversations.reduce(
              (acc, c) => acc + (c.id === conversation.id ? 0 : c.unreadCount || 0),
              0
            );
            onUnreadCountChange?.(unread);
          })
          .catch(() => {});
      }
    }, [selectedConvId]);

    // Consume deep CRM launch targets (e.g. "Scrie pe WhatsApp" from Contact, Lead, Property)
    useEffect(() => {
      if (!pendingTarget?.phone) return;
      const e164 = normalizePhoneToE164(pendingTarget.phone);
      onConsumePendingTarget?.();
      if (!e164) {
        toast.error("Numărul de telefon nu este valid pentru WhatsApp.");
        return;
      }
      const targetDocId = buildConversationDocId(e164);
      const existing = conversations.find((c) => c.id === targetDocId);
      if (existing) {
        setSelectedConvId(existing.id);
        setMobileShowThread(true);
        if (pendingTarget.prefillText) setDraftText(pendingTarget.prefillText);
        return;
      }
      void whatsappService
        .openOrCreateConversation({
          phone: e164,
          contactName: pendingTarget.contactName || formatPhoneForDisplay(e164),
          contactId: pendingTarget.contactId || null,
          contactCode: pendingTarget.contactCode || null,
          leadId: pendingTarget.leadId || null,
          propertyId: pendingTarget.propertyId || null,
        })
        .then(({ conversation }) => {
          setConversations((prev) => [
            conversation,
            ...prev.filter((c) => c.id !== conversation.id),
          ]);
          setSelectedConvId(conversation.id);
          setMobileShowThread(true);
          if (pendingTarget.prefillText) setDraftText(pendingTarget.prefillText);
        })
        .catch((err: any) => {
          toast.error(err?.message || "Nu s-a putut deschide conversația WhatsApp.");
        });
    }, [pendingTarget, conversations, onConsumePendingTarget]);

    const upsertConversationAndMessage = useCallback(
      (conversation: WhatsAppConversation, message: WhatsAppMessage) => {
        setConversations((prev) => [
          conversation,
          ...prev.filter((c) => c.id !== conversation.id),
        ]);
        if (selectedConvIdRef.current === conversation.id) {
          setMessages((prev) => [...prev.filter((m) => m.id !== message.id), message]);
        }
      },
      []
    );

    const handleSelectConversation = useCallback((conv: WhatsAppConversation) => {
      setSelectedConvId(conv.id);
      setMobileShowThread(true);
    }, []);

    const handleStartNewConversation = useCallback(
      async (payload: {
        phone: string;
        contactName?: string;
        contactId?: string | null;
        contactCode?: string | null;
      }) => {
        setIsSending(true);
        try {
          const { conversation } = await whatsappService.openOrCreateConversation(payload);
          setConversations((prev) => [
            conversation,
            ...prev.filter((c) => c.id !== conversation.id),
          ]);
          setSelectedConvId(conversation.id);
          setMobileShowThread(true);
          setIsNewChatModalOpen(false);
        } catch (err: any) {
          toast.error(err?.message || "Nu s-a putut crea conversația.");
        } finally {
          setIsSending(false);
        }
      },
      []
    );

    const handleSendText = useCallback(
      async (text: string) => {
        if (!selectedConversation) return;
        setIsSending(true);
        try {
          const res = await whatsappService.sendMessage({
            conversationId: selectedConversation.id,
            phone: selectedConversation.phoneE164,
            type: "text",
            body: text,
          });
          upsertConversationAndMessage(res.conversation, res.message);
          if (res.warning) {
            toast(res.warning, { icon: "ℹ️" });
          }
        } catch (err: any) {
          toast.error(err?.message || "Mesajul nu a putut fi trimis.");
          setDraftText(text);
        } finally {
          setIsSending(false);
        }
      },
      [selectedConversation, upsertConversationAndMessage]
    );

    const handleSendAttachment = useCallback(
      async (file: File, caption: string) => {
        if (!selectedConversation) return;
        setIsSending(true);
        try {
          const dataUrl = await fileToDataUrl(file);
          const isImage = file.type.startsWith("image/");
          const res = await whatsappService.sendMessage({
            conversationId: selectedConversation.id,
            phone: selectedConversation.phoneE164,
            type: isImage ? "image" : "document",
            body: caption,
            mediaDataUrl: dataUrl,
            mediaFileName: file.name,
            mediaMimeType: file.type,
          });
          upsertConversationAndMessage(res.conversation, res.message);
        } catch (err: any) {
          toast.error(err?.message || "Atașamentul nu a putut fi trimis.");
        } finally {
          setIsSending(false);
        }
      },
      [selectedConversation, upsertConversationAndMessage]
    );

    const handleSendTemplate = useCallback(
      async (payload: {
        templateName: string;
        templateLanguage: string;
        templateParams: string[];
        renderedBody: string;
      }) => {
        if (!selectedConversation) return;
        setIsSending(true);
        try {
          const res = await whatsappService.sendMessage({
            conversationId: selectedConversation.id,
            phone: selectedConversation.phoneE164,
            type: "template",
            body: payload.renderedBody,
            templateName: payload.templateName,
            templateLanguage: payload.templateLanguage,
            templateParams: payload.templateParams,
          });
          upsertConversationAndMessage(res.conversation, res.message);
          setIsTemplateModalOpen(false);
          toast.success("Șablonul WhatsApp a fost trimis.");
        } catch (err: any) {
          toast.error(err?.message || "Șablonul nu a putut fi trimis.");
        } finally {
          setIsSending(false);
        }
      },
      [selectedConversation, upsertConversationAndMessage]
    );

    const handleShareProperty = useCallback(
      async (property: Lead) => {
        if (!selectedConversation) return;
        setIsSending(true);
        try {
          const origin = typeof window !== "undefined" ? window.location.origin : "";
          const shareCode = property.propertyId || property.id;
          const shareUrl = `${origin}/share/${encodeURIComponent(shareCode)}`;
          const priceStr = property.price
            ? `${property.price} €${property.transactionType?.toLowerCase().includes("inchir") ? " / lună" : ""}`
            : "";
          const body = `Vă transmit prezentarea proprietății: ${property.title || shareCode}${priceStr ? ` — ${priceStr}` : ""}\n${shareUrl}`;
          const res = await whatsappService.sendMessage({
            conversationId: selectedConversation.id,
            phone: selectedConversation.phoneE164,
            propertyId: property.propertyId || property.id,
            type: "property_card",
            body,
            propertyShareId: shareCode,
            propertyShareTitle: property.title || `Proprietate #${shareCode}`,
            propertySharePrice: priceStr,
            propertyShareUrl: shareUrl,
          });
          upsertConversationAndMessage(res.conversation, res.message);
          toast.success("Prezentarea proprietății a fost trimisă în chat.");
        } catch (err: any) {
          toast.error(err?.message || "Nu s-a putut trimite proprietatea.");
        } finally {
          setIsSending(false);
        }
      },
      [selectedConversation, upsertConversationAndMessage]
    );

    const handleAssignAgent = useCallback(
      async (agentUid: string | null, agentName: string | null) => {
        if (!selectedConversation) return;
        try {
          const { conversation } = await whatsappService.updateConversation(
            selectedConversation.id,
            {
              assignedAgentUid: agentUid,
              assignedAgentName: agentName,
            }
          );
          setConversations((prev) =>
            prev.map((c) => (c.id === conversation.id ? conversation : c))
          );
          toast.success(
            agentName ? `Conversația a fost alocată către ${agentName}.` : "Alocarea a fost eliminată."
          );
        } catch (err: any) {
          toast.error(err?.message || "Nu s-a putut actualiza alocarea.");
        }
      },
      [selectedConversation]
    );

    const handleToggleArchive = useCallback(async () => {
      if (!selectedConversation) return;
      const nextStatus = selectedConversation.status === "archived" ? "open" : "archived";
      try {
        const { conversation } = await whatsappService.updateConversation(
          selectedConversation.id,
          { status: nextStatus }
        );
        setConversations((prev) =>
          prev.map((c) => (c.id === conversation.id ? conversation : c))
        );
        toast.success(
          nextStatus === "archived" ? "Conversația a fost arhivată." : "Conversația a fost redeschisă."
        );
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut actualiza statusul conversației.");
      }
    }, [selectedConversation]);

    const handleOpenSimulateModal = useCallback(() => {
      setSimPhone(selectedConversation?.phoneE164 || "");
      setSimName(selectedConversation?.contactName || "");
      setSimBody("Bună ziua! Mă interesează apartamentul din anunț. Putem programa o vizionare?");
      setIsSimulateModalOpen(true);
    }, [selectedConversation]);

    const handleSimulateSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const e164 = normalizePhoneToE164(simPhone);
      if (!e164 || !simBody.trim()) {
        toast.error("Completează un număr de telefon valid și textul mesajului.");
        return;
      }
      setIsSending(true);
      try {
        const res = await whatsappService.simulateInbound({
          phone: e164,
          contactName: simName.trim() || undefined,
          body: simBody.trim(),
        });
        upsertConversationAndMessage(res.conversation, res.message);
        setSelectedConvId(res.conversation.id);
        setMobileShowThread(true);
        setIsSimulateModalOpen(false);
        toast.success("Mesaj primit simulat — fereastra de 24h a fost deschisă.");
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut simula mesajul primit.");
      } finally {
        setIsSending(false);
      }
    };

    const openConversationsCount = useMemo(
      () => conversations.filter((c) => c.status !== "archived").length,
      [conversations]
    );

    return (
      <div className="h-full flex flex-col bg-gray-50 overflow-hidden">
        {/* Standard CRM Page Header */}
        <MolPageHeaderBar
          icon={<MessageSquare size={16} className="text-brand-gold shrink-0" />}
          title="Chat WhatsApp"
          totalCount={openConversationsCount}
          countSuffix={openConversationsCount === 1 ? "conversație" : "conversații"}
          rightSlot={
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsNewChatModalOpen(true)}
                className="h-[40px] sm:h-7 px-3 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquarePlus size={13} className="text-brand-gold" />
                <span>Conversație nouă</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigate("/agency/admin/configurare/whatsapp")}
                  className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white text-gray-700 hover:text-brand-navy hover:bg-gray-50 text-[14px] sm:text-[12px] font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  title="Configurare WhatsApp Business"
                >
                  <Settings size={13} />
                  <span className="hidden sm:inline">Configurare</span>
                </button>
              )}
            </div>
          }
        />

        {/* Standard CRM Submenu Bar */}
        <MolPageSubmenuBar surface="muted">
          <div className="flex items-center gap-3 min-w-0 text-[14px] sm:text-[12px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-brand-navy shrink-0">
              <Phone size={12} className="text-brand-gold" />
              <span className="tabular-nums">{displayBusinessPhone}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[13px] sm:text-[11px] font-medium shrink-0 ${
                isSandboxMode
                  ? "bg-amber-100/80 text-amber-800 border border-amber-200/80"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isSandboxMode ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              {isSandboxMode
                ? "Pregătit pentru conectare Meta (Faza 1)"
                : "Conectat WhatsApp Cloud API"}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSandboxMode && (
              <button
                type="button"
                onClick={handleOpenSimulateModal}
                className="h-[32px] sm:h-7 px-2.5 rounded-md border border-brand-navy/20 bg-white text-brand-navy hover:bg-brand-navy/5 text-[13px] sm:text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Simulează un mesaj primit de la un client pentru testare completă"
              >
                <TestTube2 size={12} className="text-brand-gold" />
                <span className="hidden md:inline">Simulează mesaj primit</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void loadConversations(false);
                if (selectedConvId) void loadMessages(selectedConvId, false);
              }}
              className="h-[32px] sm:h-7 px-2 rounded-md border border-gray-200 bg-white text-gray-600 hover:text-brand-navy hover:bg-gray-50 inline-flex items-center justify-center cursor-pointer transition-colors"
              title="Reîmprospătează conversațiile"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </MolPageSubmenuBar>

        {/* WhatsApp-style Split Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div
            className={`${
              mobileShowThread ? "hidden md:flex" : "flex w-full md:w-auto"
            } h-full min-h-0`}
          >
            <OrgWhatsAppChatList
              conversations={conversations}
              selectedConversationId={selectedConvId}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              currentUserId={tenantContext?.userId}
              isLoading={isLoadingConvs}
              onSelectConversation={handleSelectConversation}
              onOpenNewChat={() => setIsNewChatModalOpen(true)}
            />
          </div>

          <div
            className={`${
              mobileShowThread ? "flex" : "hidden md:flex"
            } flex-1 min-w-0 h-full min-h-0`}
          >
            <OrgWhatsAppChatThread
              conversation={selectedConversation}
              messages={messages}
              isLoadingMessages={isLoadingMsgs}
              isSending={isSending}
              staffMembers={staffMembers}
              properties={leads}
              showContextPanel={showContextPanel}
              onToggleContextPanel={() => setShowContextPanel((prev) => !prev)}
              onBackMobile={() => setMobileShowThread(false)}
              onSendText={handleSendText}
              onSendAttachment={handleSendAttachment}
              onShareProperty={handleShareProperty}
              onOpenTemplateModal={() => setIsTemplateModalOpen(true)}
              onAssignAgent={handleAssignAgent}
              onToggleArchive={handleToggleArchive}
              onSimulateInboundPrompt={handleOpenSimulateModal}
              isSandboxMode={isSandboxMode}
              draftText={draftText}
              onDraftTextChange={setDraftText}
            />

            {selectedConversation && showContextPanel && (
              <div className="hidden lg:flex h-full min-h-0">
                <OrgWhatsAppContextPanel
                  conversation={selectedConversation}
                  contacts={contacts}
                  leads={leads}
                  onClose={() => setShowContextPanel(false)}
                  onSelectContact={onSelectContact}
                  onSelectLead={onSelectLead}
                  onQuickShareProperty={handleShareProperty}
                />
              </div>
            )}
          </div>
        </div>

        {/* Modals */}
        <OrgWhatsAppTemplateModal
          isOpen={isTemplateModalOpen}
          onClose={() => setIsTemplateModalOpen(false)}
          templates={templates}
          defaultContactName={selectedConversation?.contactName || ""}
          defaultAgencyName={agencyName}
          isSending={isSending}
          onSendTemplate={handleSendTemplate}
        />

        <OrgWhatsAppNewChatModal
          isOpen={isNewChatModalOpen}
          onClose={() => setIsNewChatModalOpen(false)}
          contacts={contacts}
          isSubmitting={isSending}
          onStartConversation={handleStartNewConversation}
        />

        {/* Sandbox Inbound Simulation Modal */}
        {isSimulateModalOpen && (
          <div className="fixed inset-0 z-[450] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-4">
            <div className="bg-white rounded-xl border border-gray-200 shadow-xl w-full max-w-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TestTube2 size={16} className="text-brand-gold" />
                  <h3 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy">
                    Simulează mesaj WhatsApp primit
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSimulateModalOpen(false)}
                  className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              <form onSubmit={handleSimulateSubmit} className="p-5 space-y-3.5">
                <p className="text-[14px] sm:text-[12px] text-gray-500">
                  Testează fluxul complet de primire (potrivire contact CRM, deschidere fereastră
                  24h, notificare) înainte de conectarea live din Meta (Faza 1).
                </p>
                <div>
                  <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                    Telefon client
                  </label>
                  <input
                    type="tel"
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    placeholder="07xx xxx xxx"
                    required
                    className="w-full h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                  />
                </div>
                <div>
                  <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                    Nume client (opțional — se potrivește automat cu CRM)
                  </label>
                  <input
                    type="text"
                    value={simName}
                    onChange={(e) => setSimName(e.target.value)}
                    placeholder="Ex: Andrei Popescu"
                    className="w-full h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                  />
                </div>
                <div>
                  <label className="block text-[13px] sm:text-[11px] font-medium text-gray-600 mb-1">
                    Mesaj primit
                  </label>
                  <textarea
                    rows={3}
                    value={simBody}
                    onChange={(e) => setSimBody(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-[15px] sm:text-[13px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50 resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsSimulateModalOpen(false)}
                    className="px-3.5 py-2 rounded-lg text-[14px] sm:text-[12px] font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
                  >
                    Anulează
                  </button>
                  <button
                    type="submit"
                    disabled={isSending}
                    className="px-4 py-2 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 disabled:opacity-50 cursor-pointer"
                  >
                    Simulează primirea
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }
);

OrgWorkspaceWhatsAppChat.displayName = "OrgWorkspaceWhatsAppChat";
