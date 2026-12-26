import crypto from "crypto";
import { Router, type Request, type Response } from "express";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { canManageAgencyMembersRole } from "../../src/core/tenancy/svc_rbac";
import { CloudStorageService } from "../../src/core/storage/svc_cloud-storage";
import {
  MAX_WHATSAPP_MESSAGE_BODY_LEN,
  type WhatsAppMessageStatus,
  type WhatsAppMessageType,
} from "../../src/core/whatsapp/typ_whatsapp";
import {
  formatPhoneForDisplay,
  normalizePhoneToE164,
} from "../../src/core/whatsapp/utl_whatsapp-phone";
import { WhatsAppStoreService } from "./svc_whatsapp-store";
import {
  downloadMetaMediaBuffer,
  fetchMetaApprovedTemplates,
  getWhatsAppRuntimeEnvStatus,
  sendMetaMediaMessage,
  sendMetaTemplateMessage,
  sendMetaTextMessage,
  verifyMetaWebhookSignature,
} from "./svc_whatsapp-cloud-api";

const ALLOWED_ATTACHMENT_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9._-]{1,160}$/;

function parseBase64DataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  if (!ALLOWED_ATTACHMENT_MIMES.has(mimeType)) return null;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) return null;
  return { buffer, mimeType };
}

function extensionForMime(mimeType: string): string {
  if (mimeType === "image/jpeg") return ".jpg";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "application/pdf") return ".pdf";
  return ".bin";
}

function sanitizeFileName(raw: string | undefined, mimeType: string): string {
  const base = String(raw || "attachment")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
  const ext = extensionForMime(mimeType);
  const prefix = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}_`;
  return base.toLowerCase().endsWith(ext) ? `${prefix}${base}` : `${prefix}${base}${ext}`;
}

// =============================================================================
// 1. PUBLIC META WEBHOOK ROUTER (/api/whatsapp/webhook)
// =============================================================================
export const whatsappWebhookRouter = Router();

/**
 * GET /api/whatsapp/webhook
 * Meta Cloud API verification handshake (`hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`).
 */
whatsappWebhookRouter.get("/", (req: Request, res: Response) => {
  const mode = String(req.query["hub.mode"] || "");
  const token = String(req.query["hub.verify_token"] || "");
  const challenge = String(req.query["hub.challenge"] || "");
  const expectedToken = (process.env.WHATSAPP_VERIFY_TOKEN || "").trim();

  if (mode === "subscribe" && expectedToken && token === expectedToken) {
    res.status(200).type("text/plain").send(challenge);
    return;
  }
  res.status(403).json({ error: "Webhook verification failed." });
});

/**
 * POST /api/whatsapp/webhook
 * Receives inbound WhatsApp messages and outbound delivery/read status callbacks from Meta.
 */
whatsappWebhookRouter.post("/", async (req: Request, res: Response) => {
  const rawBody = (req as any).rawBody as Buffer | undefined;
  const signatureHeader = req.headers["x-hub-signature-256"] as string | undefined;
  const sigCheck = verifyMetaWebhookSignature(
    rawBody,
    signatureHeader,
    process.env.WHATSAPP_APP_SECRET
  );

  if (!sigCheck.valid) {
    res.status(401).json({ error: sigCheck.reason || "Invalid webhook signature." });
    return;
  }

  // Always acknowledge quickly to Meta so retries are avoided
  const payload = req.body;
  if (!payload || payload.object !== "whatsapp_business_account") {
    res.status(200).json({ received: true });
    return;
  }

  try {
    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        if (change?.field !== "messages") continue;
        const value = change?.value || {};
        const phoneNumberId = value?.metadata?.phone_number_id;
        const tenantId = WhatsAppStoreService.resolveTenantForWebhook(phoneNumberId);
        const config = await WhatsAppStoreService.getConfig(tenantId);

        // Update lastWebhookAt timestamp
        await WhatsAppStoreService.saveConfig(
          tenantId,
          { lastWebhookAt: new Date().toISOString(), lastError: null },
          "meta_webhook"
        );

        // 1) Process delivery/read status updates
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const st of statuses) {
          const wamid = typeof st?.id === "string" ? st.id : "";
          const recipient = typeof st?.recipient_id === "string" ? st.recipient_id : "";
          const statusVal = String(st?.status || "").toLowerCase();
          if (!wamid || !recipient) continue;
          const mappedStatus: WhatsAppMessageStatus | null =
            statusVal === "sent" ||
            statusVal === "delivered" ||
            statusVal === "read" ||
            statusVal === "failed"
              ? (statusVal as WhatsAppMessageStatus)
              : null;
          if (!mappedStatus) continue;
          const errMsg = Array.isArray(st?.errors) ? st.errors[0]?.title || st.errors[0]?.message : null;
          await WhatsAppStoreService.updateMessageStatusByWamid(
            tenantId,
            recipient,
            wamid,
            mappedStatus,
            errMsg
          );
        }

        // 2) Process inbound messages from contacts
        const contactsArr = Array.isArray(value.contacts) ? value.contacts : [];
        const contactNameByWaId = new Map<string, string>();
        for (const c of contactsArr) {
          if (c?.wa_id && c?.profile?.name) {
            contactNameByWaId.set(String(c.wa_id), String(c.profile.name));
          }
        }

        const inboundMessages = Array.isArray(value.messages) ? value.messages : [];
        for (const msg of inboundMessages) {
          const fromPhone = normalizePhoneToE164(msg?.from);
          if (!fromPhone) continue;
          const profileName = contactNameByWaId.get(String(msg.from)) || undefined;

          const { conversation } = await WhatsAppStoreService.openOrCreateConversation(tenantId, {
            phone: fromPhone,
            contactName: profileName,
          });

          const rawType = String(msg?.type || "text");
          let msgType: WhatsAppMessageType = "text";
          let body = "";
          let mediaUrl: string | null = null;
          let mediaMimeType: string | null = null;
          let mediaFileName: string | null = null;

          if (rawType === "text") {
            body = String(msg?.text?.body || "").slice(0, MAX_WHATSAPP_MESSAGE_BODY_LEN);
          } else if (rawType === "image" || rawType === "document") {
            msgType = rawType;
            const mediaObj = msg[rawType] || {};
            body = String(mediaObj?.caption || "").slice(0, MAX_WHATSAPP_MESSAGE_BODY_LEN);
            mediaFileName = typeof mediaObj?.filename === "string" ? mediaObj.filename : null;
            const mediaId = typeof mediaObj?.id === "string" ? mediaObj.id : "";
            if (mediaId) {
              const downloaded = await downloadMetaMediaBuffer(config, mediaId).catch(() => null);
              if (downloaded && ALLOWED_ATTACHMENT_MIMES.has(downloaded.mimeType)) {
                const storedFileName = sanitizeFileName(
                  mediaFileName || `wa_${rawType}`,
                  downloaded.mimeType
                );
                await CloudStorageService.uploadObject({
                  tenantId,
                  entityType: "documents",
                  entityId: `whatsapp_${conversation.id}`,
                  fileName: storedFileName,
                  buffer: downloaded.buffer,
                  declaredMimeType: downloaded.mimeType,
                  visibility: "private",
                  uploadedByUserId: "whatsapp_webhook",
                }).catch(() => null);
                mediaMimeType = downloaded.mimeType;
                mediaFileName = mediaFileName || storedFileName;
                mediaUrl = `/api/whatsapp/media/${encodeURIComponent(conversation.id)}/${encodeURIComponent(storedFileName)}`;
              }
            }
          } else if (rawType === "button" || rawType === "interactive") {
            body = String(
              msg?.button?.text ||
                msg?.interactive?.button_reply?.title ||
                msg?.interactive?.list_reply?.title ||
                "[Răspuns interactiv]"
            );
          } else {
            body = `[Mesaj WhatsApp de tip ${rawType}]`;
          }

          const tsSeconds = Number(msg?.timestamp);
          const timestampIso =
            Number.isFinite(tsSeconds) && tsSeconds > 0
              ? new Date(tsSeconds * 1000).toISOString()
              : new Date().toISOString();

          const { conversation: updatedConv, message } = await WhatsAppStoreService.appendMessage(
            tenantId,
            conversation,
            {
              wamid: typeof msg?.id === "string" ? msg.id : null,
              direction: "inbound",
              type: msgType,
              body,
              mediaUrl,
              mediaMimeType,
              mediaFileName,
              status: "delivered",
              timestamp: timestampIso,
            }
          );

          await WhatsAppStoreService.emitInboundNotification(
            tenantId,
            updatedConv,
            message.body || "Ai primit un atașament nou pe WhatsApp."
          );
        }
      }
    }
  } catch (err) {
    console.error("[WhatsAppWebhook] Processing error:", err);
  }

  res.status(200).json({ received: true });
});

// =============================================================================
// 2. AUTHENTICATED TENANT ROUTER (/api/whatsapp)
// =============================================================================
export const whatsappTenantRouter = Router();
whatsappTenantRouter.use(...requireTenantContext);

/**
 * GET /api/whatsapp/config
 */
whatsappTenantRouter.get("/config", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const config = await WhatsAppStoreService.getConfig(tenantId);
    const runtime = getWhatsAppRuntimeEnvStatus(config);
    res.json({ config, runtime });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Eroare la citirea configurării WhatsApp." });
  }
});

/**
 * PUT /api/whatsapp/config (Admin only)
 */
whatsappTenantRouter.put("/config", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    if (!canManageAgencyMembersRole(ctx.role)) {
      res.status(403).json({
        error: "Doar administratorii agenției pot modifica configurarea WhatsApp.",
      });
      return;
    }

    const body = req.body || {};
    const patch: Record<string, any> = {};
    if (typeof body.displayPhone === "string" && body.displayPhone.trim()) {
      const e164 = normalizePhoneToE164(body.displayPhone);
      if (!e164) {
        res.status(400).json({ error: "Numărul de telefon WhatsApp Business nu este valid." });
        return;
      }
      patch.phoneE164 = e164;
      patch.displayPhone = formatPhoneForDisplay(e164);
    }
    if (typeof body.phoneNumberId === "string") {
      patch.phoneNumberId = body.phoneNumberId.trim().slice(0, 64);
    }
    if (typeof body.wabaId === "string") {
      patch.wabaId = body.wabaId.trim().slice(0, 64);
    }
    if (typeof body.apiVersion === "string" && body.apiVersion.trim()) {
      patch.apiVersion = body.apiVersion.trim().slice(0, 16);
    }
    if (typeof body.autoAssignToContactAgent === "boolean") {
      patch.autoAssignToContactAgent = body.autoAssignToContactAgent;
    }
    if (typeof body.autoCreateNotification === "boolean") {
      patch.autoCreateNotification = body.autoCreateNotification;
    }
    if (Array.isArray(body.templates)) {
      patch.templates = body.templates;
    }

    const saved = await WhatsAppStoreService.saveConfig(
      ctx.tenantId,
      patch,
      req.authUser?.email || ctx.userId
    );
    const runtime = getWhatsAppRuntimeEnvStatus(saved);
    res.json({ config: saved, runtime });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Nu s-a putut salva configurarea WhatsApp." });
  }
});

/**
 * POST /api/whatsapp/templates/sync (Admin only)
 */
whatsappTenantRouter.post("/templates/sync", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    if (!canManageAgencyMembersRole(ctx.role)) {
      res.status(403).json({ error: "Doar administratorii pot sincroniza șabloanele WhatsApp." });
      return;
    }

    const config = await WhatsAppStoreService.getConfig(ctx.tenantId);
    const result = await fetchMetaApprovedTemplates(config);
    const saved = await WhatsAppStoreService.saveConfig(
      ctx.tenantId,
      {
        templates: result.templates,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      },
      req.authUser?.email || ctx.userId
    );
    res.json({
      ok: true,
      source: result.source,
      templates: saved.templates,
      config: saved,
      message: result.message,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Sincronizarea șabloanelor a eșuat." });
  }
});

/**
 * GET /api/whatsapp/conversations
 */
whatsappTenantRouter.get("/conversations", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const statusParam = String(req.query.status || "all");
    const status =
      statusParam === "open" || statusParam === "archived" ? statusParam : "all";
    const limit = Number(req.query.limit) || 150;
    const data = await WhatsAppStoreService.listConversations(tenantId, { status, limit });
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Eroare la încărcarea conversațiilor." });
  }
});

/**
 * POST /api/whatsapp/conversations
 */
whatsappTenantRouter.post("/conversations", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    const body = req.body || {};
    if (!body.phone || typeof body.phone !== "string") {
      res.status(400).json({ error: "Numărul de telefon este obligatoriu." });
      return;
    }
    const result = await WhatsAppStoreService.openOrCreateConversation(ctx.tenantId, {
      phone: body.phone,
      contactName: typeof body.contactName === "string" ? body.contactName : null,
      contactId: typeof body.contactId === "string" ? body.contactId : null,
      contactCode: typeof body.contactCode === "string" ? body.contactCode : null,
      leadId: typeof body.leadId === "string" ? body.leadId : null,
      propertyId: typeof body.propertyId === "string" ? body.propertyId : null,
    });
    res.status(result.created ? 201 : 200).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Nu s-a putut deschide conversația." });
  }
});

/**
 * PATCH /api/whatsapp/conversations/:convId
 */
whatsappTenantRouter.patch("/conversations/:convId", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const convId = String(req.params.convId || "");
    const existing = await WhatsAppStoreService.getConversation(tenantId, convId);
    if (!existing) {
      res.status(404).json({ error: "Conversația nu a fost găsită." });
      return;
    }

    const body = req.body || {};
    const updated = {
      ...existing,
      ...(body.status === "open" || body.status === "archived" ? { status: body.status } : {}),
      ...(body.assignedAgentUid !== undefined
        ? { assignedAgentUid: body.assignedAgentUid ? String(body.assignedAgentUid) : null }
        : {}),
      ...(body.assignedAgentName !== undefined
        ? {
            assignedAgentName: body.assignedAgentName
              ? String(body.assignedAgentName).slice(0, 200)
              : null,
          }
        : {}),
      ...(body.markRead === true ? { unreadCount: 0 } : {}),
      ...(typeof body.contactName === "string" && body.contactName.trim()
        ? { contactName: body.contactName.trim().slice(0, 200) }
        : {}),
      ...(body.contactId !== undefined
        ? { contactId: body.contactId ? String(body.contactId) : null }
        : {}),
      ...(body.contactCode !== undefined
        ? { contactCode: body.contactCode ? String(body.contactCode) : null }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    const saved = await WhatsAppStoreService.saveConversation(tenantId, updated);
    res.json({ conversation: saved });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Nu s-a putut actualiza conversația." });
  }
});

/**
 * GET /api/whatsapp/conversations/:convId/messages
 */
whatsappTenantRouter.get(
  "/conversations/:convId/messages",
  async (req: Request, res: Response) => {
    try {
      const tenantId = req.tenantContext!.tenantId;
      const convId = String(req.params.convId || "");
      const limit = Number(req.query.limit) || 120;
      const messages = await WhatsAppStoreService.listMessages(tenantId, convId, limit);
      res.json({ messages });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Nu s-au putut încărca mesajele." });
    }
  }
);

/**
 * POST /api/whatsapp/send
 */
whatsappTenantRouter.post("/send", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    const body = req.body || {};
    const msgType: WhatsAppMessageType = (
      ["text", "template", "image", "document", "property_card"].includes(body.type)
        ? body.type
        : "text"
    ) as WhatsAppMessageType;

    let conversation = body.conversationId
      ? await WhatsAppStoreService.getConversation(ctx.tenantId, String(body.conversationId))
      : null;

    if (!conversation) {
      if (!body.phone || typeof body.phone !== "string") {
        res.status(400).json({ error: "Specifică o conversație sau un număr de telefon valid." });
        return;
      }
      const opened = await WhatsAppStoreService.openOrCreateConversation(ctx.tenantId, {
        phone: body.phone,
        contactName: body.contactName || null,
        contactId: body.contactId || null,
        contactCode: body.contactCode || null,
        leadId: body.leadId || null,
        propertyId: body.propertyId || null,
      });
      conversation = opened.conversation;
    }

    const config = await WhatsAppStoreService.getConfig(ctx.tenantId);
    const textBody = typeof body.body === "string" ? body.body.trim().slice(0, MAX_WHATSAPP_MESSAGE_BODY_LEN) : "";

    let mediaUrl: string | null = null;
    let mediaMimeType: string | null = null;
    let mediaFileName: string | null = null;

    if (msgType === "image" || msgType === "document") {
      if (typeof body.mediaDataUrl !== "string" || !body.mediaDataUrl) {
        res.status(400).json({ error: "Atașamentul lipsește." });
        return;
      }
      const parsedMedia = parseBase64DataUrl(body.mediaDataUrl);
      if (!parsedMedia) {
        res.status(400).json({
          error: "Format de fișier neacceptat sau dimensiune > 10 MB (acceptăm JPG, PNG, WEBP, PDF).",
        });
        return;
      }
      const storedFileName = sanitizeFileName(body.mediaFileName, parsedMedia.mimeType);
      await CloudStorageService.uploadObject({
        tenantId: ctx.tenantId,
        entityType: "documents",
        entityId: `whatsapp_${conversation.id}`,
        fileName: storedFileName,
        buffer: parsedMedia.buffer,
        declaredMimeType: parsedMedia.mimeType,
        visibility: "private",
        uploadedByUserId: ctx.userId,
      });
      mediaMimeType = parsedMedia.mimeType;
      mediaFileName = String(body.mediaFileName || storedFileName).slice(0, 255);
      mediaUrl = `/api/whatsapp/media/${encodeURIComponent(conversation.id)}/${encodeURIComponent(storedFileName)}`;
    } else if (msgType === "text" && !textBody) {
      res.status(400).json({ error: "Textul mesajului nu poate fi gol." });
      return;
    }

    let sendResult;
    if (msgType === "template") {
      const tplName = String(body.templateName || "").trim();
      if (!tplName) {
        res.status(400).json({ error: "Numele șablonului este obligatoriu." });
        return;
      }
      const tplParams = Array.isArray(body.templateParams)
        ? body.templateParams.slice(0, 15).map((p: any) => String(p ?? ""))
        : [];
      sendResult = await sendMetaTemplateMessage(
        config,
        conversation.phoneE164,
        tplName,
        String(body.templateLanguage || "ro"),
        tplParams
      );
    } else if ((msgType === "image" || msgType === "document") && mediaUrl) {
      const publicBase = (process.env.APP_URL || "").replace(/\/+$/, "");
      const absoluteMediaUrl = publicBase ? `${publicBase}${mediaUrl}` : mediaUrl;
      sendResult = await sendMetaMediaMessage(
        config,
        conversation.phoneE164,
        msgType,
        absoluteMediaUrl,
        textBody || undefined,
        mediaFileName || undefined
      );
    } else {
      sendResult = await sendMetaTextMessage(config, conversation.phoneE164, textBody);
    }

    const senderEmail = req.authUser?.email || "";
    const senderLabel = senderEmail ? senderEmail.split("@")[0] : "Agent";
    const appended = await WhatsAppStoreService.appendMessage(ctx.tenantId, conversation, {
      wamid: sendResult.wamid,
      direction: "outbound",
      type: msgType,
      body: textBody,
      templateName: msgType === "template" ? String(body.templateName || "") : null,
      templateParams: Array.isArray(body.templateParams) ? body.templateParams : [],
      mediaUrl,
      mediaMimeType,
      mediaFileName,
      propertyShareId: typeof body.propertyShareId === "string" ? body.propertyShareId : null,
      propertyShareTitle:
        typeof body.propertyShareTitle === "string" ? body.propertyShareTitle : null,
      propertySharePrice:
        typeof body.propertySharePrice === "string" ? body.propertySharePrice : null,
      propertyShareUrl: typeof body.propertyShareUrl === "string" ? body.propertyShareUrl : null,
      status: sendResult.status,
      errorMessage: sendResult.errorMessage || null,
      sentByUid: ctx.userId,
      sentByName: senderLabel,
    });

    res.json({
      ok: sendResult.status !== "failed",
      mode: sendResult.mode,
      conversation: appended.conversation,
      message: appended.message,
      ...(sendResult.mode === "sandbox_ready"
        ? {
            warning:
              "Mesaj salvat în CRM (mod pregătit pentru Faza 1). Se va livra pe WhatsApp după conectarea tokenului Meta.",
          }
        : {}),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Eroare la trimiterea mesajului WhatsApp." });
  }
});

/**
 * POST /api/whatsapp/simulate-inbound
 * Allows testing inbound message ingestion, CRM phone matching, 24h window opening,
 * and notifications before Phase 1 Meta credentials are connected.
 */
whatsappTenantRouter.post("/simulate-inbound", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    const body = req.body || {};
    const phoneE164 = normalizePhoneToE164(body.phone);
    const text = typeof body.body === "string" ? body.body.trim().slice(0, MAX_WHATSAPP_MESSAGE_BODY_LEN) : "";
    if (!phoneE164 || !text) {
      res.status(400).json({ error: "Telefonul și textul mesajului sunt obligatorii." });
      return;
    }

    const { conversation } = await WhatsAppStoreService.openOrCreateConversation(ctx.tenantId, {
      phone: phoneE164,
      contactName: typeof body.contactName === "string" ? body.contactName : null,
    });

    const appended = await WhatsAppStoreService.appendMessage(ctx.tenantId, conversation, {
      wamid: `sim_in_${crypto.randomBytes(6).toString("hex")}`,
      direction: "inbound",
      type: "text",
      body: text,
      status: "delivered",
    });

    await WhatsAppStoreService.emitInboundNotification(ctx.tenantId, appended.conversation, text);

    res.json({
      ok: true,
      conversation: appended.conversation,
      message: appended.message,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Nu s-a putut simula mesajul primit." });
  }
});

/**
 * GET /api/whatsapp/media/:convId/:fileName
 * Authenticated tenant-only endpoint to serve private WhatsApp chat attachments safely.
 */
whatsappTenantRouter.get("/media/:convId/:fileName", async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantContext!.tenantId;
    const convId = String(req.params.convId || "");
    const fileName = String(req.params.fileName || "");
    if (!SAFE_SEGMENT_REGEX.test(convId) || !SAFE_SEGMENT_REGEX.test(fileName)) {
      res.status(400).json({ error: "Parametri fișier invalizi." });
      return;
    }

    const objectKey = CloudStorageService.buildTenantObjectKey({
      tenantId,
      entityType: "documents",
      entityId: `whatsapp_${convId}`,
      fileName,
    });
    const downloaded = await CloudStorageService.downloadObject({
      objectKey,
      tenantId,
    });

    res.setHeader("Content-Type", downloaded.metadata?.mimeType || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(downloaded.buffer);
  } catch {
    res.status(404).json({ error: "Fișierul atașat nu a fost găsit." });
  }
});
