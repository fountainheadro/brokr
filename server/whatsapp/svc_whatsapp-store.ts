import crypto from "crypto";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import {
  DEFAULT_WHATSAPP_API_VERSION,
  DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY,
  DEFAULT_WHATSAPP_BUSINESS_PHONE_E164,
  DEFAULT_WHATSAPP_TEMPLATES,
  MAX_WHATSAPP_CONTACT_NAME_LEN,
  MAX_WHATSAPP_MESSAGE_BODY_LEN,
  MAX_WHATSAPP_TEMPLATES_PER_TENANT,
  type WhatsAppAgencyConfig,
  type WhatsAppConversation,
  type WhatsAppMessage,
  type WhatsAppMessageDirection,
  type WhatsAppMessageStatus,
  type WhatsAppMessageType,
  type WhatsAppTemplate,
} from "../../src/core/whatsapp/typ_whatsapp";
import {
  buildConversationDocId,
  computeWindowExpiresAt,
  formatPhoneForDisplay,
  normalizePhoneToE164,
  phonesMatch,
} from "../../src/core/whatsapp/utl_whatsapp-phone";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function sanitizeTemplates(raw: unknown): WhatsAppTemplate[] {
  if (!Array.isArray(raw)) return DEFAULT_WHATSAPP_TEMPLATES;
  const cleaned: WhatsAppTemplate[] = [];
  for (let i = 0; i < Math.min(raw.length, MAX_WHATSAPP_TEMPLATES_PER_TENANT); i++) {
    const item: any = raw[i];
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_")
      .slice(0, 128);
    const bodyText = String(item.bodyText || "").trim().slice(0, 1024);
    if (!name || !bodyText) continue;
    const rawId =
      typeof item.id === "string" && SAFE_ID_REGEX.test(item.id.trim())
        ? item.id.trim()
        : `tpl_${name.slice(0, 40)}_${i}`;
    const category =
      item.category === "MARKETING" || item.category === "AUTHENTICATION"
        ? item.category
        : "UTILITY";
    const status =
      item.status === "PENDING" || item.status === "REJECTED" ? item.status : "APPROVED";
    const variables = Array.isArray(item.variables)
      ? item.variables.slice(0, 15).map((v: any) => String(v || "").trim().slice(0, 64))
      : [];
    cleaned.push({
      id: rawId,
      name,
      label: String(item.label || name).trim().slice(0, 120),
      language: String(item.language || "ro").trim().slice(0, 16) || "ro",
      category,
      status,
      bodyText,
      variables,
      ...(typeof item.headerText === "string" && item.headerText.trim()
        ? { headerText: item.headerText.trim().slice(0, 120) }
        : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_WHATSAPP_TEMPLATES;
}

function buildDefaultConfig(tenantId: string): WhatsAppAgencyConfig {
  const now = new Date().toISOString();
  const envPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  const envWabaId = (process.env.WHATSAPP_WABA_ID || "").trim();
  const hasLiveSecrets = Boolean(
    (process.env.WHATSAPP_ACCESS_TOKEN || "").trim() && envPhoneNumberId
  );

  return {
    id: "default",
    tenantId,
    displayPhone: DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY,
    phoneE164: DEFAULT_WHATSAPP_BUSINESS_PHONE_E164,
    phoneNumberId: envPhoneNumberId,
    wabaId: envWabaId,
    apiVersion: (process.env.WHATSAPP_API_VERSION || DEFAULT_WHATSAPP_API_VERSION).trim(),
    connectionStatus: hasLiveSecrets ? "connected" : "pending_meta_setup",
    autoAssignToContactAgent: true,
    autoCreateNotification: true,
    templates: DEFAULT_WHATSAPP_TEMPLATES,
    lastWebhookAt: null,
    lastSyncedAt: null,
    lastError: null,
    updatedBy: "system",
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeConfigDoc(
  tenantId: string,
  raw: Record<string, any> | null | undefined
): WhatsAppAgencyConfig {
  const base = buildDefaultConfig(tenantId);
  if (!raw || typeof raw !== "object") return base;

  const phoneE164 =
    normalizePhoneToE164(raw.phoneE164 || raw.displayPhone) || base.phoneE164;
  const displayPhone =
    typeof raw.displayPhone === "string" && raw.displayPhone.trim()
      ? raw.displayPhone.trim().slice(0, 32)
      : formatPhoneForDisplay(phoneE164);

  const phoneNumberId =
    (typeof raw.phoneNumberId === "string" && raw.phoneNumberId.trim().slice(0, 64)) ||
    base.phoneNumberId;
  const wabaId =
    (typeof raw.wabaId === "string" && raw.wabaId.trim().slice(0, 64)) || base.wabaId;

  const hasLiveSecrets = Boolean(
    (process.env.WHATSAPP_ACCESS_TOKEN || "").trim() && phoneNumberId
  );

  const connectionStatus =
    raw.connectionStatus === "error"
      ? "error"
      : hasLiveSecrets
        ? "connected"
        : "pending_meta_setup";

  return {
    id: "default",
    tenantId,
    displayPhone,
    phoneE164,
    phoneNumberId,
    wabaId,
    apiVersion:
      (typeof raw.apiVersion === "string" && raw.apiVersion.trim().slice(0, 16)) ||
      base.apiVersion,
    connectionStatus,
    autoAssignToContactAgent:
      typeof raw.autoAssignToContactAgent === "boolean"
        ? raw.autoAssignToContactAgent
        : base.autoAssignToContactAgent,
    autoCreateNotification:
      typeof raw.autoCreateNotification === "boolean"
        ? raw.autoCreateNotification
        : base.autoCreateNotification,
    templates: sanitizeTemplates(raw.templates),
    lastWebhookAt: typeof raw.lastWebhookAt === "string" ? raw.lastWebhookAt : null,
    lastSyncedAt: typeof raw.lastSyncedAt === "string" ? raw.lastSyncedAt : null,
    lastError: typeof raw.lastError === "string" ? raw.lastError.slice(0, 500) : null,
    updatedBy: String(raw.updatedBy || "system").slice(0, 200),
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : base.createdAt,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : base.updatedAt,
  };
}

function normalizeConversationDoc(
  docId: string,
  tenantId: string,
  raw: Record<string, any>
): WhatsAppConversation {
  const now = new Date().toISOString();
  const phoneE164 = normalizePhoneToE164(raw.phoneE164 || docId.replace(/^wa_/, "+")) || "+40000000000";
  const displayPhone =
    typeof raw.displayPhone === "string" && raw.displayPhone.trim()
      ? raw.displayPhone.trim().slice(0, 32)
      : formatPhoneForDisplay(phoneE164);

  return {
    id: String(raw.id || docId),
    tenantId: String(raw.tenantId || tenantId),
    phoneE164,
    displayPhone,
    contactName: String(raw.contactName || displayPhone)
      .trim()
      .slice(0, MAX_WHATSAPP_CONTACT_NAME_LEN),
    contactId: typeof raw.contactId === "string" && raw.contactId ? raw.contactId : null,
    contactCode: typeof raw.contactCode === "string" && raw.contactCode ? raw.contactCode : null,
    linkedLeadIds: Array.isArray(raw.linkedLeadIds)
      ? raw.linkedLeadIds.filter((v: any) => typeof v === "string").slice(0, 100)
      : [],
    linkedPropertyIds: Array.isArray(raw.linkedPropertyIds)
      ? raw.linkedPropertyIds.filter((v: any) => typeof v === "string").slice(0, 100)
      : [],
    assignedAgentUid:
      typeof raw.assignedAgentUid === "string" && raw.assignedAgentUid
        ? raw.assignedAgentUid
        : null,
    assignedAgentName:
      typeof raw.assignedAgentName === "string" && raw.assignedAgentName
        ? raw.assignedAgentName.slice(0, 200)
        : null,
    status: raw.status === "archived" ? "archived" : "open",
    lastMessageText: String(raw.lastMessageText || "").slice(0, 500),
    lastMessageDirection: raw.lastMessageDirection === "inbound" ? "inbound" : "outbound",
    lastMessageStatus: (["queued", "sent", "delivered", "read", "failed"].includes(
      raw.lastMessageStatus
    )
      ? raw.lastMessageStatus
      : "sent") as WhatsAppMessageStatus,
    lastMessageAt: typeof raw.lastMessageAt === "string" && raw.lastMessageAt ? raw.lastMessageAt : now,
    unreadCount: Math.max(0, Math.floor(Number(raw.unreadCount) || 0)),
    windowExpiresAt: typeof raw.windowExpiresAt === "string" ? raw.windowExpiresAt : null,
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
  };
}

function normalizeMessageDoc(
  docId: string,
  tenantId: string,
  conversationId: string,
  raw: Record<string, any>
): WhatsAppMessage {
  const now = new Date().toISOString();
  const type: WhatsAppMessageType = (
    ["text", "template", "image", "document", "audio", "property_card"].includes(raw.type)
      ? raw.type
      : "text"
  ) as WhatsAppMessageType;
  const status: WhatsAppMessageStatus = (
    ["queued", "sent", "delivered", "read", "failed"].includes(raw.status)
      ? raw.status
      : "sent"
  ) as WhatsAppMessageStatus;

  return {
    id: String(raw.id || docId),
    tenantId: String(raw.tenantId || tenantId),
    conversationId: String(raw.conversationId || conversationId),
    wamid: typeof raw.wamid === "string" && raw.wamid ? raw.wamid : null,
    direction: raw.direction === "inbound" ? "inbound" : "outbound",
    type,
    body: String(raw.body || "").slice(0, MAX_WHATSAPP_MESSAGE_BODY_LEN),
    templateName: typeof raw.templateName === "string" && raw.templateName ? raw.templateName : null,
    templateParams: Array.isArray(raw.templateParams)
      ? raw.templateParams.slice(0, 20).map((v: any) => String(v ?? ""))
      : [],
    mediaUrl: typeof raw.mediaUrl === "string" && raw.mediaUrl ? raw.mediaUrl : null,
    mediaMimeType:
      typeof raw.mediaMimeType === "string" && raw.mediaMimeType ? raw.mediaMimeType : null,
    mediaFileName:
      typeof raw.mediaFileName === "string" && raw.mediaFileName ? raw.mediaFileName : null,
    propertyShareId:
      typeof raw.propertyShareId === "string" && raw.propertyShareId ? raw.propertyShareId : null,
    propertyShareTitle:
      typeof raw.propertyShareTitle === "string" && raw.propertyShareTitle
        ? raw.propertyShareTitle
        : null,
    propertySharePrice:
      typeof raw.propertySharePrice === "string" && raw.propertySharePrice
        ? raw.propertySharePrice
        : null,
    propertyShareUrl:
      typeof raw.propertyShareUrl === "string" && raw.propertyShareUrl
        ? raw.propertyShareUrl
        : null,
    status,
    errorMessage:
      typeof raw.errorMessage === "string" && raw.errorMessage
        ? raw.errorMessage.slice(0, 500)
        : null,
    sentByUid: typeof raw.sentByUid === "string" && raw.sentByUid ? raw.sentByUid : null,
    sentByName:
      typeof raw.sentByName === "string" && raw.sentByName ? raw.sentByName.slice(0, 200) : null,
    timestamp: typeof raw.timestamp === "string" && raw.timestamp ? raw.timestamp : now,
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
  };
}

export interface MatchedCrmContext {
  contactId: string | null;
  contactCode: string | null;
  contactName: string | null;
  assignedAgentName: string | null;
  assignedAgentUid: string | null;
  linkedLeadIds: string[];
  linkedPropertyIds: string[];
}

export class WhatsAppStoreService {
  private static configCacheCol(tenantId: string): string {
    return `whatsapp_config__${tenantId}`;
  }

  private static convCacheCol(tenantId: string): string {
    return `whatsapp_conversations__${tenantId}`;
  }

  private static msgCacheCol(tenantId: string, convId: string): string {
    return `whatsapp_messages__${tenantId}__${convId}`;
  }

  // In-memory index mapping phoneNumberId -> tenantId for O(1) webhook routing
  private static phoneNumberIdToTenant = new Map<string, string>();

  public static async getConfig(tenantId: string): Promise<WhatsAppAgencyConfig> {
    const cacheCol = this.configCacheCol(tenantId);
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<Record<string, any>>(
          `tenants/${tenantId}/whatsapp_config/default`,
          { silentOnStatuses: [403, 404] }
        );
        if (remote) {
          const normalized = normalizeConfigDoc(tenantId, remote);
          PersistentStoreService.setCacheOnly(cacheCol, "default", normalized);
          if (normalized.phoneNumberId) {
            this.phoneNumberIdToTenant.set(normalized.phoneNumberId, tenantId);
          }
          return normalized;
        }
      } catch {
        // Fallback to cache/defaults
      }
    }
    const cached = PersistentStoreService.get<WhatsAppAgencyConfig>(cacheCol, "default");
    const resolved = cached ? normalizeConfigDoc(tenantId, cached) : buildDefaultConfig(tenantId);
    if (resolved.phoneNumberId) {
      this.phoneNumberIdToTenant.set(resolved.phoneNumberId, tenantId);
    }
    return resolved;
  }

  public static async saveConfig(
    tenantId: string,
    patch: Partial<WhatsAppAgencyConfig>,
    actorLabel: string
  ): Promise<WhatsAppAgencyConfig> {
    const current = await this.getConfig(tenantId);
    const now = new Date().toISOString();
    const merged = normalizeConfigDoc(tenantId, {
      ...current,
      ...patch,
      id: "default",
      tenantId,
      updatedBy: actorLabel || current.updatedBy,
      createdAt: current.createdAt || now,
      updatedAt: now,
    });

    const cacheCol = this.configCacheCol(tenantId);
    PersistentStoreService.setCacheOnly(cacheCol, "default", merged);
    if (merged.phoneNumberId) {
      this.phoneNumberIdToTenant.set(merged.phoneNumberId, tenantId);
    }

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/whatsapp_config/default`,
          merged
        );
      } catch (err) {
        console.warn("[WhatsAppStore] Could not persist whatsapp_config remotely:", err);
      }
    }
    return merged;
  }

  /**
   * Resolves which tenant owns an incoming Meta webhook `phone_number_id`.
   */
  public static resolveTenantForWebhook(phoneNumberId?: string | null): string {
    const cleanId = String(phoneNumberId || "").trim();
    if (cleanId && this.phoneNumberIdToTenant.has(cleanId)) {
      return this.phoneNumberIdToTenant.get(cleanId)!;
    }
    return (process.env.WHATSAPP_DEFAULT_TENANT_ID || "default_tenant").trim();
  }

  /**
   * Automatically matches a phone number against tenant Contacts, Leads/Properties, and Staff.
   */
  public static async matchCrmEntitiesByPhone(
    tenantId: string,
    phoneE164: string
  ): Promise<MatchedCrmContext> {
    const result: MatchedCrmContext = {
      contactId: null,
      contactCode: null,
      contactName: null,
      assignedAgentName: null,
      assignedAgentUid: null,
      linkedLeadIds: [],
      linkedPropertyIds: [],
    };

    try {
      const [contacts, leads, staff] = await Promise.all([
        CrmTenantStoreService.list(tenantId, "contacts", { limit: 300 }).catch(() => []),
        CrmTenantStoreService.list(tenantId, "leads", { limit: 300 }).catch(() => []),
        CrmTenantStoreService.list(tenantId, "staff", { limit: 100 }).catch(() => []),
      ]);

      const matchedContact: any = contacts.find((c: any) =>
        phonesMatch(c?.phone || c?.companyDetails?.telefonCompanie, phoneE164)
      );
      if (matchedContact) {
        result.contactId = String(matchedContact.id || "");
        result.contactCode = matchedContact.contactId ? String(matchedContact.contactId) : null;
        const fullName =
          `${matchedContact.firstName || ""} ${matchedContact.lastName || ""}`.trim() ||
          matchedContact.company ||
          matchedContact.companyDetails?.denumireSocietate ||
          matchedContact.name ||
          "";
        result.contactName = fullName ? String(fullName).trim() : null;
        const responsibleName = matchedContact.responsible || matchedContact.agent || "";
        if (responsibleName) {
          result.assignedAgentName = String(responsibleName).trim();
          const matchedStaff: any = staff.find(
            (s: any) =>
              String(s?.name || "")
                .trim()
                .toLowerCase() === result.assignedAgentName!.toLowerCase()
          );
          if (matchedStaff) {
            result.assignedAgentUid = String(matchedStaff.userId || matchedStaff.id || "");
          }
        }
      }

      for (const lead of leads as any[]) {
        const matchesPhone = phonesMatch(lead?.ownerPhone || lead?.phone, phoneE164);
        const matchesContact =
          result.contactId &&
          (lead?.contactId === result.contactId ||
            lead?.extractedData?.contactId === result.contactId);
        if (!matchesPhone && !matchesContact) continue;

        if (!result.contactName && (lead?.ownerName || lead?.name)) {
          result.contactName = String(lead.ownerName || lead.name).trim();
        }
        const entityKind = String(lead?.entityKind || "").toLowerCase();
        const isProp =
          entityKind === "property" ||
          Boolean(lead?.propertyId) ||
          String(lead?.leadType || "").toLowerCase().includes("propriet");
        if (isProp) {
          result.linkedPropertyIds.push(String(lead.propertyId || lead.id));
        } else {
          result.linkedLeadIds.push(String(lead.id));
        }
      }
    } catch {
      // Non-blocking best-effort enrichment
    }

    result.linkedLeadIds = Array.from(new Set(result.linkedLeadIds)).slice(0, 50);
    result.linkedPropertyIds = Array.from(new Set(result.linkedPropertyIds)).slice(0, 50);
    return result;
  }

  public static async listConversations(
    tenantId: string,
    options?: { status?: "open" | "archived" | "all"; limit?: number }
  ): Promise<{ conversations: WhatsAppConversation[]; totalUnread: number }> {
    const safeLimit = Math.max(1, Math.min(options?.limit ?? 150, 200));
    const cacheCol = this.convCacheCol(tenantId);
    let items: WhatsAppConversation[] = [];

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const entries = await PersistentStoreService.remoteListEntriesAtPath<Record<string, any>>(
          `tenants/${tenantId}/whatsapp_conversations`,
          200,
          2,
          { silentOnStatuses: [403, 404] }
        );
        items = entries.map((e) => {
          const normalized = normalizeConversationDoc(e.docId, tenantId, e.data);
          PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
          return normalized;
        });
      } catch {
        items = Object.values(PersistentStoreService.getAll<WhatsAppConversation>(cacheCol));
      }
    } else {
      items = Object.values(PersistentStoreService.getAll<WhatsAppConversation>(cacheCol));
    }

    const totalUnread = items.reduce(
      (sum, c) => sum + (c.status === "open" ? Math.max(0, c.unreadCount || 0) : 0),
      0
    );

    const statusFilter = options?.status || "all";
    const filtered =
      statusFilter === "all" ? items : items.filter((c) => c.status === statusFilter);

    filtered.sort((a, b) => {
      const aMs = Date.parse(a.lastMessageAt || a.updatedAt || "") || 0;
      const bMs = Date.parse(b.lastMessageAt || b.updatedAt || "") || 0;
      return bMs - aMs;
    });

    return { conversations: filtered.slice(0, safeLimit), totalUnread };
  }

  public static async getConversation(
    tenantId: string,
    conversationId: string
  ): Promise<WhatsAppConversation | null> {
    if (!SAFE_ID_REGEX.test(conversationId)) return null;
    const cacheCol = this.convCacheCol(tenantId);
    const cached = PersistentStoreService.get<WhatsAppConversation>(
      cacheCol,
      conversationId
    );
    if (cached) return normalizeConversationDoc(conversationId, tenantId, cached);

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<Record<string, any>>(
          `tenants/${tenantId}/whatsapp_conversations/${conversationId}`,
          { silentOnStatuses: [403, 404] }
        );
        if (remote) {
          const normalized = normalizeConversationDoc(conversationId, tenantId, remote);
          PersistentStoreService.setCacheOnly(cacheCol, conversationId, normalized);
          return normalized;
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  public static async saveConversation(
    tenantId: string,
    conversation: WhatsAppConversation
  ): Promise<WhatsAppConversation> {
    const normalized = normalizeConversationDoc(conversation.id, tenantId, conversation);
    PersistentStoreService.setCacheOnly(this.convCacheCol(tenantId), normalized.id, normalized);

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/whatsapp_conversations/${normalized.id}`,
          normalized
        );
      } catch (err) {
        console.warn("[WhatsAppStore] Could not persist conversation remotely:", err);
      }
    }
    return normalized;
  }

  public static async openOrCreateConversation(
    tenantId: string,
    input: {
      phone: string;
      contactName?: string | null;
      contactId?: string | null;
      contactCode?: string | null;
      leadId?: string | null;
      propertyId?: string | null;
      assignedAgentUid?: string | null;
      assignedAgentName?: string | null;
    }
  ): Promise<{ conversation: WhatsAppConversation; created: boolean }> {
    const phoneE164 = normalizePhoneToE164(input.phone);
    if (!phoneE164) {
      throw new Error("Număr de telefon invalid pentru WhatsApp.");
    }
    const docId = buildConversationDocId(phoneE164);
    const existing = await this.getConversation(tenantId, docId);
    const now = new Date().toISOString();

    if (existing) {
      const linkedLeadIds = new Set(existing.linkedLeadIds || []);
      const linkedPropertyIds = new Set(existing.linkedPropertyIds || []);
      if (input.leadId) linkedLeadIds.add(input.leadId);
      if (input.propertyId) linkedPropertyIds.add(input.propertyId);

      const updated: WhatsAppConversation = {
        ...existing,
        contactName:
          (input.contactName && input.contactName.trim()) || existing.contactName,
        contactId: input.contactId || existing.contactId,
        contactCode: input.contactCode || existing.contactCode,
        linkedLeadIds: Array.from(linkedLeadIds).slice(0, 100),
        linkedPropertyIds: Array.from(linkedPropertyIds).slice(0, 100),
        status: "open",
        updatedAt: now,
      };
      const saved = await this.saveConversation(tenantId, updated);
      return { conversation: saved, created: false };
    }

    const config = await this.getConfig(tenantId);
    const matched = await this.matchCrmEntitiesByPhone(tenantId, phoneE164);
    const linkedLeadIds = new Set(matched.linkedLeadIds);
    const linkedPropertyIds = new Set(matched.linkedPropertyIds);
    if (input.leadId) linkedLeadIds.add(input.leadId);
    if (input.propertyId) linkedPropertyIds.add(input.propertyId);

    const displayPhone = formatPhoneForDisplay(phoneE164);
    const createdConv: WhatsAppConversation = {
      id: docId,
      tenantId,
      phoneE164,
      displayPhone,
      contactName:
        (input.contactName && input.contactName.trim()) ||
        matched.contactName ||
        displayPhone,
      contactId: input.contactId || matched.contactId,
      contactCode: input.contactCode || matched.contactCode,
      linkedLeadIds: Array.from(linkedLeadIds).slice(0, 100),
      linkedPropertyIds: Array.from(linkedPropertyIds).slice(0, 100),
      assignedAgentUid:
        input.assignedAgentUid ||
        (config.autoAssignToContactAgent ? matched.assignedAgentUid : null),
      assignedAgentName:
        input.assignedAgentName ||
        (config.autoAssignToContactAgent ? matched.assignedAgentName : null),
      status: "open",
      lastMessageText: "",
      lastMessageDirection: "outbound",
      lastMessageStatus: "sent",
      lastMessageAt: now,
      unreadCount: 0,
      windowExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const saved = await this.saveConversation(tenantId, createdConv);
    return { conversation: saved, created: true };
  }

  public static async listMessages(
    tenantId: string,
    conversationId: string,
    limit = 120
  ): Promise<WhatsAppMessage[]> {
    if (!SAFE_ID_REGEX.test(conversationId)) return [];
    const safeLimit = Math.max(1, Math.min(limit, 200));
    const cacheCol = this.msgCacheCol(tenantId, conversationId);
    let items: WhatsAppMessage[] = [];

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const entries = await PersistentStoreService.remoteListEntriesAtPath<Record<string, any>>(
          `tenants/${tenantId}/whatsapp_conversations/${conversationId}/messages`,
          200,
          2,
          { silentOnStatuses: [403, 404] }
        );
        items = entries.map((e) => {
          const normalized = normalizeMessageDoc(e.docId, tenantId, conversationId, e.data);
          PersistentStoreService.setCacheOnly(cacheCol, normalized.id, normalized);
          return normalized;
        });
      } catch {
        items = Object.values(PersistentStoreService.getAll<WhatsAppMessage>(cacheCol));
      }
    } else {
      items = Object.values(PersistentStoreService.getAll<WhatsAppMessage>(cacheCol));
    }

    items.sort((a, b) => {
      const aMs = Date.parse(a.timestamp || a.createdAt || "") || 0;
      const bMs = Date.parse(b.timestamp || b.createdAt || "") || 0;
      return aMs - bMs;
    });

    return items.slice(-safeLimit);
  }

  public static async appendMessage(
    tenantId: string,
    conversation: WhatsAppConversation,
    input: {
      id?: string;
      wamid?: string | null;
      direction: WhatsAppMessageDirection;
      type: WhatsAppMessageType;
      body: string;
      templateName?: string | null;
      templateParams?: string[];
      mediaUrl?: string | null;
      mediaMimeType?: string | null;
      mediaFileName?: string | null;
      propertyShareId?: string | null;
      propertyShareTitle?: string | null;
      propertySharePrice?: string | null;
      propertyShareUrl?: string | null;
      status: WhatsAppMessageStatus;
      errorMessage?: string | null;
      sentByUid?: string | null;
      sentByName?: string | null;
      timestamp?: string;
    }
  ): Promise<{ conversation: WhatsAppConversation; message: WhatsAppMessage }> {
    const now = input.timestamp || new Date().toISOString();
    const messageId =
      input.id && SAFE_ID_REGEX.test(input.id)
        ? input.id
        : `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    const message = normalizeMessageDoc(messageId, tenantId, conversation.id, {
      id: messageId,
      tenantId,
      conversationId: conversation.id,
      wamid: input.wamid || null,
      direction: input.direction,
      type: input.type,
      body: input.body,
      templateName: input.templateName || null,
      templateParams: input.templateParams || [],
      mediaUrl: input.mediaUrl || null,
      mediaMimeType: input.mediaMimeType || null,
      mediaFileName: input.mediaFileName || null,
      propertyShareId: input.propertyShareId || null,
      propertyShareTitle: input.propertyShareTitle || null,
      propertySharePrice: input.propertySharePrice || null,
      propertyShareUrl: input.propertyShareUrl || null,
      status: input.status,
      errorMessage: input.errorMessage || null,
      sentByUid: input.sentByUid || null,
      sentByName: input.sentByName || null,
      timestamp: now,
      createdAt: now,
    });

    PersistentStoreService.setCacheOnly(
      this.msgCacheCol(tenantId, conversation.id),
      message.id,
      message
    );

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/whatsapp_conversations/${conversation.id}/messages/${message.id}`,
          message
        );
      } catch (err) {
        console.warn("[WhatsAppStore] Could not persist message remotely:", err);
      }
    }

    const previewText =
      message.body ||
      (message.type === "image"
        ? "📷 Imagine"
        : message.type === "document"
          ? `📄 ${message.mediaFileName || "Document"}`
          : message.type === "property_card"
            ? `🏠 ${message.propertyShareTitle || "Proprietate"}`
            : "Mesaj WhatsApp");

    const updatedConv: WhatsAppConversation = {
      ...conversation,
      status: "open",
      lastMessageText: previewText.slice(0, 500),
      lastMessageDirection: message.direction,
      lastMessageStatus: message.status,
      lastMessageAt: now,
      unreadCount:
        message.direction === "inbound"
          ? (conversation.unreadCount || 0) + 1
          : conversation.unreadCount || 0,
      windowExpiresAt:
        message.direction === "inbound"
          ? computeWindowExpiresAt(now)
          : conversation.windowExpiresAt,
      updatedAt: now,
    };

    const savedConv = await this.saveConversation(tenantId, updatedConv);
    return { conversation: savedConv, message };
  }

  /**
   * Updates delivery/read status ticks when Meta sends status webhook callbacks.
   */
  public static async updateMessageStatusByWamid(
    tenantId: string,
    recipientPhone: string,
    wamid: string,
    nextStatus: WhatsAppMessageStatus,
    errorMessage?: string | null
  ): Promise<void> {
    const convId = buildConversationDocId(recipientPhone);
    if (!convId || !wamid) return;
    const messages = await this.listMessages(tenantId, convId, 100);
    const target = messages.find((m) => m.wamid === wamid);
    if (!target) return;

    const updatedMsg: WhatsAppMessage = {
      ...target,
      status: nextStatus,
      errorMessage: errorMessage ? errorMessage.slice(0, 500) : target.errorMessage,
    };
    PersistentStoreService.setCacheOnly(
      this.msgCacheCol(tenantId, convId),
      updatedMsg.id,
      updatedMsg
    );

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(
          `tenants/${tenantId}/whatsapp_conversations/${convId}/messages/${updatedMsg.id}`,
          updatedMsg
        );
      } catch {
        // non-blocking
      }
    }

    const conv = await this.getConversation(tenantId, convId);
    if (conv && messages[messages.length - 1]?.id === updatedMsg.id) {
      await this.saveConversation(tenantId, {
        ...conv,
        lastMessageStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  /**
   * Emits an in-app CRM notification to the assigned agent (or active agency members)
   * when an inbound WhatsApp message arrives.
   */
  public static async emitInboundNotification(
    tenantId: string,
    conversation: WhatsAppConversation,
    messagePreview: string
  ): Promise<void> {
    try {
      const config = await this.getConfig(tenantId);
      if (!config.autoCreateNotification) return;

      const recipients = new Set<string>();
      if (conversation.assignedAgentUid) {
        recipients.add(conversation.assignedAgentUid);
      } else {
        const members = await TenantMembershipService.listTenantMembersAsync(tenantId).catch(
          () => []
        );
        for (const m of members) {
          if (m.status === "active" && m.userId) {
            recipients.add(m.userId);
          }
        }
      }

      for (const uid of Array.from(recipients).slice(0, 25)) {
        try {
          await CrmTenantStoreService.create(
            tenantId,
            "notifications",
            {
              title: `Mesaj WhatsApp — ${conversation.contactName || conversation.displayPhone}`,
              message: messagePreview.slice(0, 220),
              type: "whatsapp",
              subtype: "whatsapp_inbound",
              targetType: "whatsapp",
              entityId: conversation.id,
              read: false,
              userId: uid,
            },
            "whatsapp_webhook"
          );
        } catch {
          // ignore per-user notification failure
        }
      }
    } catch {
      // never block webhook ingestion
    }
  }
}
