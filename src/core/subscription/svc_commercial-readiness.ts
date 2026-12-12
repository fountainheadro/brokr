import axios from "axios";
import dns from "dns/promises";
import { validateProductionEnvironment } from "../env/svc_production-config";
import { BillingManager } from "./svc_billing-manager";
import { InvoiceService } from "./svc_invoice";
import { generateInvoicePdfBuffer } from "./svc_invoice-pdf";
import { SubscriptionLifecycleService } from "./svc_subscription-lifecycle";
import { TransactionalEmailService } from "../notifications/svc_transactional-email";
import { resolveEffectiveRootDomain } from "../tenancy/svc_tenant-resolution";
import { PersistentStoreService } from "../database/svc_persistent-store";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import type { AgencyInvoiceRecord } from "./typ_invoice";

export type DiagnosticConnectorId = "stripe" | "smartbill" | "resend" | "pdf_engine" | "dns";

export const ALLOWED_DIAGNOSTIC_CONNECTORS: readonly DiagnosticConnectorId[] = [
  "stripe",
  "smartbill",
  "resend",
  "pdf_engine",
  "dns",
] as const;

export const REQUIRED_STRIPE_WEBHOOK_EVENTS: readonly string[] = [
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export type ReadinessPillarStatus = "production_ready" | "mock_ready" | "action_required";

export interface GoLiveReadinessPillar {
  id: string;
  title: string;
  status: ReadinessPillarStatus;
  modeLabel: string;
  summary: string;
  actionHint?: string;
  connectorId?: DiagnosticConnectorId;
}

export interface GoLiveEnvVarStatus {
  name: string;
  group: "payments" | "invoicing" | "email" | "domains" | "security";
  configured: boolean;
  requiredForLive: boolean;
  description: string;
}

export interface CommercialGoLiveReport {
  generatedAt: string;
  environment: string;
  summary: {
    productionReadyCount: number;
    mockReadyCount: number;
    actionRequiredCount: number;
    totalPillars: number;
    readinessScorePct: number;
    productionReadyAll: boolean;
    mockReadyAll: boolean;
  };
  webhook: {
    endpointUrl: string;
    requiredEvents: string[];
    signingSecretConfigured: boolean;
  };
  lifecycleScheduler: {
    endpointPath: string;
    lastSweepAt: string | null;
    lastEvaluatedCount: number;
  };
  pillars: GoLiveReadinessPillar[];
  envStatus: GoLiveEnvVarStatus[];
}

export interface ConnectorDiagnosticResult {
  connector: DiagnosticConnectorId;
  ok: boolean;
  mode: "live" | "test" | "mock";
  latencyMs: number;
  message: string;
  checkedAt: string;
}

function isEnvSet(env: Record<string, string | undefined>, key: string): boolean {
  return Boolean(env[key] && env[key]!.trim().length > 0);
}

/**
 * Neutralizes spreadsheet formula injection (CSV Injection) and applies RFC 4180 escaping.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const trimmedLeading = raw.replace(/^[\s]+/, "");
  const neutralized =
    /^[=+\-@\t\r]/.test(trimmedLeading) || /^[\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Formats platform agency invoices as UTF-8 BOM semicolon/comma CSV compatible with Romanian accounting tools (Saga, Excel).
 */
export function formatInvoicesCsv(invoices: AgencyInvoiceRecord[]): string {
  const headers = [
    "Numar Factura",
    "Serie",
    "Tip",
    "Status",
    "Data Emiterii",
    "Data Scadenta",
    "Data Incasarii",
    "ID Agentie",
    "Denumire Agentie",
    "Denumire Firma Client",
    "CUI",
    "Reg Com",
    "Oras",
    "Email Facturare",
    "Plan",
    "Interval",
    "Locuri Agenti",
    "Moneda",
    "Subtotal Net",
    "Cota TVA (%)",
    "Valoare TVA",
    "Total Brut",
    "Furnizor Emitere",
    "ID Extern",
  ];

  const rows = invoices.map((inv) => [
    inv.invoiceNumber,
    inv.series,
    inv.type,
    inv.status,
    inv.issuedAt ? inv.issuedAt.slice(0, 10) : "",
    inv.dueAt ? inv.dueAt.slice(0, 10) : "",
    inv.paidAt ? inv.paidAt.slice(0, 10) : "",
    inv.tenantId,
    inv.agencyName,
    inv.customer?.companyName || "",
    inv.customer?.cui || "",
    inv.customer?.regCom || "",
    inv.customer?.city || "",
    inv.customer?.billingEmail || "",
    inv.planDisplayName,
    inv.billingInterval === "year" ? "Anual" : "Lunar",
    inv.seatCount,
    inv.currency,
    Number(inv.subtotalNet || 0).toFixed(2),
    Math.round(Number(inv.vatRate || 0.19) * 100),
    Number(inv.vatAmount || 0).toFixed(2),
    Number(inv.totalGross || 0).toFixed(2),
    inv.provider,
    inv.externalInvoiceId || "",
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];

  // UTF-8 BOM ensures diacritics (ă, â, î, ș, ț) render cleanly in Excel / Saga Contabilitate
  return `\uFEFF${csvLines.join("\r\n")}\r\n`;
}

export class CommercialReadinessService {
  public static isValidConnector(value: unknown): value is DiagnosticConnectorId {
    return (
      typeof value === "string" &&
      (ALLOWED_DIAGNOSTIC_CONNECTORS as readonly string[]).includes(value)
    );
  }

  public static buildGoLiveReport(
    requestOrigin?: string,
    env: Record<string, string | undefined> = process.env
  ): CommercialGoLiveReport {
    const prodReport = validateProductionEnvironment(env);
    const billingStatus = BillingManager.getProviderStatus();
    const invoiceStatus = InvoiceService.getProviderStatus();
    const emailStatus = TransactionalEmailService.getProviderStatus();
    const lastSweep = SubscriptionLifecycleService.getLastSweepStatus();

    const stripeSecretSet = isEnvSet(env, "STRIPE_SECRET_KEY");
    const stripeWebhookSet = isEnvSet(env, "STRIPE_WEBHOOK_SECRET");
    const stripeLiveMode = stripeSecretSet && stripeWebhookSet;

    const smartBillLive = invoiceStatus.smartBillConfigured;
    const issuerSet =
      isEnvSet(env, "INVOICE_ISSUER_NAME") && isEnvSet(env, "INVOICE_ISSUER_CUI");

    const resendLive = emailStatus.resendConfigured;
    const emailFromSet = isEnvSet(env, "EMAIL_FROM");

    const rootDomain = (env.PLATFORM_ROOT_DOMAIN || "").trim();
    const appUrl = (env.APP_URL || requestOrigin || "http://localhost:3000").replace(/\/+$/, "");
    const domainLive = Boolean(rootDomain && !rootDomain.includes("localhost"));

    const workerSecretSet = isEnvSet(env, "INTERNAL_WORKER_SECRET");
    const firestoreLive = PersistentStoreService.isRemoteFirestoreConfigured();
    const storageSecretSet = prodReport.checks.storageSigningSecretConfigured;

    const pillars: GoLiveReadinessPillar[] = [
      {
        id: "stripe_payments",
        title: "Plăți Recurente & Webhooks (Stripe)",
        status: stripeLiveMode
          ? "production_ready"
          : stripeSecretSet && !stripeWebhookSet
            ? "action_required"
            : "mock_ready",
        modeLabel: stripeLiveMode
          ? "Stripe Live / Test"
          : stripeSecretSet
            ? "Incomplet (lipsește webhook)"
            : "Mock Checkout Activ",
        summary: stripeLiveMode
          ? "Stripe Checkout, Customer Portal și semnătura webhook HMAC sunt configurate."
          : stripeSecretSet
            ? "STRIPE_SECRET_KEY este configurat, dar lipsește STRIPE_WEBHOOK_SECRET pentru verificarea evenimentelor."
            : "Rulează în modul sigur Mock Checkout (fără cont extern). Adăugați cheile Stripe pentru încasări reale cu cardul.",
        actionHint: stripeLiveMode
          ? undefined
          : "Configurați STRIPE_SECRET_KEY și STRIPE_WEBHOOK_SECRET în variabilele de producție și înregistrați webhook-ul de mai jos.",
        connectorId: "stripe",
      },
      {
        id: "fiscal_invoicing",
        title: "Facturare Fiscală & PDF A4 (SmartBill / Intern)",
        status: smartBillLive ? "production_ready" : "mock_ready",
        modeLabel: smartBillLive ? "SmartBill Cloud API" : "Generator Intern PDF A4",
        summary: smartBillLive
          ? `SmartBill Cloud este conectat (seria ${invoiceStatus.invoiceSeries}) pentru emiterea automată cu TVA 19%.`
          : `Generatorul intern PDF A4 este operațional (seria ${invoiceStatus.invoiceSeries}). ${issuerSet ? "Datele fiscale ale emitentului sunt configurate." : "Configurați INVOICE_ISSUER_* sau cheile SmartBill pentru facturare fiscală live."}`,
        actionHint: smartBillLive
          ? undefined
          : "Opțional: setați SMARTBILL_EMAIL, SMARTBILL_TOKEN și SMARTBILL_CIF pentru sincronizare automată SmartBill/e-Factura.",
        connectorId: "smartbill",
      },
      {
        id: "transactional_emails",
        title: "Email-uri Tranzacționale (Resend)",
        status: resendLive && emailFromSet ? "production_ready" : "mock_ready",
        modeLabel: resendLive ? "Resend Live API" : "Jurnal Simulat (Mock)",
        summary: resendLive
          ? `Expediere live activă prin Resend de la ${emailStatus.fromAddress}.`
          : "Toate notificările (onboarding, trial, facturi, anulări) sunt înregistrate complet în jurnalul platformei fără chei externe.",
        actionHint: resendLive
          ? undefined
          : "Adăugați RESEND_API_KEY și un expeditor verificat în EMAIL_FROM pentru livrarea reală în inbox.",
        connectorId: "resend",
      },
      {
        id: "tenant_domains",
        title: "Subdomenii Agenții & Domenii Custom (DNS)",
        status: domainLive ? "production_ready" : "mock_ready",
        modeLabel: domainLive ? `*.${rootDomain}` : "Domeniu Local / Preview",
        summary: domainLive
          ? `Domeniul rădăcină ${rootDomain} și verificarea TXT/CNAME pentru domenii proprii sunt configurate.`
          : "Verificarea TXT/CNAME este pregătită; pentru subdomenii live setați PLATFORM_ROOT_DOMAIN și înregistrarea wildcard DNS.",
        actionHint: domainLive
          ? undefined
          : "Configurați PLATFORM_ROOT_DOMAIN (ex: brokr.ro) și DNS wildcard (*.brokr.ro) către Cloud Run.",
        connectorId: "dns",
      },
      {
        id: "lifecycle_automation",
        title: "Automatizare Trial, Grație & Suspendare",
        status: workerSecretSet ? "production_ready" : "mock_ready",
        modeLabel: workerSecretSet ? "Cron Securizat Pregătit" : "Rulare Manuală / Dev",
        summary: lastSweep
          ? `Ultimul sweep a evaluat ${lastSweep.evaluatedCount} abonamente la ${new Date(lastSweep.executedAt).toLocaleString("ro-RO")}.`
          : "Motorul de tranziție Trial → Grație 7 zile → Suspendare este activ și poate fi apelat zilnic prin Cloud Scheduler.",
        actionHint: workerSecretSet
          ? undefined
          : "Setați INTERNAL_WORKER_SECRET și programați un job zilnic POST /internal/workers/subscription-lifecycle.",
        connectorId: "pdf_engine",
      },
      {
        id: "persistence_security",
        title: "Persistență Firestore & Securitate Multi-Tenant",
        status:
          firestoreLive && prodReport.checks.mockBillingBlocked
            ? "production_ready"
            : "mock_ready",
        modeLabel: firestoreLive ? "Cloud Firestore Activ" : "Stocare Locală Dev",
        summary: firestoreLive
          ? `Persistența Cloud Firestore este activă${storageSecretSet ? " și semnarea link-urilor de stocare este configurată" : ""}.`
          : "În modul dev/test aplicația folosește stocarea persistentă locală cu izolare strictă pe tenantId.",
        actionHint: firestoreLive
          ? undefined
          : "În producție, activați USE_GCP_METADATA_AUTH=true și verificați rolul Service Account pe Firestore și GCS.",
      },
    ];

    const envStatus: GoLiveEnvVarStatus[] = [
      {
        name: "STRIPE_SECRET_KEY",
        group: "payments",
        configured: stripeSecretSet,
        requiredForLive: true,
        description: "Cheie secretă Stripe API pentru Checkout și abonamente recurente.",
      },
      {
        name: "STRIPE_WEBHOOK_SECRET",
        group: "payments",
        configured: stripeWebhookSet,
        requiredForLive: true,
        description: "Secret semnare webhook Stripe (whsec_...) pentru verificarea criptografică.",
      },
      {
        name: "SMARTBILL_TOKEN",
        group: "invoicing",
        configured: isEnvSet(env, "SMARTBILL_TOKEN") && isEnvSet(env, "SMARTBILL_EMAIL") && isEnvSet(env, "SMARTBILL_CIF"),
        requiredForLive: false,
        description: "Credențiale SmartBill Cloud (Email + Token + CIF) — opțional, cu fallback PDF A4 intern.",
      },
      {
        name: "INVOICE_ISSUER_CUI",
        group: "invoicing",
        configured: issuerSet,
        requiredForLive: true,
        description: "Denumirea și CUI-ul firmei furnizoare brokr afișate pe facturile emise.",
      },
      {
        name: "RESEND_API_KEY",
        group: "email",
        configured: resendLive,
        requiredForLive: true,
        description: "Cheie API Resend pentru livrarea reală a email-urilor tranzacționale.",
      },
      {
        name: "EMAIL_FROM",
        group: "email",
        configured: emailFromSet,
        requiredForLive: true,
        description: "Adresa verificată de expediere (ex: brokr. <billing@brokr.ro>).",
      },
      {
        name: "PLATFORM_ROOT_DOMAIN",
        group: "domains",
        configured: domainLive,
        requiredForLive: true,
        description: "Domeniul principal pentru subdomeniile agențiilor (ex: brokr.ro).",
      },
      {
        name: "INTERNAL_WORKER_SECRET",
        group: "security",
        configured: workerSecretSet,
        requiredForLive: true,
        description: "Secret autentificare Cloud Scheduler pentru rularea zilnică a regulilor de abonament.",
      },
      {
        name: "STORAGE_SIGNING_SECRET",
        group: "security",
        configured: storageSecretSet,
        requiredForLive: true,
        description: "Secret HMAC pentru link-uri semnate de descărcare documente/media.",
      },
    ];

    const productionReadyCount = pillars.filter((p) => p.status === "production_ready").length;
    const mockReadyCount = pillars.filter((p) => p.status === "mock_ready").length;
    const actionRequiredCount = pillars.filter((p) => p.status === "action_required").length;
    const totalPillars = pillars.length;
    const readinessScorePct = Math.round((productionReadyCount / totalPillars) * 100);

    return {
      generatedAt: new Date().toISOString(),
      environment: prodReport.environment,
      summary: {
        productionReadyCount,
        mockReadyCount,
        actionRequiredCount,
        totalPillars,
        readinessScorePct,
        productionReadyAll: productionReadyCount === totalPillars,
        mockReadyAll: actionRequiredCount === 0,
      },
      webhook: {
        endpointUrl: `${appUrl}/api/billing/webhook`,
        requiredEvents: [...REQUIRED_STRIPE_WEBHOOK_EVENTS],
        signingSecretConfigured: stripeWebhookSet,
      },
      lifecycleScheduler: {
        endpointPath: "/internal/workers/subscription-lifecycle",
        lastSweepAt: lastSweep?.executedAt || null,
        lastEvaluatedCount: lastSweep?.evaluatedCount || 0,
      },
      pillars,
      envStatus,
    };
  }

  /**
   * Executes a safe, strictly allowlisted diagnostic test for a commercial connector.
   * Never accepts user-supplied URLs and never returns raw credentials.
   */
  public static async testConnectorAsync(
    connector: DiagnosticConnectorId,
    actorEmail: string
  ): Promise<ConnectorDiagnosticResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();
    let result: ConnectorDiagnosticResult;

    if (connector === "stripe") {
      const stripeRes = await BillingManager.testStripeConnection();
      result = {
        connector,
        ok: stripeRes.ok,
        mode: stripeRes.mode,
        latencyMs: stripeRes.latencyMs,
        message: stripeRes.message,
        checkedAt,
      };
    } else if (connector === "smartbill") {
      const email = (process.env.SMARTBILL_EMAIL || "").trim();
      const token = (process.env.SMARTBILL_TOKEN || "").trim();
      const cif = (process.env.SMARTBILL_CIF || "").trim();
      if (!email || !token || !cif) {
        result = {
          connector,
          ok: true,
          mode: "mock",
          latencyMs: Date.now() - started,
          message:
            "SmartBill nu este configurat — platforma emite automat facturi A4 PDF prin generatorul intern.",
          checkedAt,
        };
      } else {
        try {
          const authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
          await axios.get(
            `https://ws.smartbill.ro/SBORO/api/series?cif=${encodeURIComponent(cif)}`,
            {
              headers: { Authorization: authHeader, Accept: "application/json" },
              timeout: 12_000,
            }
          );
          result = {
            connector,
            ok: true,
            mode: "live",
            latencyMs: Date.now() - started,
            message: `Conexiune SmartBill Cloud confirmată pentru CIF ${cif}.`,
            checkedAt,
          };
        } catch (err: any) {
          const status = err?.response?.status;
          result = {
            connector,
            ok: false,
            mode: "live",
            latencyMs: Date.now() - started,
            message: status
              ? `SmartBill API a răspuns cu codul HTTP ${status}. Verificați SMARTBILL_EMAIL, SMARTBILL_TOKEN și SMARTBILL_CIF.`
              : "Nu s-a putut stabili conexiunea cu SmartBill Cloud API.",
            checkedAt,
          };
        }
      }
    } else if (connector === "resend") {
      const apiKey = (process.env.RESEND_API_KEY || "").trim();
      if (!apiKey) {
        await TransactionalEmailService.sendAsync({
          tenantId: null,
          category: "diagnostic_test",
          to: actorEmail || "admin@brokr.ro",
          subject: "Test Diagnoză Email Tranzacțional brokr.",
          headline: "Test conectivitate email (Mod Simulat)",
          bodyLines: [
            "Sistemul de email-uri tranzacționale funcționează corect în modul simulat (fără RESEND_API_KEY).",
          ],
          metadata: { diagnostic: true },
        }).catch(() => {});
        result = {
          connector,
          ok: true,
          mode: "mock",
          latencyMs: Date.now() - started,
          message:
            "RESEND_API_KEY nu este configurat — email-ul de test a fost înregistrat în jurnalul simulat.",
          checkedAt,
        };
      } else {
        try {
          await axios.get("https://api.resend.com/domains", {
            headers: { Authorization: `Bearer ${apiKey}` },
            timeout: 10_000,
          });
          result = {
            connector,
            ok: true,
            mode: "live",
            latencyMs: Date.now() - started,
            message: "Conexiune Resend API confirmată (cheie validă și domenii accesibile).",
            checkedAt,
          };
        } catch (err: any) {
          const status = err?.response?.status;
          result = {
            connector,
            ok: false,
            mode: "live",
            latencyMs: Date.now() - started,
            message: status
              ? `Resend API a returnat HTTP ${status}. Verificați RESEND_API_KEY.`
              : "Conexiunea cu Resend API a eșuat.",
            checkedAt,
          };
        }
      }
    } else if (connector === "pdf_engine") {
      try {
        const sampleInvoice: AgencyInvoiceRecord = {
          id: "inv_diag_probe",
          tenantId: "ten_diagnostic",
          agencyName: "Diagnoză PDF brokr.",
          invoiceNumber: "DIAG-0001",
          series: "DIAG",
          sequenceNumber: 1,
          type: "proforma",
          status: "issued",
          currency: "EUR",
          planId: "plan_pro",
          planDisplayName: "PRO",
          billingInterval: "month",
          seatCount: 2,
          subtotalNet: 30,
          vatRate: 0.19,
          vatAmount: 5.7,
          totalGross: 35.7,
          issuer: InvoiceService.getIssuerSnapshot(),
          customer: {
            companyName: "Agentie Test S.R.L.",
            cui: "RO12345678",
            vatPayer: true,
            billingEmail: actorEmail || "test@brokr.ro",
          },
          lineItems: [
            {
              description: "Abonament PRO (2 agenți × 15 EUR)",
              unit: "agent",
              quantity: 2,
              unitPriceNet: 15,
              vatRate: 0.19,
              lineNet: 30,
              lineVat: 5.7,
              lineGross: 35.7,
            },
          ],
          provider: "mock_pdf",
          issuedAt: checkedAt,
          dueAt: checkedAt,
          paidAt: null,
          periodStart: checkedAt,
          periodEnd: checkedAt,
          createdAt: checkedAt,
          updatedAt: checkedAt,
        };
        const pdfBytes = await generateInvoicePdfBuffer(sampleInvoice);
        const validPdfHeader =
          pdfBytes.length > 500 && pdfBytes.subarray(0, 5).toString("ascii") === "%PDF-";
        result = {
          connector,
          ok: validPdfHeader,
          mode: "live",
          latencyMs: Date.now() - started,
          message: validPdfHeader
            ? `Generatorul intern A4 PDF este operațional (${(pdfBytes.length / 1024).toFixed(1)} KB generați).`
            : "Generatorul PDF nu a produs un antet PDF valid.",
          checkedAt,
        };
      } catch (err: any) {
        result = {
          connector,
          ok: false,
          mode: "live",
          latencyMs: Date.now() - started,
          message: err?.message || "Generatorul PDF A4 a întâmpinat o eroare.",
          checkedAt,
        };
      }
    } else {
      // connector === "dns"
      const rootDomain = (process.env.PLATFORM_ROOT_DOMAIN || "").trim();
      const targetCname = rootDomain || resolveEffectiveRootDomain() || "brokr.ro";
      if (!rootDomain || rootDomain.includes("localhost")) {
        result = {
          connector,
          ok: true,
          mode: "mock",
          latencyMs: Date.now() - started,
          message: `PLATFORM_ROOT_DOMAIN nu este setat pe domeniu public (țintă CNAME curentă: ${targetCname}).`,
          checkedAt,
        };
      } else {
        try {
          const addresses = await dns.resolve4(rootDomain).catch(() => [] as string[]);
          result = {
            connector,
            ok: addresses.length > 0,
            mode: "live",
            latencyMs: Date.now() - started,
            message:
              addresses.length > 0
                ? `Domeniul ${rootDomain} rezolvă corect DNS (${addresses.length} înregistrări A active, țintă CNAME: ${targetCname}).`
                : `Domeniul ${rootDomain} nu are încă înregistrări DNS A rezolvabile.`,
            checkedAt,
          };
        } catch {
          result = {
            connector,
            ok: false,
            mode: "live",
            latencyMs: Date.now() - started,
            message: `Nu s-a putut rezolva DNS pentru ${rootDomain}. Verificați zona DNS.`,
            checkedAt,
          };
        }
      }
    }

    await PlatformAuditLogRepository.record({
      action: "platform_connector_tested",
      actorId: actorEmail,
      actorEmail,
      targetType: "billing",
      targetId: connector,
      details: {
        connector,
        ok: result.ok,
        mode: result.mode,
        latencyMs: result.latencyMs,
      },
    }).catch(() => {});

    return result;
  }
}
