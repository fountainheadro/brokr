import crypto from "crypto";
import {
  DEFAULT_WHATSAPP_API_VERSION,
  type WhatsAppAgencyConfig,
  type WhatsAppRuntimeEnvStatus,
  type WhatsAppTemplate,
} from "../../src/core/whatsapp/typ_whatsapp";
import { toMetaPhoneDigits } from "../../src/core/whatsapp/utl_whatsapp-phone";

const ALLOWED_META_MEDIA_HOSTS = new Set([
  "graph.facebook.com",
  "lookaside.fbsbx.com",
  "scontent.whatsapp.net",
]);

const MAX_META_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB hard cap

export function getWhatsAppRuntimeEnvStatus(config?: WhatsAppAgencyConfig): WhatsAppRuntimeEnvStatus {
  const hasAccessToken = Boolean((process.env.WHATSAPP_ACCESS_TOKEN || "").trim());
  const hasAppSecret = Boolean((process.env.WHATSAPP_APP_SECRET || "").trim());
  const hasVerifyToken = Boolean((process.env.WHATSAPP_VERIFY_TOKEN || "").trim());
  const envPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  const effectivePhoneNumberId = (config?.phoneNumberId || envPhoneNumberId).trim();

  const isLive = hasAccessToken && Boolean(effectivePhoneNumberId);

  return {
    hasAccessToken,
    hasAppSecret,
    hasVerifyToken,
    hasEnvPhoneNumberId: Boolean(envPhoneNumberId),
    webhookPath: "/api/whatsapp/webhook",
    mode: isLive ? "live_meta" : "sandbox_ready",
  };
}

/**
 * Verifies Meta's `X-Hub-Signature-256: sha256=<hex>` header against the raw request buffer
 * using constant-time comparison to prevent timing attacks.
 */
export function verifyMetaWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): { valid: boolean; reason?: string } {
  const secret = String(appSecret || "").trim();
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return { valid: false, reason: "WHATSAPP_APP_SECRET is not configured in production." };
    }
    return { valid: true };
  }

  const sig = String(signatureHeader || "").trim();
  if (!sig || !sig.startsWith("sha256=")) {
    return { valid: false, reason: "Missing or malformed X-Hub-Signature-256 header." };
  }

  const payloadBuf =
    Buffer.isBuffer(rawBody)
      ? rawBody
      : Buffer.from(typeof rawBody === "string" ? rawBody : "", "utf8");

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(payloadBuf)
    .digest("hex");

  const providedHex = sig.slice("sha256=".length);
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(providedHex, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: "Invalid webhook HMAC signature length." };
  }

  const match = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return match ? { valid: true } : { valid: false, reason: "Invalid webhook HMAC signature." };
}

export interface MetaSendResult {
  mode: "live_meta" | "sandbox_ready";
  wamid: string | null;
  status: "sent" | "failed";
  errorMessage?: string;
}

async function postToMetaMessagesEndpoint(
  config: WhatsAppAgencyConfig,
  payload: Record<string, any>
): Promise<MetaSendResult> {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || "").trim();
  const phoneNumberId = (
    config.phoneNumberId ||
    process.env.WHATSAPP_PHONE_NUMBER_ID ||
    ""
  ).trim();
  const apiVersion = (
    config.apiVersion ||
    process.env.WHATSAPP_API_VERSION ||
    DEFAULT_WHATSAPP_API_VERSION
  ).trim();

  if (!accessToken || !phoneNumberId) {
    return {
      mode: "sandbox_ready",
      wamid: `sandbox_${crypto.randomBytes(8).toString("hex")}`,
      status: "sent",
    };
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        ...payload,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg =
        data?.error?.error_user_msg ||
        data?.error?.message ||
        `Meta WhatsApp API error (HTTP ${res.status})`;
      return {
        mode: "live_meta",
        wamid: null,
        status: "failed",
        errorMessage: String(errMsg).slice(0, 400),
      };
    }

    const wamid = Array.isArray(data?.messages) ? String(data.messages[0]?.id || "") : "";
    return {
      mode: "live_meta",
      wamid: wamid || null,
      status: "sent",
    };
  } catch (err: any) {
    return {
      mode: "live_meta",
      wamid: null,
      status: "failed",
      errorMessage: String(err?.message || "Eroare de rețea către WhatsApp Cloud API").slice(0, 400),
    };
  }
}

export async function sendMetaTextMessage(
  config: WhatsAppAgencyConfig,
  toPhoneE164: string,
  body: string
): Promise<MetaSendResult> {
  const toDigits = toMetaPhoneDigits(toPhoneE164);
  if (!toDigits) {
    return { mode: "sandbox_ready", wamid: null, status: "failed", errorMessage: "Număr invalid." };
  }
  return postToMetaMessagesEndpoint(config, {
    to: toDigits,
    type: "text",
    text: {
      preview_url: true,
      body,
    },
  });
}

export async function sendMetaTemplateMessage(
  config: WhatsAppAgencyConfig,
  toPhoneE164: string,
  templateName: string,
  languageCode: string,
  params: string[]
): Promise<MetaSendResult> {
  const toDigits = toMetaPhoneDigits(toPhoneE164);
  if (!toDigits) {
    return { mode: "sandbox_ready", wamid: null, status: "failed", errorMessage: "Număr invalid." };
  }
  const components =
    params.length > 0
      ? [
          {
            type: "body",
            parameters: params.map((p) => ({ type: "text", text: String(p || "-") })),
          },
        ]
      : undefined;

  return postToMetaMessagesEndpoint(config, {
    to: toDigits,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode || "ro" },
      ...(components ? { components } : {}),
    },
  });
}

export async function sendMetaMediaMessage(
  config: WhatsAppAgencyConfig,
  toPhoneE164: string,
  mediaType: "image" | "document",
  publicOrSignedUrl: string,
  caption?: string,
  fileName?: string
): Promise<MetaSendResult> {
  const toDigits = toMetaPhoneDigits(toPhoneE164);
  if (!toDigits) {
    return { mode: "sandbox_ready", wamid: null, status: "failed", errorMessage: "Număr invalid." };
  }
  const mediaPayload: Record<string, any> = {
    link: publicOrSignedUrl,
  };
  if (caption) mediaPayload.caption = caption.slice(0, 1024);
  if (mediaType === "document" && fileName) {
    mediaPayload.filename = fileName.slice(0, 200);
  }
  return postToMetaMessagesEndpoint(config, {
    to: toDigits,
    type: mediaType,
    [mediaType]: mediaPayload,
  });
}

/**
 * Fetches approved message templates from the WhatsApp Business Account (WABA).
 */
export async function fetchMetaApprovedTemplates(
  config: WhatsAppAgencyConfig
): Promise<{ source: "meta_live" | "defaults"; templates: WhatsAppTemplate[]; message?: string }> {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || "").trim();
  const wabaId = (config.wabaId || process.env.WHATSAPP_WABA_ID || "").trim();
  const apiVersion = (
    config.apiVersion ||
    process.env.WHATSAPP_API_VERSION ||
    DEFAULT_WHATSAPP_API_VERSION
  ).trim();

  if (!accessToken || !wabaId) {
    return {
      source: "defaults",
      templates: config.templates,
      message:
        "Credențialele Meta (WHATSAPP_ACCESS_TOKEN + WABA ID) nu sunt încă configurate (Faza 1). Se folosesc șabloanele implicite brokr.",
    };
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(wabaId)}/message_templates?limit=50`;
  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Meta Templates API error (${res.status})`);
  }

  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  const mapped: WhatsAppTemplate[] = rows
    .filter((row) => typeof row?.name === "string")
    .map((row, idx) => {
      const bodyComp = Array.isArray(row.components)
        ? row.components.find((c: any) => c?.type === "BODY")
        : null;
      const bodyText = String(bodyComp?.text || "").trim();
      const placeholderMatches = bodyText.match(/\{\{\d+\}\}/g) || [];
      const uniqueCount = new Set(placeholderMatches).size;
      const variables = Array.from({ length: uniqueCount }, (_, i) => `Parametru ${i + 1}`);
      return {
        id: `meta_${String(row.id || idx).replace(/[^a-zA-Z0-9_-]/g, "")}`,
        name: String(row.name),
        label: String(row.name).replace(/_/g, " "),
        language: String(row.language || "ro"),
        category:
          row.category === "MARKETING" || row.category === "AUTHENTICATION"
            ? row.category
            : "UTILITY",
        status:
          row.status === "PENDING" || row.status === "REJECTED" ? row.status : "APPROVED",
        bodyText: bodyText || "(Fără conținut text)",
        variables,
      };
    });

  return {
    source: "meta_live",
    templates: mapped.length > 0 ? mapped : config.templates,
  };
}

/**
 * SSRF-hardened Meta Media API downloader: strictly allowlists official Meta hosts,
 * enforces 10 MB cap, and returns raw buffer + MIME type for tenant Cloud Storage persistence.
 */
export async function downloadMetaMediaBuffer(
  config: WhatsAppAgencyConfig,
  mediaId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || "").trim();
  if (!accessToken || !/^[a-zA-Z0-9_-]{3,128}$/.test(mediaId)) return null;

  const apiVersion = (
    config.apiVersion ||
    process.env.WHATSAPP_API_VERSION ||
    DEFAULT_WHATSAPP_API_VERSION
  ).trim();

  const metaRes = await fetch(
    `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(mediaId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) return null;
  const metaJson: any = await metaRes.json().catch(() => ({}));
  const mediaUrl = typeof metaJson?.url === "string" ? metaJson.url : "";
  if (!mediaUrl) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(mediaUrl);
  } catch {
    return null;
  }

  const hostAllowed =
    parsedUrl.protocol === "https:" &&
    (ALLOWED_META_MEDIA_HOSTS.has(parsedUrl.hostname) ||
      parsedUrl.hostname.endsWith(".fbsbx.com") ||
      parsedUrl.hostname.endsWith(".whatsapp.net"));

  if (!hostAllowed) {
    console.warn("[WhatsAppCloudApi] Blocked disallowed media host:", parsedUrl.hostname);
    return null;
  }

  const fileRes = await fetch(parsedUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!fileRes.ok) return null;

  const contentLength = Number(fileRes.headers.get("content-length") || 0);
  if (contentLength > MAX_META_MEDIA_BYTES) return null;

  const arrayBuf = await fileRes.arrayBuffer();
  if (arrayBuf.byteLength > MAX_META_MEDIA_BYTES) return null;

  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: String(metaJson?.mime_type || fileRes.headers.get("content-type") || "application/octet-stream"),
  };
}
