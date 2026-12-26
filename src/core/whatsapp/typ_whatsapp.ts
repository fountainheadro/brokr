export const DEFAULT_WHATSAPP_BUSINESS_PHONE_LOCAL = "0723911931";
export const DEFAULT_WHATSAPP_BUSINESS_PHONE_E164 = "+40723911931";
export const DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY = "+40 723 911 931";
export const DEFAULT_WHATSAPP_API_VERSION = "v21.0";

export const WHATSAPP_CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

export const MAX_WHATSAPP_MESSAGE_BODY_LEN = 4096;
export const MAX_WHATSAPP_TEMPLATE_NAME_LEN = 128;
export const MAX_WHATSAPP_CONTACT_NAME_LEN = 200;
export const MAX_WHATSAPP_TEMPLATES_PER_TENANT = 50;

export type WhatsAppMessageDirection = "inbound" | "outbound";
export type WhatsAppMessageType =
  | "text"
  | "template"
  | "image"
  | "document"
  | "audio"
  | "property_card";
export type WhatsAppMessageStatus = "queued" | "sent" | "delivered" | "read" | "failed";
export type WhatsAppConversationStatus = "open" | "archived";
export type WhatsAppTemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";
export type WhatsAppTemplateStatus = "APPROVED" | "PENDING" | "REJECTED";
export type WhatsAppConnectionStatus = "pending_meta_setup" | "connected" | "error";

export interface WhatsAppTemplate {
  id: string;
  name: string;
  label: string;
  language: string;
  category: WhatsAppTemplateCategory;
  status: WhatsAppTemplateStatus;
  bodyText: string;
  variables: string[];
  headerText?: string;
}

export interface WhatsAppAgencyConfig {
  id: "default";
  tenantId: string;
  displayPhone: string;
  phoneE164: string;
  phoneNumberId: string;
  wabaId: string;
  apiVersion: string;
  connectionStatus: WhatsAppConnectionStatus;
  autoAssignToContactAgent: boolean;
  autoCreateNotification: boolean;
  templates: WhatsAppTemplate[];
  lastWebhookAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppRuntimeEnvStatus {
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  hasVerifyToken: boolean;
  hasEnvPhoneNumberId: boolean;
  webhookPath: string;
  mode: "live_meta" | "sandbox_ready";
}

export interface WhatsAppConfigResponse {
  config: WhatsAppAgencyConfig;
  runtime: WhatsAppRuntimeEnvStatus;
}

export interface WhatsAppConversation {
  id: string;
  tenantId: string;
  phoneE164: string;
  displayPhone: string;
  contactName: string;
  contactId: string | null;
  contactCode: string | null;
  linkedLeadIds: string[];
  linkedPropertyIds: string[];
  assignedAgentUid: string | null;
  assignedAgentName: string | null;
  status: WhatsAppConversationStatus;
  lastMessageText: string;
  lastMessageDirection: WhatsAppMessageDirection;
  lastMessageStatus: WhatsAppMessageStatus;
  lastMessageAt: string;
  unreadCount: number;
  windowExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppMessage {
  id: string;
  tenantId: string;
  conversationId: string;
  wamid: string | null;
  direction: WhatsAppMessageDirection;
  type: WhatsAppMessageType;
  body: string;
  templateName: string | null;
  templateParams: string[];
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaFileName: string | null;
  propertyShareId: string | null;
  propertyShareTitle: string | null;
  propertySharePrice: string | null;
  propertyShareUrl: string | null;
  status: WhatsAppMessageStatus;
  errorMessage: string | null;
  sentByUid: string | null;
  sentByName: string | null;
  timestamp: string;
  createdAt: string;
}

export interface WhatsAppChatLaunchTarget {
  phone: string;
  contactId?: string | null;
  contactCode?: string | null;
  contactName?: string | null;
  leadId?: string | null;
  propertyId?: string | null;
  prefillText?: string | null;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: "tpl_initial_contact",
    name: "brokr_contact_initial",
    label: "Contactare inițială",
    language: "ro",
    category: "UTILITY",
    status: "APPROVED",
    bodyText:
      "Bună ziua {{1}}, vă contactăm din partea agenției {{2}} referitor la solicitarea dumneavoastră imobiliară. Cum vă putem ajuta astăzi?",
    variables: ["Nume client", "Nume agenție"],
  },
  {
    id: "tpl_viewing_confirmation",
    name: "brokr_confirmare_vizionare",
    label: "Confirmare vizionare",
    language: "ro",
    category: "UTILITY",
    status: "APPROVED",
    bodyText:
      "Bună ziua {{1}}, vă confirmăm programarea vizionării pentru {{2}} în data de {{3}}. Pentru orice modificare, ne puteți răspunde direct la acest mesaj.",
    variables: ["Nume client", "Proprietate", "Data și ora"],
  },
  {
    id: "tpl_property_offer",
    name: "brokr_oferta_proprietate",
    label: "Prezentare proprietate",
    language: "ro",
    category: "MARKETING",
    status: "APPROVED",
    bodyText:
      "Bună ziua {{1}}, avem o proprietate potrivită criteriilor dumneavoastră: {{2}} ({{3}}). Detalii complete și fotografii: {{4}}",
    variables: ["Nume client", "Titlu proprietate", "Preț", "Link prezentare"],
  },
];
