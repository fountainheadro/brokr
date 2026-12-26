import { apiFetchJson } from "../lib/apiAuth";
import type {
  WhatsAppAgencyConfig,
  WhatsAppConfigResponse,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppTemplate,
} from "../core/whatsapp/typ_whatsapp";

export interface SendWhatsAppMessageInput {
  conversationId?: string;
  phone?: string;
  contactName?: string;
  contactId?: string | null;
  contactCode?: string | null;
  leadId?: string | null;
  propertyId?: string | null;
  type: "text" | "template" | "image" | "document" | "property_card";
  body?: string;
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  mediaDataUrl?: string;
  mediaFileName?: string;
  mediaMimeType?: string;
  propertyShareId?: string;
  propertyShareTitle?: string;
  propertySharePrice?: string;
  propertyShareUrl?: string;
}

export interface SendWhatsAppMessageResponse {
  ok: boolean;
  mode: "live_meta" | "sandbox_ready";
  conversation: WhatsAppConversation;
  message: WhatsAppMessage;
  warning?: string;
}

export interface OpenConversationInput {
  phone: string;
  contactName?: string | null;
  contactId?: string | null;
  contactCode?: string | null;
  leadId?: string | null;
  propertyId?: string | null;
}

export interface UpdateConversationInput {
  status?: "open" | "archived";
  assignedAgentUid?: string | null;
  assignedAgentName?: string | null;
  markRead?: boolean;
  contactName?: string;
  contactId?: string | null;
  contactCode?: string | null;
}

export interface SimulateInboundInput {
  phone: string;
  contactName?: string;
  body: string;
}

export interface UpdateWhatsAppConfigInput {
  displayPhone?: string;
  phoneNumberId?: string;
  wabaId?: string;
  apiVersion?: string;
  autoAssignToContactAgent?: boolean;
  autoCreateNotification?: boolean;
  templates?: WhatsAppTemplate[];
}

export const whatsappService = {
  async getConfig(signal?: AbortSignal): Promise<WhatsAppConfigResponse> {
    return apiFetchJson<WhatsAppConfigResponse>("/api/whatsapp/config", { signal });
  },

  async updateConfig(patch: UpdateWhatsAppConfigInput): Promise<WhatsAppConfigResponse> {
    return apiFetchJson<WhatsAppConfigResponse>("/api/whatsapp/config", {
      method: "PUT",
      body: patch,
    });
  },

  async syncTemplates(): Promise<{
    ok: boolean;
    source: "meta_live" | "defaults";
    templates: WhatsAppTemplate[];
    config: WhatsAppAgencyConfig;
    message?: string;
  }> {
    return apiFetchJson("/api/whatsapp/templates/sync", {
      method: "POST",
    });
  },

  async listConversations(
    params?: {
      status?: "open" | "archived" | "all";
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<{ conversations: WhatsAppConversation[]; totalUnread: number }> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.limit) qs.set("limit", String(params.limit));
    const query = qs.toString();
    return apiFetchJson<{ conversations: WhatsAppConversation[]; totalUnread: number }>(
      `/api/whatsapp/conversations${query ? `?${query}` : ""}`,
      { signal }
    );
  },

  async openOrCreateConversation(
    input: OpenConversationInput
  ): Promise<{ conversation: WhatsAppConversation; created: boolean }> {
    return apiFetchJson("/api/whatsapp/conversations", {
      method: "POST",
      body: input,
    });
  },

  async updateConversation(
    conversationId: string,
    patch: UpdateConversationInput
  ): Promise<{ conversation: WhatsAppConversation }> {
    return apiFetchJson(`/api/whatsapp/conversations/${encodeURIComponent(conversationId)}`, {
      method: "PATCH",
      body: patch,
    });
  },

  async listMessages(
    conversationId: string,
    params?: { limit?: number },
    signal?: AbortSignal
  ): Promise<{ messages: WhatsAppMessage[] }> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set("limit", String(params.limit));
    const query = qs.toString();
    return apiFetchJson<{ messages: WhatsAppMessage[] }>(
      `/api/whatsapp/conversations/${encodeURIComponent(conversationId)}/messages${query ? `?${query}` : ""}`,
      { signal }
    );
  },

  async sendMessage(input: SendWhatsAppMessageInput): Promise<SendWhatsAppMessageResponse> {
    return apiFetchJson<SendWhatsAppMessageResponse>("/api/whatsapp/send", {
      method: "POST",
      body: input,
    });
  },

  async simulateInbound(
    input: SimulateInboundInput
  ): Promise<{ ok: boolean; conversation: WhatsAppConversation; message: WhatsAppMessage }> {
    return apiFetchJson("/api/whatsapp/simulate-inbound", {
      method: "POST",
      body: input,
    });
  },
};
