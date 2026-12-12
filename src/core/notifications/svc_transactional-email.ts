import crypto from "crypto";
import axios from "axios";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { logger } from "../logger/logger";

const COL_TRANSACTIONAL_EMAILS = "transactional_emails";

export type TransactionalEmailCategory =
  | "signup_submitted"
  | "signup_approved"
  | "signup_rejected"
  | "trial_expiring_soon"
  | "trial_expired_grace_started"
  | "payment_succeeded"
  | "payment_failed"
  | "account_suspended"
  | "invoice_issued"
  | "subscription_cancelled"
  | "subscription_reactivated"
  | "diagnostic_test";

export type EmailProviderType = "mock" | "resend";

export interface TransactionalEmailRecord {
  id: string;
  tenantId: string | null;
  category: TransactionalEmailCategory;
  to: string;
  subject: string;
  previewText: string;
  provider: EmailProviderType;
  status: "sent" | "simulated" | "failed";
  providerMessageId: string | null;
  errorMessage: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface SendTransactionalEmailInput {
  tenantId?: string | null;
  category: TransactionalEmailCategory;
  to: string;
  subject: string;
  headline: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHref(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

function renderEmailHtml(input: SendTransactionalEmailInput): string {
  const safeHeadline = escapeHtml(input.headline);
  const safeLines = input.bodyLines
    .filter((l) => typeof l === "string" && l.trim().length > 0)
    .map(
      (line) =>
        `<p style="margin:0 0 12px 0;color:#334155;font-size:14px;line-height:1.6;">${escapeHtml(line)}</p>`
    )
    .join("");
  const safeUrl = sanitizeHref(input.ctaUrl);
  const ctaBlock =
    safeUrl && input.ctaLabel
      ? `<div style="margin:24px 0 8px 0;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:11px 20px;background:#051D35;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;">${escapeHtml(input.ctaLabel)}</a></div>`
      : "";

  return `<!DOCTYPE html>
<html lang="ro">
<head><meta charset="UTF-8"><title>${escapeHtml(input.subject)}</title></head>
<body style="margin:0;padding:24px;background:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
    <div style="background:#051D35;padding:18px 24px;">
      <span style="color:#FFFFFF;font-size:18px;font-weight:700;letter-spacing:-0.02em;">brokr<span style="color:#BE9662;">.</span></span>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 14px 0;color:#051D35;font-size:18px;line-height:1.3;">${safeHeadline}</h1>
      ${safeLines}
      ${ctaBlock}
    </div>
    <div style="padding:14px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;color:#64748B;font-size:11px;">
      Acest mesaj a fost generat automat de platforma brokr.
    </div>
  </div>
</body>
</html>`;
}

export class TransactionalEmailService {
  public static getProviderStatus(): {
    activeProvider: EmailProviderType;
    resendConfigured: boolean;
    fromAddress: string;
    isDevelopmentMode: boolean;
  } {
    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    const fromAddress = (process.env.EMAIL_FROM || "brokr. <noreply@brokr.ro>").trim();
    const resendConfigured = Boolean(apiKey);
    return {
      activeProvider: resendConfigured ? "resend" : "mock",
      resendConfigured,
      fromAddress,
      isDevelopmentMode: !resendConfigured,
    };
  }

  public static async sendAsync(input: SendTransactionalEmailInput): Promise<TransactionalEmailRecord> {
    const to = String(input.to || "").trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const id = `eml_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const previewText = input.bodyLines.join(" ").slice(0, 240);
    const providerInfo = this.getProviderStatus();

    let status: TransactionalEmailRecord["status"] = "simulated";
    let providerMessageId: string | null = null;
    let errorMessage: string | null = null;

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      status = "failed";
      errorMessage = "Adresă email destinatar invalidă.";
    } else if (providerInfo.resendConfigured && process.env.NODE_ENV !== "test") {
      try {
        const html = renderEmailHtml(input);
        const text = [input.headline, "", ...input.bodyLines, input.ctaUrl ? `\n${input.ctaUrl}` : ""]
          .join("\n")
          .trim();

        const response = await axios.post(
          "https://api.resend.com/emails",
          {
            from: providerInfo.fromAddress,
            to: [to],
            subject: input.subject,
            html,
            text,
          },
          {
            headers: {
              Authorization: `Bearer ${(process.env.RESEND_API_KEY || "").trim()}`,
              "Content-Type": "application/json",
            },
            timeout: 10_000,
          }
        );

        status = "sent";
        providerMessageId = typeof response.data?.id === "string" ? response.data.id : `rsnd_${Date.now()}`;
      } catch (err: any) {
        status = "failed";
        errorMessage =
          err?.response?.data?.message || err?.message || "Eroare la trimiterea email-ului prin Resend.";
        logger.warn("Transactional email send failed", {
          category: input.category,
          tenantId: input.tenantId || null,
          error: errorMessage,
        });
      }
    } else {
      status = "simulated";
      providerMessageId = `mock_eml_${crypto.randomBytes(6).toString("hex")}`;
    }

    const record: TransactionalEmailRecord = {
      id,
      tenantId: input.tenantId ?? null,
      category: input.category,
      to,
      subject: input.subject.slice(0, 200),
      previewText,
      provider: providerInfo.activeProvider,
      status,
      providerMessageId,
      errorMessage,
      metadata: input.metadata,
      createdAt: nowIso,
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(`${COL_TRANSACTIONAL_EMAILS}/${id}`, record);
        PersistentStoreService.setCacheOnly(COL_TRANSACTIONAL_EMAILS, id, record);
        return record;
      } catch {
        // Fallback to local cache when caller lacks platform write access
      }
    }

    PersistentStoreService.set(COL_TRANSACTIONAL_EMAILS, id, record);
    return record;
  }

  public static async listRecentAsync(limit = 50): Promise<TransactionalEmailRecord[]> {
    const capped = Math.min(200, Math.max(1, Math.round(limit)));
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteRunQueryAtPath<TransactionalEmailRecord>("", {
          from: [{ collectionId: COL_TRANSACTIONAL_EMAILS }],
          orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
          limit: capped,
        });
        for (const row of remote) {
          if (row.data?.id) {
            PersistentStoreService.setCacheOnly(COL_TRANSACTIONAL_EMAILS, row.data.id, row.data);
          }
        }
      } catch {
        // Use cached entries on query error
      }
    }
    return Object.values(
      PersistentStoreService.getAll<TransactionalEmailRecord>(COL_TRANSACTIONAL_EMAILS) || {}
    )
      .filter((item) => Boolean(item && item.id && item.to))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, capped);
  }
}
