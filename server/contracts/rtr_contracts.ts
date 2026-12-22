import { Router, Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import os from "os";
import axios from "axios";
import { requireTenantContext } from "../middleware/mw_tenant-context";
import { requireModule } from "../middleware/mw_entitlement";
import { createRateLimiter } from "../middleware/mw_rate-limiter";
import { PersistentStoreService } from "../../src/core/database/svc_persistent-store";
import { CrmTenantStoreService } from "../../src/core/crm/svc_crm-tenant-store";
import { invalidateTenantCountsCache } from "../crm/svc_crm-counts";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { TenantMembershipService } from "../../src/core/tenancy/svc_tenant-membership";
import { isFullAgencyAdminRole } from "../../src/core/tenancy/svc_rbac";
import { createErrorResponse, createSuccessResponse } from "../../src/core/api/api_response";
import { AppError } from "../../src/core/errors/app_error";
import { logger } from "../../src/core/logger/logger";
import { formatSignerNameWithId } from "./utl_signer-format";
import type { PdfAuditSignerEntry } from "./pdfBuilder";
import { PdfWorkerService } from "../workers/svc_pdf-worker";
import {
  applyBracketPlaceholders,
  deriveSignerNameFromFieldValues,
  extractVariablesFromBlocks,
  getRequestedDataFieldsForSigner,
  type ContractBlock,
  type ContractBlockRun,
  type ContractCreatorAudit,
  type ContractPersonType,
  type ContractSignatureField,
  type ContractSigner,
  type ContractSignerMode,
  type GeneratedContract,
  type GeneratedContractStatus,
  type PublicSigningSession,
  type SignerSlotIndex,
} from "../../src/types/contracts";

import {
  formatContactCode,
  formatStaffCode,
  normalizeContactCode,
  normalizeStaffCode,
} from "../../src/utils/entityIdFormat";
import {
  buildContractSignedNotificationContent,
  buildContractViewedNotificationContent,
} from "../../src/core/notifications/cfg_notifications";

const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{32,128}$/;
const MAX_DOCX_BASE64_BYTES = 11 * 1024 * 1024; // ~8MB binary
const MAX_SIGNATURE_DATA_URL_LEN = 420_000;

const notifiedContractSignatures = new Set<string>();
const notifiedContractViews = new Set<string>();

async function resolveContractNotificationRecipients(params: {
  tenantId: string;
  creatorUid?: string;
  agentName?: string;
  actorUserId?: string;
}): Promise<Set<string>> {
  const recipientUids = new Set<string>();
  if (params.creatorUid && params.creatorUid.trim()) {
    recipientUids.add(params.creatorUid.trim());
  }

  const agentNameNorm = String(params.agentName || "").trim().toLowerCase();
  if (agentNameNorm) {
    const staff = await CrmTenantStoreService.list(params.tenantId, "staff").catch(() => []);
    for (const s of staff) {
      const sName = String((s as any)?.name || "").trim().toLowerCase();
      const sUid = typeof (s as any)?.userId === "string" ? (s as any).userId.trim() : "";
      if (sUid && sName && sName === agentNameNorm) {
        recipientUids.add(sUid);
      }
    }
  }

  if (recipientUids.size === 0) {
    const members = await TenantMembershipService.listTenantMembersAsync(params.tenantId).catch(
      () => []
    );
    for (const m of members) {
      if (m.status === "active" && m.userId && isFullAgencyAdminRole(m.role)) {
        recipientUids.add(m.userId);
      }
    }
  }

  if (recipientUids.size === 0 && params.actorUserId && params.actorUserId.trim()) {
    recipientUids.add(params.actorUserId.trim());
  }

  return recipientUids;
}

async function emitContractViewedNotification(params: {
  tenantId: string;
  contractId: string;
  contractCode: string;
  signerIndex: number;
  signerName: string;
  signerCode?: string;
  creatorUid?: string;
  agentName?: string;
}): Promise<boolean> {
  const dedupeKey = `doc_viewed__${params.tenantId}__${params.contractId}__s${params.signerIndex}`;
  if (notifiedContractViews.has(dedupeKey)) {
    return true;
  }

  try {
    const recipientUids = await resolveContractNotificationRecipients({
      tenantId: params.tenantId,
      creatorUid: params.creatorUid,
      agentName: params.agentName,
    });
    if (recipientUids.size === 0) return false;

    const content = buildContractViewedNotificationContent({
      contractCode: params.contractCode || params.contractId,
      signerName: params.signerName || `Semnatar ${params.signerIndex}`,
      signerCode: params.signerCode,
    });

    let wroteAny = false;
    for (const uid of recipientUids) {
      try {
        await CrmTenantStoreService.create(
          params.tenantId,
          "notifications",
          {
            title: content.title,
            message: content.message,
            type: content.category,
            subtype: content.subtype,
            targetType: "document",
            entityId: params.contractId,
            contractId: params.contractId,
            read: false,
            userId: uid,
            dedupeKey,
          },
          "system-contract-view"
        );
        wroteAny = true;
      } catch {
        // ignore individual write failures
      }
    }

    if (wroteAny) {
      if (notifiedContractViews.size >= 2000) {
        const first = notifiedContractViews.values().next().value;
        if (first) notifiedContractViews.delete(first);
      }
      notifiedContractViews.add(dedupeKey);
    }
    return wroteAny;
  } catch {
    return false;
  }
}

async function emitContractSignedNotification(params: {
  tenantId: string;
  contractId: string;
  contractCode: string;
  templateName: string;
  signerIndex: number;
  signerName: string;
  signerLabel: string;
  signerCode?: string;
  overallStatus: GeneratedContractStatus | string;
  creatorUid?: string;
  agentName?: string;
  actorUserId?: string;
}): Promise<boolean> {
  const dedupeKey = `doc_signed__${params.tenantId}__${params.contractId}__s${params.signerIndex}`;
  if (notifiedContractSignatures.has(dedupeKey)) {
    return true;
  }

  try {
    const recipientUids = await resolveContractNotificationRecipients({
      tenantId: params.tenantId,
      creatorUid: params.creatorUid,
      agentName: params.agentName,
      actorUserId: params.actorUserId,
    });
    if (recipientUids.size === 0) {
      return false;
    }

    const signerDisplay = params.signerName || params.signerLabel || `Semnatar ${params.signerIndex}`;
    const content = buildContractSignedNotificationContent({
      contractCode: params.contractCode || params.contractId,
      signerName: signerDisplay,
      signerCode: params.signerCode,
    });

    let wroteAny = false;
    for (const uid of recipientUids) {
      try {
        await CrmTenantStoreService.create(
          params.tenantId,
          "notifications",
          {
            title: content.title,
            message: content.message,
            type: content.category,
            subtype: content.subtype,
            targetType: "document",
            entityId: params.contractId,
            contractId: params.contractId,
            read: false,
            userId: uid,
            dedupeKey,
          },
          params.actorUserId || "system-contract-sign"
        );
        wroteAny = true;
      } catch {
        // Ignore individual recipient write failure (e.g. Starter tier ADC 403)
      }
    }

    if (wroteAny) {
      if (notifiedContractSignatures.size >= 2000) {
        const first = notifiedContractSignatures.values().next().value;
        if (first) notifiedContractSignatures.delete(first);
      }
      notifiedContractSignatures.add(dedupeKey);
    }
    return wroteAny;
  } catch {
    return false;
  }
}

function normalizeStaffIdPattern(raw?: unknown): string {
  return normalizeStaffCode(raw);
}

function normalizeContactIdPattern(raw?: unknown): string {
  return normalizeContactCode(raw);
}

function resolveStaffIdFromList(
  staffList: Array<Record<string, any>>,
  emailLower: string,
  nameLower: string
): string {
  const foundIdx = staffList.findIndex(
    (st) =>
      (emailLower && String(st.email || "").trim().toLowerCase() === emailLower) ||
      (nameLower && String(st.name || "").trim().toLowerCase() === nameLower)
  );
  if (foundIdx >= 0) {
    const st = staffList[foundIdx];
    return (
      normalizeStaffIdPattern(st.staffId) ||
      normalizeStaffIdPattern(st.personalId) ||
      formatStaffCode(foundIdx + 1)
    );
  }
  return "";
}

async function ensureContactForClientSigner(
  tenantId: string,
  params: {
    signerIndex: SignerSlotIndex;
    personType?: ContractPersonType;
    fullName?: string;
    phone?: string;
    email?: string;
    submittedFieldValues?: Record<string, string>;
    agentName?: string;
    actorUserId?: string;
  }
): Promise<{ contactId: string; contactDisplayId: string } | null> {
  try {
    const idx = params.signerIndex;
    const vals = params.submittedFieldValues || {};
    const pick = (base: string) => String(vals[`${base}${idx}`] || "").trim();
    const isPj = params.personType === "juridica" || Boolean(pick("denumire"));

    const phone = String(params.phone || pick("telefon") || "").trim();
    const email = String(params.email || pick("email") || "").trim();
    const companyName = pick("denumire");
    const lastName = isPj
      ? companyName || String(params.fullName || "").trim()
      : pick("name") || String(params.fullName || "").trim().split(/\s+/)[0] || "";
    const firstName = isPj
      ? ""
      : pick("prenume") || String(params.fullName || "").trim().split(/\s+/).slice(1).join(" ") || "";

    if (!lastName && !firstName && !phone) return null;

    const contacts = (await CrmTenantStoreService.list(tenantId, "contacts")) as Array<Record<string, any>>;
    const phoneDigits = phone.replace(/\D+/g, "");
    const emailLower = email.toLowerCase();

    const matchedIdx = contacts.findIndex((c) => {
      if (phoneDigits.length >= 9) {
        const cDigits = String(c.phone || c.companyDetails?.telefonCompanie || "").replace(/\D+/g, "");
        if (cDigits && cDigits === phoneDigits) return true;
      }
      if (emailLower) {
        const cEmail = String(c.email || c.companyDetails?.emailCompanie || "").trim().toLowerCase();
        if (cEmail && cEmail === emailLower) return true;
      }
      return false;
    });

    if (matchedIdx >= 0) {
      const existing = contacts[matchedIdx];
      const existingCode =
        normalizeContactIdPattern(existing.contactId) || formatContactCode(matchedIdx + 1);
      return {
        contactId: String(existing.id || ""),
        contactDisplayId: existingCode,
      };
    }

    const created = (await CrmTenantStoreService.create(tenantId, "contacts", {
      personType: isPj ? "juridica" : "fizica",
      firstName: firstName || (isPj ? companyName : ""),
      lastName: lastName || firstName || "Contact",
      type: "Buyer",
      phone,
      email,
      company: isPj ? companyName : "",
      source: "Contract",
      responsible: params.agentName || "",
      status: "Noi",
      addedDate: new Date().toLocaleDateString("ro-RO"),
      propertyId: "",
      ...(isPj
        ? {
            companyDetails: {
              denumireSocietate: companyName || lastName,
              cuiCif: pick("cif"),
              nrRegCom: pick("nr_reg_com"),
              euid: pick("euid"),
              tipSocietate: "",
              taraInregistrare: "România",
              telefonCompanie: phone,
              emailCompanie: email,
              website: "",
              dataInfiintarii: "",
              codCaenPrincipal: "",
            },
            fiscalBanking: {
              platitorTva: "",
              codTva: "",
              banca: "",
              iban: pick("iban"),
            },
          }
        : {
            identityCard: {
              nume: lastName,
              prenume: firstName,
              cnp: pick("cnp"),
              tipDocument: pick("tip_document") || "CI",
              serieCi: pick("serie"),
              numarCi: pick("numar_document"),
              dataEmiterii: pick("data_emiterii"),
              dataExpirarii: pick("data_expirarii"),
              emitent: pick("emitent"),
              cetatenie: pick("cetatenie"),
              dataNasterii: pick("data_nasterii"),
              loculNasterii: pick("locul_nasterii"),
            },
            address: {
              strada: pick("rezidenta") || pick("strada"),
              numar: pick("numar_strada"),
              bloc: pick("bloc"),
              scara: pick("scara"),
              etaj: pick("etaj"),
              apartament: pick("apartament"),
              localitate: pick("localitate"),
              judetSector: pick("judet"),
              codPostal: pick("cod_postal"),
              tara: pick("tara") || "România",
            },
          }),
    }, params.actorUserId || "system-contract-signer")) as Record<string, any>;

    const assignedCode =
      normalizeContactIdPattern(created?.contactId) || String(created?.contactId || "").trim();
    if (!assignedCode) return null;
    return {
      contactId: String(created?.id || ""),
      contactDisplayId: assignedCode,
    };
  } catch {
    return null;
  }
}

// In-memory + tmp disk mirror so public signing stays resilient across preview/dev restarts
const localSessionMap = new Map<string, PublicSigningSession>();
const SESSION_CACHE_FILE = path.join(os.tmpdir(), "brokr-public-contract-signings.json");

function loadLocalSessionCache() {
  try {
    if (fs.existsSync(SESSION_CACHE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SESSION_CACHE_FILE, "utf8"));
      if (raw && typeof raw === "object") {
        for (const [k, v] of Object.entries(raw)) {
          if (v && typeof v === "object") {
            localSessionMap.set(k, v as PublicSigningSession);
          }
        }
      }
    }
  } catch {
    // Ignore cache read errors
  }
}

function saveLocalSessionCache() {
  try {
    const obj: Record<string, PublicSigningSession> = {};
    for (const [k, v] of localSessionMap.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(SESSION_CACHE_FILE, JSON.stringify(obj), "utf8");
  } catch {
    // Non-fatal
  }
}

loadLocalSessionCache();

function formatBucharestDateTime(date: Date, includeSeconds = false): string {
  try {
    const parts = new Intl.DateTimeFormat("ro-RO", {
      timeZone: "Europe/Bucharest",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      ...(includeSeconds ? { second: "2-digit" } : {}),
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
    return includeSeconds
      ? `${get("day")}.${get("month")}.${get("year")} ${get("hour")}:${get("minute")}:${get("second")}`
      : `${get("day")}.${get("month")}.${get("year")} ${get("hour")}:${get("minute")}`;
  } catch {
    const pad = (n: number) => String(n).padStart(2, "0");
    const base = `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}`;
    return includeSeconds ? `${base}:${pad(date.getSeconds())}` : base;
  }
}

function parseUserAgentSummary(ua: string): string {
  const s = String(ua || "");
  if (!s) return "Necunoscut";
  let browser = "Browser";
  if (/Edg\//i.test(s)) browser = "Microsoft Edge";
  else if (/OPR\//i.test(s) || /Opera/i.test(s)) browser = "Opera";
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = "Google Chrome";
  else if (/Firefox\//i.test(s)) browser = "Mozilla Firefox";
  else if (/Safari\//i.test(s) && !/Chrome/i.test(s)) browser = "Safari";

  let osLabel = "OS Necunoscut";
  if (/Windows NT 10/i.test(s)) osLabel = "Windows 10/11";
  else if (/Windows/i.test(s)) osLabel = "Windows";
  else if (/Mac OS X/i.test(s)) osLabel = "macOS";
  else if (/Android/i.test(s)) osLabel = "Android";
  else if (/iPhone|iPad|iPod/i.test(s)) osLabel = "iOS";
  else if (/Linux/i.test(s)) osLabel = "Linux";

  return `${browser} / ${osLabel}`;
}

function sanitizeCreatorAudit(raw: unknown): ContractCreatorAudit | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const pick = (key: string, maxLen: number): string | undefined => {
    const v = r[key];
    if (typeof v !== "string") return undefined;
    const clean = v.trim().slice(0, maxLen);
    return clean || undefined;
  };
  const out: ContractCreatorAudit = {
    creatorUid: pick("creatorUid", 128),
    creatorName: pick("creatorName", 200),
    creatorEmail: pick("creatorEmail", 200),
    creatorPhone: pick("creatorPhone", 64),
    creatorRole: pick("creatorRole", 64),
    agencyName: pick("agencyName", 200),
    templateCode: pick("templateCode", 64),
    templateName: pick("templateName", 300),
    createdAt: pick("createdAt", 64),
    createdAtUtc: pick("createdAtUtc", 64),
    ipAddress: pick("ipAddress", 120),
    userAgent: pick("userAgent", 480),
    platform: pick("platform", 120),
    systemHost: pick("systemHost", 200),
  };
  return Object.values(out).some(Boolean) ? out : undefined;
}

function extractClientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 120);
  }
  if (Array.isArray(xff) && xff.length > 0 && xff[0]) {
    return String(xff[0]).split(",")[0].trim().slice(0, 120);
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim().slice(0, 120);
  }
  const remote = req.socket?.remoteAddress || req.ip || "unknown";
  return String(remote).replace(/^::ffff:/, "").slice(0, 120);
}

// --- Minimal Firestore REST value codec for unauthenticated public_contract_signings single-doc ops ---
function encodeFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map(encodeFirestoreValue),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return null;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return String(val.stringValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("arrayValue" in val) {
    const values = val.arrayValue?.values;
    return Array.isArray(values) ? values.map(decodeFirestoreValue) : [];
  }
  if ("mapValue" in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDoc(doc: any): Record<string, any> | null {
  if (!doc || !doc.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function getPublicSigningRestUrl(token: string): string {
  const { projectId, databaseId } = PersistentStoreService.getFirebaseTarget();
  const dbEnc = encodeURIComponent(databaseId || "(default)");
  const tokEnc = encodeURIComponent(token);
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${dbEnc}/documents/public_contract_signings/${tokEnc}`;
}

async function readPublicSigningSession(token: string): Promise<PublicSigningSession | null> {
  const localCached = localSessionMap.get(token) || null;

  // 1. Direct Firestore REST single-doc GET (with request bearer token if authenticated, or public rule access)
  try {
    const reqAuth = PersistentStoreService.getRequestAuth();
    const headers: Record<string, string> = {};
    if (reqAuth?.bearerToken) {
      headers.Authorization = `Bearer ${reqAuth.bearerToken}`;
    } else if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      const gcpToken = await PersistentStoreService.getGoogleAccessToken().catch(() => null);
      if (gcpToken) headers.Authorization = `Bearer ${gcpToken}`;
    }
    const resp = await axios.get(getPublicSigningRestUrl(token), { headers, timeout: 6000 });
    const decoded = decodeFirestoreDoc(resp.data) as PublicSigningSession | null;
    if (decoded && decoded.token === token) {
      // NEVER downgrade a locally known signed session back to pending if Firestore lagged or rejected an unauth PATCH
      if (localCached?.status === "signed" && decoded.status !== "signed") {
        return localCached;
      }
      localSessionMap.set(token, decoded);
      saveLocalSessionCache();
      return decoded;
    }
  } catch {
    // Fallback to local mirror cache
  }

  return localCached;
}

const PUBLIC_SIGN_PATCH_KEYS: ReadonlyArray<keyof PublicSigningSession> = [
  "status",
  "acceptedTerms",
  "signatureDataUrl",
  "signedAt",
  "signedAtUtc",
  "ipAddress",
  "userAgent",
  "documentHash",
  "shortHash",
  "allSignersSummary",
  "submittedFieldValues",
  "signerName",
  "contactDisplayId",
  "updatedAt",
];

async function writePublicSigningSession(
  token: string,
  session: PublicSigningSession,
  mode: "create" | "public_sign" | "auth_update"
): Promise<void> {
  localSessionMap.set(token, session);
  saveLocalSessionCache();

  // 1. Authenticated create / auth_update (or server ADC): write full document via PersistentStoreService
  if (mode !== "public_sign" && PersistentStoreService.isRemoteFirestoreConfigured()) {
    try {
      await PersistentStoreService.setAsync("public_contract_signings", token, session as any);
      return;
    } catch {
      // Fall through
    }
  }

  // 2. Unauthenticated public_sign transition: PATCH ONLY the allowed transition fields via explicit updateMask
  // so immutable fields (renderedBlocks, signatureFields, pageCount, etc.) remain untouched in Firestore rules.
  if (mode === "public_sign") {
    try {
      const fields: Record<string, any> = {};
      const fieldPaths: string[] = [];
      for (const key of PUBLIC_SIGN_PATCH_KEYS) {
        const val = session[key];
        if (val !== undefined) {
          fields[key] = encodeFirestoreValue(val);
          fieldPaths.push(String(key));
        }
      }
      const maskQuery = fieldPaths
        .map((fp) => `updateMask.fieldPaths=${encodeURIComponent(fp)}`)
        .join("&");
      const patchUrl = `${getPublicSigningRestUrl(token)}?${maskQuery}`;
      await axios.patch(patchUrl, { fields }, { timeout: 8000 });
    } catch (err: any) {
      // Local mirror cache still holds the signed session so authenticated sync-statuses reconciles immediately
      console.warn(
        "[Contracts] Direct Firestore REST patch for public_contract_signings failed:",
        err?.response?.data?.error?.message || err?.message
      );
    }
  }
}

function validateSignatureFieldArray(raw: unknown): ContractSignatureField[] {
  if (!Array.isArray(raw)) return [];
  const out: ContractSignatureField[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const f = item as any;
    const signerIndex = Math.max(1, Math.min(5, Math.round(Number(f.signerIndex) || 1))) as SignerSlotIndex;
    out.push({
      id: String(f.id || `sig-${signerIndex}-${out.length + 1}`).slice(0, 64),
      signerIndex,
      label: String(f.label || `Semnatar ${signerIndex}`).trim().slice(0, 100),
      pageNumber: Math.max(1, Math.min(50, Math.round(Number(f.pageNumber) || 1))),
      xPct: Math.max(0, Math.min(0.95, Number(f.xPct) || 0.1)),
      yPct: Math.max(0, Math.min(0.95, Number(f.yPct) || 0.75)),
      widthPct: Math.max(0.08, Math.min(0.8, Number(f.widthPct) || 0.28)),
      heightPct: Math.max(0.03, Math.min(0.3, Number(f.heightPct) || 0.08)),
    });
  }
  return out;
}

function sanitizeRunsArray(raw: unknown): ContractBlockRun[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const runs = raw
    .slice(0, 600)
    .filter((r: any) => r && typeof r === "object")
    .map((r: any) => ({
      text: String(r.text || "").slice(0, 24000),
      ...(r.bold ? { bold: true } : {}),
      ...(r.italic ? { italic: true } : {}),
      ...(r.underline ? { underline: true } : {}),
    }));
  return runs.length > 0 ? runs : undefined;
}

function validateBlocksArray(raw: unknown): ContractBlock[] {
  if (!Array.isArray(raw)) return [];
  const allowedTypes = new Set(["heading1", "heading2", "paragraph", "listItem", "table"]);
  return raw
    .slice(0, 1200)
    .filter((b) => b && typeof b === "object")
    .map((b: any) => {
      if (b.type === "table" && b.tableData && Array.isArray(b.tableData.rows)) {
        const rows = b.tableData.rows
          .slice(0, 60)
          .filter((row: any) => row && typeof row === "object" && Array.isArray(row.cells))
          .map((row: any) => ({
            cells: row.cells.slice(0, 10).map((cell: any) => {
              const cellRuns = sanitizeRunsArray(cell?.runs);
              return {
                text: String(cell?.text || "").slice(0, 24000),
                align: cell?.align === "center" || cell?.align === "right" ? cell.align : ("left" as const),
                ...(cellRuns ? { runs: cellRuns } : {}),
              };
            }),
          }))
          .filter((row: { cells: any[] }) => row.cells.length > 0);

        const combinedText = rows
          .map((r: { cells: Array<{ text: string }> }) => r.cells.map((c) => c.text).join(" | "))
          .join("\n")
          .slice(0, 60000);

        return {
          type: "table" as const,
          text: combinedText,
          align: "left" as const,
          tableData: {
            bordered: Boolean(b.tableData.bordered),
            rows,
          },
        };
      }

      const runs = sanitizeRunsArray(b.runs);
      return {
        type: allowedTypes.has(b.type) && b.type !== "table" ? b.type : "paragraph",
        text: String(b.text || "").slice(0, 12000),
        align: b.align === "center" || b.align === "right" ? b.align : "left",
        ...(runs ? { runs } : {}),
      };
    });
}

function sanitizeFieldValuesMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 80);
  for (const [k, v] of entries) {
    const cleanKey = String(k || "")
      .trim()
      .replace(/[^a-zA-Z0-9_]/g, "")
      .slice(0, 64);
    if (!cleanKey) continue;
    if (typeof v === "string") {
      const cleanVal = v.trim().slice(0, 300);
      if (cleanVal) {
        out[cleanKey] = cleanVal;
      }
    }
  }
  return out;
}

function isValidPngDataUrl(dataUrl: unknown): dataUrl is string {
  if (typeof dataUrl !== "string") return false;
  if (dataUrl.length < 64 || dataUrl.length > MAX_SIGNATURE_DATA_URL_LEN) return false;
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return false;
  const buf = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
  if (buf.length < 24) return false;
  return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

function computeContractStatusFromSigners(signers: Array<{ status?: string }>): GeneratedContractStatus {
  if (!signers || signers.length === 0) return "Trimis";
  const signedCount = signers.filter((s) => s.status === "signed").length;
  if (signedCount === 0) return "Trimis";
  if (signedCount >= signers.length) return "Semnat";
  return "Parțial semnat";
}

// ============================================================================
// 1. Authenticated Agency CRM Contracts Router (/api/contracts)
// ============================================================================
export const contractsAuthRouter = Router();
contractsAuthRouter.use(...requireTenantContext, requireModule("mod_documents"));

/**
 * POST /api/contracts/parse-docx
 * Safely parses an uploaded .docx file into structured ContractBlock[], detects {{variables}},
 * and returns a preview PDF (base64) + exact pageCount for visual signature placement.
 */
contractsAuthRouter.post("/parse-docx", async (req: Request, res: Response) => {
  try {
    const fileName = String(req.body?.fileName || "document.docx").trim();
    const fileBase64 = String(req.body?.fileBase64 || "").trim();
    const title = String(req.body?.title || fileName.replace(/\.docx$/i, "")).trim();
    const documentType = String(req.body?.documentType || "").trim();

    if (!fileName.toLowerCase().endsWith(".docx")) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Sunt acceptate exclusiv fișiere în format .docx."));
      return;
    }
    if (!fileBase64 || fileBase64.length > MAX_DOCX_BASE64_BYTES) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Fișierul .docx lipsește sau depășește limita de 8 MB."));
      return;
    }

    const cleanB64 = fileBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(cleanB64, "base64");
    const { blocks, pdf } = await PdfWorkerService.parseDocxAndBuildPreviewIsolated(
      req.tenantContext?.tenantId,
      {
        buffer,
        title: title || "Șablon contract",
        documentType,
        showSignaturePlaceholders: false,
      }
    );
    const detectedVariables = extractVariablesFromBlocks(blocks);

    res.json(
      createSuccessResponse({
        fileName,
        blocks,
        detectedVariables,
        pageCount: pdf.contentPageCount,
        pdfBase64: Buffer.from(pdf.pdfBytes).toString("base64"),
      })
    );
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(400)
      .json(createErrorResponse("VALIDATION_ERROR", err?.message || "Eroare la procesarea fișierului .docx."));
  }
});

/**
 * POST /api/contracts/render-pdf
 * Generates a live A4 PDF (base64) from template or generated contract blocks, signature fields,
 * embedded signatures, and optional electronic audit annex.
 */
contractsAuthRouter.post("/render-pdf", async (req: Request, res: Response) => {
  try {
    const blocks = validateBlocksArray(req.body?.blocks);
    const signatureFields = validateSignatureFieldArray(req.body?.signatureFields);
    const title = String(req.body?.title || "Contract").trim().slice(0, 300);
    const documentType = String(req.body?.documentType || "").trim().slice(0, 150);
    const documentCode = String(req.body?.documentCode || "").trim().slice(0, 64);
    const agencyName = String(req.body?.agencyName || "").trim().slice(0, 200);
    const showSignaturePlaceholders = Boolean(req.body?.showSignaturePlaceholders);
    const includeAuditAnnex = Boolean(req.body?.includeAuditAnnex);
    const rawSigners = Array.isArray(req.body?.signers) ? req.body.signers : [];
    const creatorAudit = sanitizeCreatorAudit(req.body?.creatorAudit);

    let signers = rawSigners.map((s: any) => {
      if (s?.isCurrentAgent) {
        const validStaff = normalizeStaffIdPattern(s.agentDisplayId);
        return {
          ...s,
          agentDisplayId: validStaff || undefined,
          contactDisplayId: undefined,
        };
      }
      const validContact = normalizeContactIdPattern(s?.contactDisplayId);
      return {
        ...s,
        ...(validContact ? { contactDisplayId: validContact } : {}),
      };
    });

    if (signers.some((s: any) => Boolean(s?.isCurrentAgent) && !normalizeStaffIdPattern(s?.agentDisplayId))) {
      try {
        const ctx = req.tenantContext;
        if (ctx?.tenantId) {
          const staffList = (await CrmTenantStoreService.list(ctx.tenantId, "staff")) as Array<Record<string, any>>;
          signers = signers.map((s: any) => {
            if (!s?.isCurrentAgent || normalizeStaffIdPattern(s?.agentDisplayId)) return s;
            const emailLower = String(s.email || creatorAudit?.creatorEmail || ctx.userEmail || "")
              .trim()
              .toLowerCase();
            const nameLower = String(s.fullName || creatorAudit?.creatorName || "")
              .trim()
              .toLowerCase();
            const resolvedId = resolveStaffIdFromList(staffList, emailLower, nameLower) || "S1";
            return { ...s, agentDisplayId: resolvedId };
          });
        }
      } catch {
        // Non-fatal fallback
      }
    }

    const auditSigners: PdfAuditSignerEntry[] = signers.map((s: any) => {
      const normalizedAgentId = s.isCurrentAgent ? normalizeStaffIdPattern(s.agentDisplayId) : "";
      const normalizedClientId = s.isCurrentAgent ? "" : normalizeContactIdPattern(s.contactDisplayId);
      return {
        signerIndex: Math.max(1, Math.min(5, Number(s.signerIndex) || 1)) as SignerSlotIndex,
        label: String(s.label || `Semnatar ${s.signerIndex || 1}`),
        fullName: String(s.fullName || `${s.lastName || ""} ${s.firstName || ""}`.trim() || "-"),
        ...(s.isCurrentAgent ? { isCurrentAgent: true } : {}),
        ...(normalizedAgentId ? { agentDisplayId: normalizedAgentId } : {}),
        ...(normalizedClientId ? { contactDisplayId: normalizedClientId } : {}),
        status: s.status === "signed" ? "signed" : "pending",
        signedAt: s.signedAt,
        signedAtUtc: s.signedAtUtc,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        signatureDataUrl: s.signatureDataUrl,
      };
    });

    const shouldRenderAnnex = includeAuditAnnex && (auditSigners.some((s) => s.status === "signed") || Boolean(creatorAudit));

    const pdf = await PdfWorkerService.buildContractPdfIsolated(
      req.tenantContext?.tenantId,
      {
        title,
        documentType,
        documentCode,
        agencyName,
        blocks,
        signatureFields,
        showSignaturePlaceholders,
        signers,
        includeAuditAnnex: shouldRenderAnnex,
        auditMeta: shouldRenderAnnex
          ? {
              contractCode: documentCode,
              documentHash: typeof req.body?.documentHash === "string" ? req.body.documentHash : undefined,
              shortHash: typeof req.body?.shortHash === "string" ? req.body.shortHash : undefined,
              creatorAudit,
              signers: auditSigners,
            }
          : undefined,
      },
      { operation: "render_contract_pdf" }
    );

    res.json(
      createSuccessResponse({
        pageCount: pdf.pageCount,
        contentPageCount: pdf.contentPageCount,
        sha256: pdf.sha256,
        shortHash: pdf.shortHash,
        pdfBase64: Buffer.from(pdf.pdfBytes).toString("base64"),
      })
    );
  } catch (err: any) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(createErrorResponse(err.code, err.message));
      return;
    }
    res
      .status(400)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Nu s-a putut genera previzualizarea PDF."));
  }
});

/**
 * POST /api/contracts/register-sessions
 * Generates high-entropy signing tokens and writes public_contract_signings/{token} docs for each signer.
 */
function sanitizeOptionalVariables(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (out.length >= 100) break;
    const clean = String(entry || "").trim();
    if (!clean || !/^[a-zA-Z0-9_]{1,64}$/.test(clean)) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
  }
  return out;
}

contractsAuthRouter.post("/register-sessions", async (req: Request, res: Response) => {
  try {
    const ctx = req.tenantContext!;
    const contractId = String(req.body?.contractId || "").trim();
    const contractCode = String(req.body?.contractCode || "").trim();
    const templateCode = String(req.body?.templateCode || "").trim().slice(0, 64);
    const templateName = String(req.body?.templateName || "Contract").trim().slice(0, 300);
    const documentType = String(req.body?.documentType || "Contract").trim().slice(0, 150);
    const renderedBlocks = validateBlocksArray(req.body?.renderedBlocks);
    const signatureFields = validateSignatureFieldArray(req.body?.signatureFields);
    const optionalVariables = sanitizeOptionalVariables(req.body?.optionalVariables);
    const pageCount = Math.max(1, Math.min(50, Math.round(Number(req.body?.pageCount) || 1)));
    let agentDisplayId = normalizeStaffIdPattern(req.body?.agentDisplayId);
    const agentName = String(req.body?.agentName || "").trim().slice(0, 200);
    const agentPhone = String(req.body?.agentPhone || "").trim().slice(0, 60);
    const tenantSettingsRecord = ctx.tenantId
      ? TenantResolutionService.getTenantById(ctx.tenantId)
      : null;
    const agencyName = String(
      tenantSettingsRecord?.branding?.agencyName ||
        tenantSettingsRecord?.name ||
        req.body?.agencyName ||
        ctx.tenantName ||
        ""
    )
      .trim()
      .slice(0, 200);
    const agencyPrimaryColor = String(tenantSettingsRecord?.branding?.primaryColor || "#051D35")
      .trim()
      .slice(0, 32);
    const agencyAccentColor = String(tenantSettingsRecord?.branding?.accentColor || "#BE9662")
      .trim()
      .slice(0, 32);
    const rawSigners = Array.isArray(req.body?.signers) ? req.body.signers : [];

    if (!contractId || !contractCode || rawSigners.length === 0) {
      res
        .status(400)
        .json(createErrorResponse("VALIDATION_ERROR", "Date incomplete pentru generarea sesiunilor de semnare."));
      return;
    }

    // Resolve strict staff ID pattern (S1, S2, ...) if an agent signer exists without a valid staff ID
    const needsAgentStaffId =
      !agentDisplayId &&
      rawSigners.some((s: any) => Boolean(s?.isCurrentAgent) && !normalizeStaffIdPattern(s?.agentDisplayId));
    if (needsAgentStaffId) {
      try {
        const staffList = (await CrmTenantStoreService.list(ctx.tenantId, "staff")) as Array<Record<string, any>>;
        const emailLower = (ctx.userEmail || "").trim().toLowerCase();
        const nameLower = agentName.trim().toLowerCase();
        agentDisplayId = resolveStaffIdFromList(staffList, emailLower, nameLower);
        if (!agentDisplayId) {
          agentDisplayId =
            normalizeStaffIdPattern(await CrmTenantStoreService.getNextEntityId(ctx.tenantId, "staff")) || "ST1";
        }
      } catch {
        agentDisplayId = "ST1";
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const creatorIp = extractClientIp(req);
    const creatorUa = String(req.headers["user-agent"] || "Necunoscut").slice(0, 480);
    const creatorAudit: ContractCreatorAudit = {
      creatorUid: ctx.userId || undefined,
      creatorName: agentName || ctx.userEmail || "Utilizator CRM",
      creatorEmail: ctx.userEmail || undefined,
      creatorPhone: agentPhone || undefined,
      creatorRole: ctx.role || undefined,
      agencyName: agencyName || ctx.tenantName || undefined,
      templateCode: templateCode || undefined,
      templateName,
      createdAt: formatBucharestDateTime(now, true),
      createdAtUtc: nowIso,
      ipAddress: creatorIp,
      userAgent: creatorUa,
      platform: parseUserAgentSummary(creatorUa),
      systemHost: `brokr. CRM • Node ${process.version} (${os.platform()} ${os.arch()})`,
    };

    const signersWithTokens: ContractSigner[] = rawSigners.slice(0, 5).map((s: any, idx: number) => {
      const existingToken = typeof s.token === "string" && TOKEN_PATTERN.test(s.token) ? s.token : "";
      const token = existingToken || crypto.randomBytes(24).toString("hex");
      const signerIndex = Math.max(
        1,
        Math.min(5, Math.round(Number(s.signerIndex) || idx + 1))
      ) as SignerSlotIndex;
      const normalizedMode: ContractSignerMode =
        s.mode === "contact" ? "contact" : s.mode === "client_fills" ? "client_fills" : "manual";
      const resolvedSignerAgentDisplayId = s.isCurrentAgent
        ? normalizeStaffIdPattern(s.agentDisplayId) || agentDisplayId || "S1"
        : undefined;
      const resolvedSignerContactDisplayId = s.isCurrentAgent
        ? undefined
        : normalizeContactIdPattern(s.contactDisplayId) || undefined;
      return {
        signerIndex,
        label: String(s.label || `Semnatar ${signerIndex}`).slice(0, 100),
        personType: (s.personType === "juridica" ? "juridica" : "fizica") as ContractPersonType,
        mode: normalizedMode,
        ...(s.isCurrentAgent ? { isCurrentAgent: true } : {}),
        ...(resolvedSignerAgentDisplayId ? { agentDisplayId: resolvedSignerAgentDisplayId } : {}),
        contactId: s.isCurrentAgent ? undefined : s.contactId ? String(s.contactId).slice(0, 128) : undefined,
        contactDisplayId: resolvedSignerContactDisplayId,
        firstName: String(s.firstName || "").trim().slice(0, 120),
        lastName: String(s.lastName || "").trim().slice(0, 120),
        fullName:
          String(s.fullName || `${s.lastName || ""} ${s.firstName || ""}`.trim()).trim().slice(0, 200) ||
          String(s.label || `Semnatar ${signerIndex}`).slice(0, 100),
        phone: String(s.phone || "").trim().slice(0, 60),
        email: s.email ? String(s.email).trim().slice(0, 200) : undefined,
        cnp: s.cnp ? String(s.cnp).trim().slice(0, 32) : undefined,
        serieCi: s.serieCi ? String(s.serieCi).trim().slice(0, 16) : undefined,
        numarCi: s.numarCi ? String(s.numarCi).trim().slice(0, 32) : undefined,
        address: s.address ? String(s.address).trim().slice(0, 400) : undefined,
        prefilledFieldValues:
          normalizedMode === "client_fills" ? {} : sanitizeFieldValuesMap(s.prefilledFieldValues),
        token,
        status: s.status === "signed" ? "signed" : "pending",
        signedAt: s.signedAt,
        signedAtUtc: s.signedAtUtc,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        documentHash: s.documentHash,
        shortHash: s.shortHash,
        signatureDataUrl: s.signatureDataUrl,
        acceptedTerms: s.acceptedTerms,
      };
    });

    const allSignersSummary = signersWithTokens.map((s) => ({
      signerIndex: s.signerIndex,
      label: s.label,
      fullName: s.fullName,
      ...(s.isCurrentAgent ? { isCurrentAgent: true } : {}),
      ...(s.agentDisplayId ? { agentDisplayId: s.agentDisplayId } : {}),
      ...(s.contactDisplayId ? { contactDisplayId: s.contactDisplayId } : {}),
      status: s.status,
      signedAt: s.signedAt,
      signedAtUtc: s.signedAtUtc,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      signatureDataUrl: s.signatureDataUrl,
    }));

    for (const signer of signersWithTokens) {
      const session: PublicSigningSession = {
        token: signer.token,
        tenantId: ctx.tenantId,
        contractId,
        contractCode,
        templateName,
        documentType,
        signerIndex: signer.signerIndex,
        signerLabel: signer.label,
        signerName: signer.fullName,
        signerPhone: signer.phone,
        signerPersonType: signer.personType || "fizica",
        signerMode: signer.mode,
        ...(signer.isCurrentAgent ? { isCurrentAgent: true } : {}),
        ...(signer.agentDisplayId ? { agentDisplayId: signer.agentDisplayId } : {}),
        ...(signer.contactDisplayId ? { contactDisplayId: signer.contactDisplayId } : {}),
        ...(signer.mode !== "client_fills" &&
        signer.prefilledFieldValues &&
        Object.keys(signer.prefilledFieldValues).length > 0
          ? { prefilledFieldValues: signer.prefilledFieldValues }
          : {}),
        agentName,
        agentPhone,
        agencyName,
        agencyPrimaryColor,
        agencyAccentColor,
        creatorAudit,
        status: signer.status,
        renderedBlocks,
        signatureFields,
        ...(optionalVariables.length > 0 ? { optionalVariables } : {}),
        allSignersSummary,
        pageCount,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await writePublicSigningSession(signer.token, session, "create");
    }

    res.json(createSuccessResponse({ signers: signersWithTokens, creatorAudit }));
  } catch (err: any) {
    const status =
      err instanceof AppError
        ? err.statusCode
        : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
    res
      .status(status)
      .json(createErrorResponse(code, err?.message || "Nu s-au putut crea link-urile de semnare."));
  }
});

// Coalesce concurrent status sync calls per tenant (e.g. StrictMode double-mount or multiple tabs)
type NewlySignedContractEvent = {
  contractId: string;
  contractCode: string;
  templateName: string;
  signerIndex: number;
  signerName: string;
  signerLabel: string;
  overallStatus: string;
  serverNotified: boolean;
};

const inFlightSyncByTenant = new Map<
  string,
  Promise<{
    syncedCount: number;
    updatedIds: string[];
    newlySignedEvents?: NewlySignedContractEvent[];
    version?: number;
    skipped?: boolean;
  }>
>();
const syncCooldownUntilByTenant = new Map<string, number>();

const tenantSignatureVersion = new Map<string, number>();

function bumpTenantSignatureVersion(tenantId: string): number {
  const next = (tenantSignatureVersion.get(tenantId) || 0) + 1;
  tenantSignatureVersion.set(tenantId, next);
  return next;
}

/**
 * GET /api/contracts/live-version
 * Zero-Firestore-read in-memory version counter incremented immediately on every public signature
 * for the authenticated tenant, enabling instant CRM status synchronization.
 */
contractsAuthRouter.get("/live-version", (req: Request, res: Response) => {
  const tenantId = req.tenantContext!.tenantId;
  res.setHeader("Cache-Control", "no-store");
  res.json(
    createSuccessResponse({
      version: tenantSignatureVersion.get(tenantId) || 0,
    })
  );
});

/**
 * POST /api/contracts/sync-statuses
 * Reconciles public signing sessions back into the tenant's generated_contracts records.
 * Essential when running in Starter Tier without server ADC so CRM immediately sees newly signed contracts.
 */
contractsAuthRouter.post("/sync-statuses", async (req: Request, res: Response) => {
  const ctx = req.tenantContext!;
  const tenantId = ctx.tenantId;

  const existingJob = inFlightSyncByTenant.get(tenantId);
  if (existingJob) {
    try {
      const result = await existingJob;
      res.json(createSuccessResponse(result));
      return;
    } catch (err: any) {
      const status =
        err instanceof AppError
          ? err.statusCode
          : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
      res
        .status(status)
        .json(createErrorResponse(code, err?.message || "Nu s-au putut sincroniza statusurile."));
      return;
    }
  }

  const cooldownUntil = syncCooldownUntilByTenant.get(tenantId) || 0;
  if (Date.now() < cooldownUntil) {
    res.json(
      createSuccessResponse({
        syncedCount: 0,
        updatedIds: [],
        version: tenantSignatureVersion.get(tenantId) || 0,
        skipped: true,
      })
    );
    return;
  }

  const runSync = async (): Promise<{
    syncedCount: number;
    updatedIds: string[];
    newlySignedEvents: NewlySignedContractEvent[];
    version: number;
    skipped?: boolean;
  }> => {
    let contracts: GeneratedContract[];
    try {
      contracts = (await CrmTenantStoreService.list(
        tenantId,
        "generated_contracts"
      )) as GeneratedContract[];
      syncCooldownUntilByTenant.delete(tenantId);
    } catch (listErr: any) {
      const status = listErr instanceof AppError ? listErr.statusCode : listErr?.statusCode;
      if (status === 403 || status === 404 || status === 429) {
        if (status === 403 || status === 429) {
          syncCooldownUntilByTenant.set(tenantId, Date.now() + 60_000);
        }
        logger.info(
          `Background contract status sync deferred (HTTP ${status}) — will retry automatically after cooldown.`,
          {
            module: "contracts-sync",
            tenantId,
            action: "sync_deferred",
            statusCode: status,
          }
        );
        return {
          syncedCount: 0,
          updatedIds: [],
          newlySignedEvents: [],
          version: tenantSignatureVersion.get(tenantId) || 0,
          skipped: true,
        };
      }
      throw listErr;
    }

    const updatedIds: string[] = [];
    const newlySignedEvents: NewlySignedContractEvent[] = [];

    for (const contract of contracts) {
      if (!contract.id || !Array.isArray(contract.signers) || contract.signers.length === 0) continue;
      if (contract.status === "Draft") continue;

      let changed = false;
      const nextSigners: ContractSigner[] = [];
      const mergedSubmittedValues: Record<string, string> = {};
      const newlySignedInContract: Array<{
        signerIndex: number;
        signerName: string;
        signerLabel: string;
      }> = [];

      for (const signer of contract.signers) {
        if (signer.submittedFieldValues) {
          Object.assign(mergedSubmittedValues, signer.submittedFieldValues);
        }
        if (signer.status === "signed" || !signer.token || !TOKEN_PATTERN.test(signer.token)) {
          nextSigners.push(signer);
          continue;
        }
        let liveSession = await readPublicSigningSession(signer.token);
        if (!liveSession || liveSession.status !== "signed") {
          // Safety net: inspect localSessionMap by (contractId, tenantId, signerIndex) in case token cache differed
          for (const cached of localSessionMap.values()) {
            if (
              cached.tenantId === tenantId &&
              cached.contractId === contract.id &&
              cached.signerIndex === signer.signerIndex &&
              cached.status === "signed"
            ) {
              liveSession = cached;
              break;
            }
          }
        }
        if (liveSession && liveSession.status === "signed") {
          changed = true;
          // Best-effort authenticated repair of public_contract_signings/{token} so Firestore stays durably synced
          void writePublicSigningSession(signer.token, { ...liveSession, token: signer.token }, "auth_update").catch(
            () => {}
          );
          if (liveSession.submittedFieldValues) {
            Object.assign(mergedSubmittedValues, liveSession.submittedFieldValues);
          }
          const resolvedFullName = deriveSignerNameFromFieldValues(
            liveSession.submittedFieldValues,
            signer.signerIndex,
            liveSession.signerName || signer.fullName
          );
          let resolvedContactId = signer.contactId;
          let resolvedContactDisplayId =
            normalizeContactIdPattern(liveSession.contactDisplayId) ||
            normalizeContactIdPattern(signer.contactDisplayId) ||
            undefined;
          if (!signer.isCurrentAgent && !resolvedContactDisplayId) {
            const ensured = await ensureContactForClientSigner(tenantId, {
              signerIndex: signer.signerIndex,
              personType: signer.personType,
              fullName: resolvedFullName,
              phone: signer.phone || liveSession.signerPhone,
              email: signer.email,
              submittedFieldValues: liveSession.submittedFieldValues,
              agentName: contract.agentName,
              actorUserId: ctx.userId || "system-contract-sync",
            });
            if (ensured) {
              resolvedContactId = ensured.contactId || resolvedContactId;
              resolvedContactDisplayId = ensured.contactDisplayId;
            }
          }
          nextSigners.push({
            ...signer,
            ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
            ...(resolvedContactDisplayId ? { contactDisplayId: resolvedContactDisplayId } : {}),
            fullName: resolvedFullName,
            status: "signed",
            signedAt: liveSession.signedAt,
            signedAtUtc: liveSession.signedAtUtc,
            ipAddress: liveSession.ipAddress,
            userAgent: liveSession.userAgent,
            documentHash: liveSession.documentHash,
            shortHash: liveSession.shortHash,
            signatureDataUrl: liveSession.signatureDataUrl,
            submittedFieldValues: liveSession.submittedFieldValues,
            acceptedTerms: true,
          });
          newlySignedInContract.push({
            signerIndex: signer.signerIndex,
            signerName: resolvedFullName || signer.label || `Semnatar ${signer.signerIndex}`,
            signerLabel: signer.label || `Semnatar ${signer.signerIndex}`,
          });
        } else {
          nextSigners.push(signer);
        }
      }

      const computedStatus = computeContractStatusFromSigners(nextSigners);
      if (computedStatus !== contract.status) {
        changed = true;
      }

      for (const signedParty of newlySignedInContract) {
        const serverNotified = await emitContractSignedNotification({
          tenantId,
          contractId: contract.id,
          contractCode: contract.contractCode,
          templateName: contract.templateName,
          signerIndex: signedParty.signerIndex,
          signerName: signedParty.signerName,
          signerLabel: signedParty.signerLabel,
          overallStatus: computedStatus,
          creatorUid: contract.creatorAudit?.creatorUid,
          agentName: contract.agentName,
          actorUserId: ctx.userId,
        });
        newlySignedEvents.push({
          contractId: contract.id,
          contractCode: contract.contractCode,
          templateName: contract.templateName,
          signerIndex: signedParty.signerIndex,
          signerName: signedParty.signerName,
          signerLabel: signedParty.signerLabel,
          overallStatus: computedStatus,
          serverNotified,
        });
      }

      if (changed) {
        const nextStatus = computedStatus;
        const lastSigned = [...nextSigners]
          .filter((s) => s.status === "signed" && s.signedAtUtc)
          .sort((a, b) => Date.parse(b.signedAtUtc || "") - Date.parse(a.signedAtUtc || ""))[0];

        const signedOptionalClearKeys: string[] = [];
        for (const s of nextSigners) {
          if (s.status !== "signed") continue;
          const slotOptional = getRequestedDataFieldsForSigner(
            contract.renderedBlocks || [],
            s.signerIndex,
            {
              isCurrentAgent: Boolean(s.isCurrentAgent),
              optionalVariables: contract.optionalVariables,
            }
          )
            .filter((f) => f.required === false)
            .map((f) => f.tokenKey);
          signedOptionalClearKeys.push(...slotOptional);
        }
        const nextRenderedBlocks =
          Object.keys(mergedSubmittedValues).length > 0 || signedOptionalClearKeys.length > 0
            ? applyBracketPlaceholders(contract.renderedBlocks || [], mergedSubmittedValues, {
                clearKeys: signedOptionalClearKeys,
              })
            : contract.renderedBlocks || [];

        // Compute final composite hash when all signers signed
        let finalHash = lastSigned?.documentHash || contract.documentHash;
        let finalShortHash = lastSigned?.shortHash || contract.shortHash;
        if (nextStatus === "Semnat") {
          try {
            const pdf = await PdfWorkerService.buildContractPdfIsolated(
              ctx.tenantId,
              {
                title: contract.templateName,
                documentType: contract.documentType,
                documentCode: contract.contractCode,
                agencyName: contract.agencyName,
                blocks: nextRenderedBlocks,
                signatureFields: contract.signatureFields || [],
                showSignaturePlaceholders: false,
                signers: nextSigners,
                includeAuditAnnex: true,
                auditMeta: {
                  contractCode: contract.contractCode,
                  creatorAudit: contract.creatorAudit,
                  signers: nextSigners.map((s) => ({
                    signerIndex: s.signerIndex,
                    label: s.label,
                    fullName: s.fullName,
                    ...(s.isCurrentAgent ? { isCurrentAgent: true } : {}),
                    ...(s.agentDisplayId ? { agentDisplayId: s.agentDisplayId } : {}),
                    ...(s.contactDisplayId ? { contactDisplayId: s.contactDisplayId } : {}),
                    status: s.status,
                    signedAt: s.signedAt,
                    signedAtUtc: s.signedAtUtc,
                    ipAddress: s.ipAddress,
                    userAgent: s.userAgent,
                    signatureDataUrl: s.signatureDataUrl,
                  })),
                },
              },
              { operation: "finalize_signed_contract_pdf" }
            );
            finalHash = pdf.sha256;
            finalShortHash = pdf.shortHash;
          } catch {
            // Keep lastSigned hash
          }
        }

        try {
          await CrmTenantStoreService.update(tenantId, "generated_contracts", contract.id, {
            signers: nextSigners,
            renderedBlocks: nextRenderedBlocks,
            status: nextStatus,
            signedAt: nextStatus === "Semnat" ? lastSigned?.signedAt || contract.signedAt : contract.signedAt,
            signedAtUtc:
              nextStatus === "Semnat" ? lastSigned?.signedAtUtc || contract.signedAtUtc : contract.signedAtUtc,
            documentHash: finalHash,
            shortHash: finalShortHash,
          });
          invalidateTenantCountsCache(tenantId);
          updatedIds.push(contract.id);
        } catch (updateErr: any) {
          const uStatus = updateErr instanceof AppError ? updateErr.statusCode : updateErr?.statusCode;
          if (uStatus === 403 || uStatus === 429) {
            logger.info(`Deferred synced contract update for ${contract.id} (HTTP ${uStatus})`, {
              module: "contracts-sync",
              tenantId,
              action: "update_deferred",
              statusCode: uStatus,
            });
          } else {
            logger.warn("Failed updating synced contract record", {
              module: "contracts-sync",
              tenantId,
              contractId: contract.id,
              statusCode: uStatus,
            });
          }
        }
      }
    }

    return {
      syncedCount: updatedIds.length,
      updatedIds,
      newlySignedEvents,
      version: tenantSignatureVersion.get(tenantId) || 0,
    };
  };

  const job = runSync().finally(() => {
    inFlightSyncByTenant.delete(tenantId);
  });
  inFlightSyncByTenant.set(tenantId, job);

  try {
    const result = await job;
    res.json(createSuccessResponse(result));
  } catch (err: any) {
    const status =
      err instanceof AppError
        ? err.statusCode
        : typeof err?.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    const code = err instanceof AppError ? err.code : err?.code || "INTERNAL_ERROR";
    res
      .status(status)
      .json(createErrorResponse(code, err?.message || "Nu s-au putut sincroniza statusurile."));
  }
});

// ============================================================================
// 2. Public Token-Gated Electronic Signing Router (/api/public/contracts)
// ============================================================================
export const contractsPublicRouter = Router();

const publicSignLimiter = createRateLimiter({
  name: "public_contract_sign",
  windowMs: 60_000,
  maxRequests: 40,
});

contractsPublicRouter.use(publicSignLimiter);

async function buildMergedSignersForSession(session: PublicSigningSession): Promise<PdfAuditSignerEntry[]> {
  // Merge any sibling sessions stored in memory/cache for the same contractId so multi-signer PDFs show all signatures
  const bySlot = new Map<SignerSlotIndex, PdfAuditSignerEntry>();
  for (const s of session.allSignersSummary || []) {
    bySlot.set(s.signerIndex, { ...s });
  }
  for (const cached of localSessionMap.values()) {
    if (cached.contractId === session.contractId && cached.tenantId === session.tenantId) {
      const prev = bySlot.get(cached.signerIndex);
      if (cached.status === "signed" || !prev) {
        bySlot.set(cached.signerIndex, {
          signerIndex: cached.signerIndex,
          label: cached.signerLabel,
          fullName: cached.signerName,
          ...(cached.isCurrentAgent || prev?.isCurrentAgent ? { isCurrentAgent: true } : {}),
          ...(cached.agentDisplayId || prev?.agentDisplayId
            ? { agentDisplayId: cached.agentDisplayId || prev?.agentDisplayId }
            : {}),
          ...(cached.contactDisplayId || prev?.contactDisplayId
            ? { contactDisplayId: cached.contactDisplayId || prev?.contactDisplayId }
            : {}),
          status: cached.status,
          signedAt: cached.signedAt,
          signedAtUtc: cached.signedAtUtc,
          ipAddress: cached.ipAddress,
          userAgent: cached.userAgent,
          signatureDataUrl: cached.signatureDataUrl,
        });
      }
    }
  }
  // Ensure current session itself is represented accurately
  const existingCurrent = bySlot.get(session.signerIndex);
  bySlot.set(session.signerIndex, {
    signerIndex: session.signerIndex,
    label: session.signerLabel,
    fullName: session.signerName,
    ...(session.isCurrentAgent || existingCurrent?.isCurrentAgent ? { isCurrentAgent: true } : {}),
    ...(session.agentDisplayId || existingCurrent?.agentDisplayId
      ? { agentDisplayId: session.agentDisplayId || existingCurrent?.agentDisplayId }
      : {}),
    ...(session.contactDisplayId || existingCurrent?.contactDisplayId
      ? { contactDisplayId: session.contactDisplayId || existingCurrent?.contactDisplayId }
      : {}),
    status: session.status,
    signedAt: session.signedAt,
    signedAtUtc: session.signedAtUtc,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    signatureDataUrl: session.signatureDataUrl,
  });

  return Array.from(bySlot.values()).sort((a, b) => a.signerIndex - b.signerIndex);
}

function mergeSubmittedFieldValuesForSession(
  session: PublicSigningSession,
  extraValues?: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const cached of localSessionMap.values()) {
    if (cached.contractId === session.contractId && cached.tenantId === session.tenantId) {
      if (cached.submittedFieldValues) {
        Object.assign(merged, cached.submittedFieldValues);
      }
    }
  }
  if (session.submittedFieldValues) {
    Object.assign(merged, session.submittedFieldValues);
  }
  if (extraValues) {
    Object.assign(merged, extraValues);
  }
  return merged;
}

/**
 * GET /api/public/contracts/sign/:token
 * Public endpoint returning sanitized contract details & rendered PDF for a specific signer token.
 * NEVER exposes other signers' tokens or private PII.
 */
contractsPublicRouter.get("/sign/:token", async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || "").trim();
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Link de semnare invalid."));
      return;
    }

    const session = await readPublicSigningSession(token);
    if (!session) {
      res
        .status(404)
        .json(createErrorResponse("NOT_FOUND", "Link-ul de semnare nu a fost găsit sau a expirat."));
      return;
    }

    const mergedSigners = await buildMergedSignersForSession(session);
    const hasAnySignature = mergedSigners.some((s) => s.status === "signed");
    const requestedFields = getRequestedDataFieldsForSigner(
      session.renderedBlocks || [],
      session.signerIndex,
      {
        isCurrentAgent: Boolean(session.isCurrentAgent),
        optionalVariables: session.optionalVariables,
      }
    );
    const optionalKeysForSigner = requestedFields
      .filter((f) => f.required === false)
      .map((f) => f.tokenKey);
    const mergedSubmitted = mergeSubmittedFieldValuesForSession(session);
    const effectiveBlocks = applyBracketPlaceholders(
      session.renderedBlocks || [],
      mergedSubmitted,
      session.status === "signed" && optionalKeysForSigner.length > 0
        ? { clearKeys: optionalKeysForSigner }
        : undefined
    );

    const pdf = await PdfWorkerService.buildContractPdfIsolated(
      session.tenantId,
      {
        title: session.templateName,
        documentType: session.documentType,
        documentCode: session.contractCode,
        agencyName: session.agencyName,
        blocks: effectiveBlocks,
        signatureFields: session.signatureFields || [],
        showSignaturePlaceholders: false,
        highlightSignerIndex: session.status === "pending" ? session.signerIndex : null,
        signers: mergedSigners,
        includeAuditAnnex: session.status === "signed" || hasAnySignature,
        auditMeta:
          session.status === "signed" || hasAnySignature
            ? {
                contractCode: session.contractCode,
                documentHash: session.documentHash,
                shortHash: session.shortHash,
                creatorAudit: session.creatorAudit,
                signers: mergedSigners,
              }
            : undefined,
      },
      { operation: "public_sign_view_pdf", meterQuota: false }
    );

    const prefilledFieldValues: Record<string, string> =
      session.signerMode === "client_fills"
        ? { ...(session.submittedFieldValues || {}) }
        : {
            ...(session.prefilledFieldValues || {}),
            ...(session.submittedFieldValues || {}),
          };

    const resolvedTenant = session.tenantId
      ? TenantResolutionService.getTenantById(session.tenantId)
      : null;
    const resolvedAgencyName = (
      resolvedTenant?.branding?.agencyName ||
      resolvedTenant?.name ||
      session.agencyName ||
      ""
    ).trim();
    const resolvedAgencyLogoUrl = resolvedTenant?.branding?.logoUrl || "";
    const resolvedAgencyPrimaryColor = (
      resolvedTenant?.branding?.primaryColor ||
      session.agencyPrimaryColor ||
      "#051D35"
    ).trim();
    const resolvedAgencyAccentColor = (
      resolvedTenant?.branding?.accentColor ||
      session.agencyAccentColor ||
      "#BE9662"
    ).trim();

    const currentSignerMeta = mergedSigners.find((s) => s.signerIndex === session.signerIndex);
    void emitContractViewedNotification({
      tenantId: session.tenantId,
      contractId: session.contractId,
      contractCode: session.contractCode,
      signerIndex: session.signerIndex,
      signerName: currentSignerMeta?.fullName || session.signerName || session.signerLabel,
      signerCode: currentSignerMeta?.contactDisplayId,
      creatorUid: session.creatorAudit?.creatorUid,
      agentName: session.agentName,
    }).catch(() => {});

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        contractCode: session.contractCode,
        templateName: session.templateName,
        documentType: session.documentType,
        agencyName: resolvedAgencyName,
        agencyLogoUrl: resolvedAgencyLogoUrl,
        agencyPrimaryColor: resolvedAgencyPrimaryColor,
        agencyAccentColor: resolvedAgencyAccentColor,
        agentName: session.agentName || "",
        agentPhone: session.agentPhone || "",
        signerIndex: session.signerIndex,
        signerLabel: session.signerLabel,
        signerName: session.signerName,
        signerPersonType: session.signerPersonType || "fizica",
        status: session.status,
        signedAt: session.signedAt || null,
        signedAtUtc: session.signedAtUtc || null,
        documentHash: session.documentHash || null,
        shortHash: session.shortHash || null,
        signatureFields: (session.signatureFields || []).map((f) => {
          const matchedSigner = mergedSigners.find((s) => s.signerIndex === f.signerIndex);
          return matchedSigner
            ? { ...f, label: formatSignerNameWithId(matchedSigner, f.label) }
            : f;
        }),
        requestedFields,
        prefilledFieldValues,
        pageCount: pdf.contentPageCount,
        totalPdfPages: pdf.pageCount,
        pdfBase64: Buffer.from(pdf.pdfBytes).toString("base64"),
      })
    );
  } catch (err: any) {
    console.error("[Contracts] GET /sign/:token error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la încărcarea contractului."));
  }
});

/**
 * POST /api/public/contracts/sign/:token/preview
 * Renders an updated preview PDF populated with the signer's Step 1 filled placeholder data
 * before the signer proceeds to Step 2 (review & sign).
 */
contractsPublicRouter.post("/sign/:token/preview", async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || "").trim();
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Link de semnare invalid."));
      return;
    }

    const session = await readPublicSigningSession(token);
    if (!session) {
      res
        .status(404)
        .json(createErrorResponse("NOT_FOUND", "Link-ul de semnare nu a fost găsit."));
      return;
    }

    const incomingValues = sanitizeFieldValuesMap(req.body?.fieldValues);
    const mergedValues = mergeSubmittedFieldValuesForSession(session, incomingValues);
    const rawMergedSigners = await buildMergedSignersForSession(session);
    const mergedSigners = rawMergedSigners.map((s) => ({
      ...s,
      fullName: deriveSignerNameFromFieldValues(mergedValues, s.signerIndex, s.fullName),
    }));
    const optionalKeysForSigner = getRequestedDataFieldsForSigner(
      session.renderedBlocks || [],
      session.signerIndex,
      {
        isCurrentAgent: Boolean(session.isCurrentAgent),
        optionalVariables: session.optionalVariables,
      }
    )
      .filter((f) => f.required === false)
      .map((f) => f.tokenKey);
    const effectiveBlocks = applyBracketPlaceholders(session.renderedBlocks || [], mergedValues, {
      clearKeys: optionalKeysForSigner,
    });

    const pdf = await PdfWorkerService.buildContractPdfIsolated(
      session.tenantId,
      {
        title: session.templateName,
        documentType: session.documentType,
        documentCode: session.contractCode,
        agencyName: session.agencyName,
        blocks: effectiveBlocks,
        signatureFields: session.signatureFields || [],
        showSignaturePlaceholders: false,
        highlightSignerIndex: session.status === "pending" ? session.signerIndex : null,
        signers: mergedSigners,
        includeAuditAnnex: false,
      },
      { operation: "public_sign_preview_pdf", meterQuota: false }
    );

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        pageCount: pdf.contentPageCount,
        totalPdfPages: pdf.pageCount,
        pdfBase64: Buffer.from(pdf.pdfBytes).toString("base64"),
      })
    );
  } catch (err: any) {
    console.error("[Contracts] POST /sign/:token/preview error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la generarea previzualizării."));
  }
});

/**
 * POST /api/public/contracts/sign/:token
 * Single-use electronic signature submission:
 * - Validates terms acceptance & PNG signature image
 * - Applies any Step 1 placeholder field values
 * - Captures server-verified UTC/local timestamp, client IP, User-Agent
 * - Embeds PNG signature at exact configured coordinates + appends "Anexă de Audit Electronic"
 * - Computes SHA-256 document hash
 * - Atomically marks token as signed (invalidating re-signing) & updates parent contract status
 */
contractsPublicRouter.post("/sign/:token", async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || "").trim();
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).json(createErrorResponse("VALIDATION_ERROR", "Link de semnare invalid."));
      return;
    }

    const session = await readPublicSigningSession(token);
    if (!session) {
      res
        .status(404)
        .json(createErrorResponse("NOT_FOUND", "Link-ul de semnare nu a fost găsit."));
      return;
    }

    if (session.status === "signed") {
      res
        .status(409)
        .json(
          createErrorResponse(
            "CONFLICT",
            "Acest link de semnare a fost deja utilizat și invalidat. Contractul este deja semnat."
          )
        );
      return;
    }

    if (req.body?.acceptedTerms !== true) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Trebuie să confirmați că ați citit și sunteți de acord cu termenii contractului."
          )
        );
      return;
    }

    const signatureDataUrl = req.body?.signatureDataUrl;
    if (!isValidPngDataUrl(signatureDataUrl)) {
      res
        .status(400)
        .json(
          createErrorResponse(
            "VALIDATION_ERROR",
            "Semnătura electronică lipsește sau nu este o imagine PNG validă."
          )
        );
      return;
    }

    const submittedFieldValues = sanitizeFieldValuesMap(req.body?.fieldValues);
    const mergedFieldValues = mergeSubmittedFieldValuesForSession(session, submittedFieldValues);
    const optionalKeysForSigner = getRequestedDataFieldsForSigner(
      session.renderedBlocks || [],
      session.signerIndex,
      {
        isCurrentAgent: Boolean(session.isCurrentAgent),
        optionalVariables: session.optionalVariables,
      }
    )
      .filter((f) => f.required === false)
      .map((f) => f.tokenKey);
    const effectiveBlocks = applyBracketPlaceholders(
      session.renderedBlocks || [],
      mergedFieldValues,
      { clearKeys: optionalKeysForSigner }
    );

    const now = new Date();
    const signedAtUtc = now.toISOString();
    const signedAt = formatBucharestDateTime(now);
    const ipAddress = extractClientIp(req);
    const userAgent = String(req.headers["user-agent"] || "Necunoscut").slice(0, 480);

    const resolvedSignerName = deriveSignerNameFromFieldValues(
      submittedFieldValues,
      session.signerIndex,
      session.signerName
    );

    // If a non-agent client_fills signer doesn't yet have a C... contact ID and server ADC is configured,
    // auto-create/match their CRM contact right now so the finalized PDF immediately shows (C123).
    let ensuredContactId: string | undefined;
    let ensuredContactDisplayId = session.isCurrentAgent
      ? undefined
      : normalizeContactIdPattern(session.contactDisplayId) || undefined;
    if (!session.isCurrentAgent && !ensuredContactDisplayId && PersistentStoreService.isRemoteFirestoreConfigured()) {
      const ensured = await ensureContactForClientSigner(session.tenantId, {
        signerIndex: session.signerIndex,
        personType: session.signerPersonType,
        fullName: resolvedSignerName,
        phone: session.signerPhone,
        submittedFieldValues,
        agentName: session.agentName,
        actorUserId: session.creatorAudit?.creatorUid || "public-contract-signer",
      });
      if (ensured) {
        ensuredContactId = ensured.contactId || undefined;
        ensuredContactDisplayId = ensured.contactDisplayId;
      }
    }

    const existingMerged = await buildMergedSignersForSession(session);
    const updatedSigners: PdfAuditSignerEntry[] = existingMerged.map((s) =>
      s.signerIndex === session.signerIndex
        ? {
            ...s,
            fullName: resolvedSignerName,
            ...(ensuredContactDisplayId ? { contactDisplayId: ensuredContactDisplayId } : {}),
            status: "signed",
            signedAt,
            signedAtUtc,
            ipAddress,
            userAgent,
            signatureDataUrl,
          }
        : s
    );

    const pdf = await PdfWorkerService.buildContractPdfIsolated(
      session.tenantId,
      {
        title: session.templateName,
        documentType: session.documentType,
        documentCode: session.contractCode,
        agencyName: session.agencyName,
        blocks: effectiveBlocks,
        signatureFields: session.signatureFields || [],
        showSignaturePlaceholders: false,
        signers: updatedSigners,
        includeAuditAnnex: true,
        auditMeta: {
          contractCode: session.contractCode,
          creatorAudit: session.creatorAudit,
          signers: updatedSigners,
        },
      },
      { operation: "public_sign_finalize_pdf" }
    );

    const updatedSession: PublicSigningSession = {
      ...session,
      signerName: resolvedSignerName,
      ...(ensuredContactDisplayId ? { contactDisplayId: ensuredContactDisplayId } : {}),
      status: "signed",
      acceptedTerms: true,
      signatureDataUrl,
      signedAt,
      signedAtUtc,
      ipAddress,
      userAgent,
      documentHash: pdf.sha256,
      shortHash: pdf.shortHash,
      allSignersSummary: updatedSigners,
      ...(Object.keys(submittedFieldValues).length > 0 ? { submittedFieldValues } : {}),
      updatedAt: signedAtUtc,
    };

    // Persist invalidated single-use token session
    await writePublicSigningSession(token, updatedSession, "public_sign");

    // Propagate updated signature summary & submitted values into sibling sessions in local cache
    for (const [otherToken, otherSession] of localSessionMap.entries()) {
      if (
        otherToken !== token &&
        otherSession.contractId === session.contractId &&
        otherSession.tenantId === session.tenantId
      ) {
        localSessionMap.set(otherToken, {
          ...otherSession,
          allSignersSummary: updatedSigners,
          submittedFieldValues: {
            ...(otherSession.submittedFieldValues || {}),
            ...submittedFieldValues,
          },
          updatedAt: signedAtUtc,
        });
      }
    }
    saveLocalSessionCache();

    // Immediately notify connected CRM clients for this tenant that a signature was recorded
    bumpTenantSignatureVersion(session.tenantId);

    const overallStatus = computeContractStatusFromSigners(updatedSigners);

    // Best-effort direct update to tenant generated_contracts when server ADC is configured
    if (PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const parent = (await CrmTenantStoreService.getById(
          session.tenantId,
          "generated_contracts",
          session.contractId
        )) as GeneratedContract | null;
        if (parent && Array.isArray(parent.signers)) {
          const nextParentSigners: ContractSigner[] = parent.signers.map((s) =>
            s.signerIndex === session.signerIndex
              ? {
                  ...s,
                  ...(ensuredContactId ? { contactId: ensuredContactId } : {}),
                  ...(ensuredContactDisplayId ? { contactDisplayId: ensuredContactDisplayId } : {}),
                  fullName: resolvedSignerName,
                  status: "signed",
                  signedAt,
                  signedAtUtc,
                  ipAddress,
                  userAgent,
                  documentHash: pdf.sha256,
                  shortHash: pdf.shortHash,
                  signatureDataUrl,
                  ...(Object.keys(submittedFieldValues).length > 0 ? { submittedFieldValues } : {}),
                  acceptedTerms: true,
                }
              : s
          );
          const parentStatus = computeContractStatusFromSigners(nextParentSigners);
          await CrmTenantStoreService.update(
            session.tenantId,
            "generated_contracts",
            session.contractId,
            {
              signers: nextParentSigners,
              renderedBlocks: applyBracketPlaceholders(
                parent.renderedBlocks || [],
                mergedFieldValues,
                { clearKeys: optionalKeysForSigner }
              ),
              status: parentStatus,
              documentHash: pdf.sha256,
              shortHash: pdf.shortHash,
              ...(parentStatus === "Semnat" ? { signedAt, signedAtUtc } : {}),
            }
          );
          invalidateTenantCountsCache(session.tenantId);
        }
      } catch {
        // Starter-tier sync endpoint will reconcile on next CRM view
      }
    }

    // Emit "Documente" notification immediately when this party signs
    void emitContractSignedNotification({
      tenantId: session.tenantId,
      contractId: session.contractId,
      contractCode: session.contractCode,
      templateName: session.templateName,
      signerIndex: session.signerIndex,
      signerName: resolvedSignerName,
      signerLabel: session.signerLabel,
      signerCode: ensuredContactDisplayId || undefined,
      overallStatus,
      creatorUid: session.creatorAudit?.creatorUid,
      agentName: session.agentName,
    }).catch(() => {});

    res.setHeader("Cache-Control", "no-store");
    res.json(
      createSuccessResponse({
        status: "signed",
        contractStatus: overallStatus,
        contractCode: session.contractCode,
        templateName: session.templateName,
        signerName: session.signerName,
        signerLabel: session.signerLabel,
        signedAt,
        signedAtUtc,
        ipAddress,
        documentHash: pdf.sha256,
        shortHash: pdf.shortHash,
        agentPhone: session.agentPhone || "",
        agentName: session.agentName || "",
        pdfBase64: Buffer.from(pdf.pdfBytes).toString("base64"),
      })
    );
  } catch (err: any) {
    console.error("[Contracts] POST /sign/:token error:", err);
    res
      .status(500)
      .json(createErrorResponse("INTERNAL_ERROR", err?.message || "Eroare la finalizarea semnăturii."));
  }
});

/**
 * GET /api/public/contracts/sign/:token/pdf
 * Downloads the current/finalized PDF with embedded signatures & electronic audit annex.
 */
contractsPublicRouter.get("/sign/:token/pdf", async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token || "").trim();
    if (!TOKEN_PATTERN.test(token)) {
      res.status(400).send("Invalid signing token");
      return;
    }

    const session = await readPublicSigningSession(token);
    if (!session) {
      res.status(404).send("Contract not found");
      return;
    }

    const mergedSigners = await buildMergedSignersForSession(session);
    const hasAnySignature = mergedSigners.some((s) => s.status === "signed");
    const mergedSubmitted = mergeSubmittedFieldValuesForSession(session);
    const optionalKeysForDownload =
      session.status === "signed"
        ? getRequestedDataFieldsForSigner(session.renderedBlocks || [], session.signerIndex, {
            isCurrentAgent: Boolean(session.isCurrentAgent),
            optionalVariables: session.optionalVariables,
          })
            .filter((f) => f.required === false)
            .map((f) => f.tokenKey)
        : [];
    const effectiveBlocks = applyBracketPlaceholders(
      session.renderedBlocks || [],
      mergedSubmitted,
      optionalKeysForDownload.length > 0 ? { clearKeys: optionalKeysForDownload } : undefined
    );

    const pdf = await PdfWorkerService.buildContractPdfIsolated(
      session.tenantId,
      {
        title: session.templateName,
        documentType: session.documentType,
        documentCode: session.contractCode,
        agencyName: session.agencyName,
        blocks: effectiveBlocks,
        signatureFields: session.signatureFields || [],
        showSignaturePlaceholders: false,
        signers: mergedSigners,
        includeAuditAnnex: hasAnySignature,
        auditMeta: hasAnySignature
          ? {
              contractCode: session.contractCode,
              documentHash: session.documentHash,
              shortHash: session.shortHash,
              creatorAudit: session.creatorAudit,
              signers: mergedSigners,
            }
          : undefined,
      },
      { operation: "public_sign_download_pdf", meterQuota: false }
    );

    const safeFileName = `${session.contractCode || "contract"}_${session.templateName || "document"}`
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 80);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}.pdf"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(Buffer.from(pdf.pdfBytes));
  } catch (err: any) {
    res.status(500).send(err?.message || "PDF generation error");
  }
});
