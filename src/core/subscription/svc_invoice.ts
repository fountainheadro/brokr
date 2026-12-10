import crypto from "crypto";
import axios from "axios";
import {
  AgencyInvoiceRecord,
  InvoiceIssuerSnapshot,
  InvoiceLineItem,
  InvoiceProviderAdapter,
  InvoiceProviderType,
  InvoiceStatus,
  InvoiceType,
} from "./typ_invoice";
import { BillingInterval, CurrencyCode, DEFAULT_VAT_RATE } from "./typ_subscription";
import { InvoiceRepository } from "./repo_invoice";
import { SubscriptionRepository } from "./repo_subscription";
import { PlanRepository } from "./repo_plan";
import { computePerSeatBillingBreakdown } from "./svc_subscription-lifecycle";
import { TenantResolutionService } from "../tenancy/svc_tenant-resolution";
import { TenantBillingProfile } from "../tenancy/typ_tenant-context";
import { PlatformAuditLogRepository } from "../platform/repo_platform-audit-log";
import { TransactionalEmailService } from "../notifications/svc_transactional-email";
import { NotFoundError, ValidationError } from "../errors/app_error";
import { logger } from "../logger/logger";

function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

class MockPdfInvoiceProvider implements InvoiceProviderAdapter {
  public readonly providerName: InvoiceProviderType = "mock_pdf";

  public isConfigured(): boolean {
    return true;
  }

  public async syncExternalInvoice(invoice: AgencyInvoiceRecord) {
    return {
      externalInvoiceId: `mock_inv_${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "")}`,
      externalInvoiceUrl: null,
    };
  }
}

class SmartBillInvoiceProvider implements InvoiceProviderAdapter {
  public readonly providerName: InvoiceProviderType = "smartbill";

  public isConfigured(): boolean {
    return Boolean(
      (process.env.SMARTBILL_USERNAME || "").trim() &&
        (process.env.SMARTBILL_TOKEN || "").trim() &&
        (process.env.SMARTBILL_CIF || "").trim()
    );
  }

  public async syncExternalInvoice(invoice: AgencyInvoiceRecord) {
    if (!this.isConfigured() || process.env.NODE_ENV === "test") {
      return { externalInvoiceId: null, externalInvoiceUrl: null };
    }
    const username = (process.env.SMARTBILL_USERNAME || "").trim();
    const token = (process.env.SMARTBILL_TOKEN || "").trim();
    const companyVatCode = (process.env.SMARTBILL_CIF || "").trim();
    const authHeader = `Basic ${Buffer.from(`${username}:${token}`).toString("base64")}`;

    try {
      const endpoint =
        invoice.type === "proforma"
          ? "https://ws.smartbill.ro/SBORO/api/estimate"
          : "https://ws.smartbill.ro/SBORO/api/invoice";

      const res = await axios.post(
        endpoint,
        {
          companyVatCode,
          seriesName: invoice.series,
          issueDate: invoice.issuedAt.slice(0, 10),
          dueDate: invoice.dueAt.slice(0, 10),
          currency: invoice.currency,
          language: "RO",
          client: {
            name: invoice.customer.companyName || invoice.agencyName,
            vatCode: invoice.customer.cui || "",
            regCom: invoice.customer.regCom || "",
            address: invoice.customer.address || "",
            city: invoice.customer.city || "",
            county: invoice.customer.county || "",
            country: invoice.customer.country || "Romania",
            email: invoice.customer.billingEmail || "",
            isTaxPayer: Boolean(invoice.customer.vatPayer),
          },
          products: invoice.lineItems.map((line) => ({
            name: line.description,
            measuringUnitName: line.unit || "buc",
            currency: invoice.currency,
            quantity: line.quantity,
            price: line.unitPriceNet,
            isTaxIncluded: false,
            taxPercentage: Math.round(line.vatRate * 100),
          })),
        },
        {
          headers: {
            Authorization: authHeader,
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          timeout: 12_000,
        }
      );

      const extNumber = res.data?.number ? `${res.data?.series || invoice.series}-${res.data.number}` : null;
      return {
        externalInvoiceId: extNumber,
        externalInvoiceUrl: typeof res.data?.url === "string" ? res.data.url : null,
      };
    } catch (err: any) {
      logger.warn("SmartBill invoice sync failed; retaining local PDF invoice", {
        invoiceId: invoice.id,
        error: err?.response?.data?.errorText || err?.message || "SmartBill API error",
      });
      return { externalInvoiceId: null, externalInvoiceUrl: null };
    }
  }
}

export interface IssueInvoiceInput {
  tenantId: string;
  type?: InvoiceType;
  status?: InvoiceStatus;
  billingInterval: BillingInterval;
  seatCount: number;
  planId: string;
  planDisplayName: string;
  currency?: CurrencyCode;
  subtotalNet: number;
  vatRate?: number;
  lineItems?: InvoiceLineItem[];
  periodStart?: string;
  periodEnd?: string;
  dueDays?: number;
  notes?: string;
  actorEmail: string;
  sendEmail?: boolean;
}

export interface PlatformRevenueMetrics {
  mrrEurNet: number;
  arrEurNet: number;
  mrrEurGross: number;
  activePaidAgencies: number;
  trialAgencies: number;
  pastDueAgencies: number;
  suspendedAgencies: number;
  totalLicensedSeats: number;
  totalInvoicedGrossEur: number;
  totalPaidGrossEur: number;
  unpaidInvoicesCount: number;
}

export class InvoiceService {
  private static mockProvider = new MockPdfInvoiceProvider();
  private static smartBillProvider = new SmartBillInvoiceProvider();

  public static getActiveProvider(): InvoiceProviderAdapter {
    if (this.smartBillProvider.isConfigured()) {
      return this.smartBillProvider;
    }
    return this.mockProvider;
  }

  public static getProviderStatus() {
    const smartBillConfigured = this.smartBillProvider.isConfigured();
    return {
      activeProvider: this.getActiveProvider().providerName,
      smartBillConfigured,
      invoiceSeries: this.getDefaultSeries(),
      isDevelopmentMode: !smartBillConfigured,
    };
  }

  public static getDefaultSeries(): string {
    const raw = (process.env.INVOICE_SERIES || "BRK").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    return raw.slice(0, 8) || "BRK";
  }

  public static getIssuerSnapshot(): InvoiceIssuerSnapshot {
    return {
      companyName: (process.env.INVOICE_ISSUER_NAME || "BROKR REAL ESTATE PLATFORM S.R.L.").trim(),
      cui: (process.env.INVOICE_ISSUER_CUI || "RO48921034").trim(),
      regCom: (process.env.INVOICE_ISSUER_REGCOM || "J40/14220/2025").trim(),
      address: (process.env.INVOICE_ISSUER_ADDRESS || "Bd. Unirii nr. 45, Sector 3, București, România").trim(),
      bankName: (process.env.INVOICE_ISSUER_BANK || "Banca Transilvania").trim(),
      iban: (process.env.INVOICE_ISSUER_IBAN || "RO49BTRLEURCRT0000000001").trim(),
      email: (process.env.INVOICE_ISSUER_EMAIL || "facturare@brokr.ro").trim(),
    };
  }

  public static sanitizeBillingProfile(
    input: Partial<TenantBillingProfile> | undefined | null,
    fallbackAgencyName: string,
    fallbackEmail?: string
  ): TenantBillingProfile {
    const cleanStr = (v: unknown, maxLen: number) =>
      typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, maxLen) : "";

    const companyName = cleanStr(input?.companyName, 160) || fallbackAgencyName || "Agenție Imobiliară";
    const cui = cleanStr(input?.cui, 32).toUpperCase();
    const regCom = cleanStr(input?.regCom, 40).toUpperCase();
    const address = cleanStr(input?.address, 240);
    const city = cleanStr(input?.city, 80);
    const county = cleanStr(input?.county, 80);
    const country = cleanStr(input?.country, 60) || "România";
    const bankName = cleanStr(input?.bankName, 100);
    const iban = cleanStr(input?.iban, 42).toUpperCase().replace(/\s+/g, "");
    const billingEmail = cleanStr(input?.billingEmail, 180).toLowerCase() || (fallbackEmail || "");
    const vatPayer = typeof input?.vatPayer === "boolean" ? input.vatPayer : cui.startsWith("RO");

    if (billingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingEmail)) {
      throw new ValidationError("Adresa de email pentru facturare nu este validă.");
    }
    if (iban && !/^[A-Z]{2}[0-9A-Z]{12,34}$/.test(iban)) {
      throw new ValidationError("Codul IBAN introdus nu respectă formatul standard.");
    }

    return {
      companyName,
      cui,
      regCom,
      address,
      city,
      county,
      country,
      bankName,
      iban,
      vatPayer,
      billingEmail,
      updatedAt: new Date().toISOString(),
    };
  }

  public static async issueInvoiceAsync(input: IssueInvoiceInput): Promise<AgencyInvoiceRecord> {
    const tenant = TenantResolutionService.getTenantById(input.tenantId);
    const agencyName = tenant?.name || input.tenantId;
    const vatRate =
      typeof input.vatRate === "number" && input.vatRate >= 0 && input.vatRate <= 0.5
        ? input.vatRate
        : DEFAULT_VAT_RATE;
    const subtotalNet = roundMoney(Math.max(0, Number(input.subtotalNet) || 0));
    const vatAmount = roundMoney(subtotalNet * vatRate);
    const totalGross = roundMoney(subtotalNet + vatAmount);
    const seatCount = Math.max(1, Math.min(500, Math.round(Number(input.seatCount) || 1)));
    const currency: CurrencyCode = input.currency || "EUR";
    const type: InvoiceType = input.type === "proforma" ? "proforma" : "fiscal";
    const status: InvoiceStatus = input.status || (type === "proforma" ? "issued" : "paid");

    const now = new Date();
    const nowIso = now.toISOString();
    const year = now.getUTCFullYear();
    const series = type === "proforma" ? `${this.getDefaultSeries()}P` : this.getDefaultSeries();
    const sequenceNumber = InvoiceRepository.getNextSequenceNumber(series);
    const invoiceNumber = `${series}-${year}-${String(sequenceNumber).padStart(4, "0")}`;

    const dueDays = Math.max(0, Math.min(90, Number(input.dueDays ?? (status === "paid" ? 0 : 14))));
    const dueAt = new Date(now.getTime() + dueDays * 24 * 60 * 60 * 1000).toISOString();

    const periodStart = input.periodStart || nowIso;
    const periodEndDate = new Date(periodStart);
    if (input.billingInterval === "year") {
      periodEndDate.setFullYear(periodEndDate.getFullYear() + 1);
    } else {
      periodEndDate.setMonth(periodEndDate.getMonth() + 1);
    }
    const periodEnd = input.periodEnd || periodEndDate.toISOString();

    const lineItems: InvoiceLineItem[] =
      Array.isArray(input.lineItems) && input.lineItems.length > 0
        ? input.lineItems
        : [
            {
              description: `${input.planDisplayName} (${
                input.billingInterval === "year" ? "Facturare anuală" : "Facturare lunară"
              })`,
              unit: "agent",
              quantity: seatCount,
              unitPriceNet: roundMoney(subtotalNet / seatCount),
              vatRate,
              lineNet: subtotalNet,
              lineVat: vatAmount,
              lineGross: totalGross,
            },
          ];

    const customer: TenantBillingProfile = tenant?.billingProfile
      ? {
          ...tenant.billingProfile,
          companyName: tenant.billingProfile.companyName || agencyName,
          billingEmail: tenant.billingProfile.billingEmail || tenant.branding?.contactEmail || "",
        }
      : {
          companyName: agencyName,
          cui: "",
          vatPayer: true,
          billingEmail: tenant?.branding?.contactEmail || "",
          country: "România",
        };

    const activeProvider = this.getActiveProvider();
    const draftRecord: AgencyInvoiceRecord = {
      id: `inv_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      invoiceNumber,
      series,
      sequenceNumber,
      tenantId: input.tenantId,
      agencyName,
      subscriptionId: `sub_${input.tenantId}`,
      type,
      status,
      billingInterval: input.billingInterval,
      seatCount,
      planId: input.planId,
      planDisplayName: input.planDisplayName,
      currency,
      subtotalNet,
      vatRate,
      vatAmount,
      totalGross,
      lineItems,
      issuer: this.getIssuerSnapshot(),
      customer,
      provider: activeProvider.providerName,
      externalInvoiceId: null,
      externalInvoiceUrl: null,
      issuedAt: nowIso,
      dueAt,
      paidAt: status === "paid" ? nowIso : null,
      periodStart,
      periodEnd,
      notes: input.notes?.trim().slice(0, 400) || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const synced = await activeProvider.syncExternalInvoice(draftRecord);
    const saved = await InvoiceRepository.saveAsync({
      ...draftRecord,
      externalInvoiceId: synced.externalInvoiceId,
      externalInvoiceUrl: synced.externalInvoiceUrl,
    });

    await PlatformAuditLogRepository.record({
      action: "agency_invoice_issued",
      actorId: input.actorEmail,
      actorEmail: input.actorEmail,
      targetType: "billing",
      targetId: saved.id,
      targetName: saved.invoiceNumber,
      tenantId: saved.tenantId,
      details: {
        invoiceNumber: saved.invoiceNumber,
        type: saved.type,
        status: saved.status,
        subtotalNet: saved.subtotalNet,
        vatAmount: saved.vatAmount,
        totalGross: saved.totalGross,
        currency: saved.currency,
        seatCount: saved.seatCount,
      },
    }).catch(() => {});

    const recipientEmail = saved.customer.billingEmail || tenant?.branding?.contactEmail || "";
    if (input.sendEmail !== false && recipientEmail) {
      await TransactionalEmailService.sendAsync({
        tenantId: saved.tenantId,
        category: saved.status === "paid" ? "payment_succeeded" : "invoice_issued",
        to: recipientEmail,
        subject:
          saved.type === "proforma"
            ? `Factură proformă ${saved.invoiceNumber} — ${saved.agencyName}`
            : `Factură ${saved.invoiceNumber} (${saved.totalGross.toFixed(2)} ${saved.currency}) — brokr.`,
        headline:
          saved.status === "paid"
            ? `Plata a fost confirmată — Factura ${saved.invoiceNumber}`
            : `A fost emisă ${saved.type === "proforma" ? "factura proformă" : "factura"} ${saved.invoiceNumber}`,
        bodyLines: [
          `Agenție: ${saved.agencyName}`,
          `Plan / Pachet: ${saved.planDisplayName} (${saved.seatCount} ${saved.seatCount === 1 ? "agent" : "agenți"})`,
          `Valoare netă: ${saved.subtotalNet.toFixed(2)} ${saved.currency} | TVA (${Math.round(saved.vatRate * 100)}%): ${saved.vatAmount.toFixed(2)} ${saved.currency} | Total: ${saved.totalGross.toFixed(2)} ${saved.currency}`,
          `Puteți descărca oricând factura în format PDF din panoul Administrare Agenție -> Abonament.`,
        ],
        metadata: {
          invoiceId: saved.id,
          invoiceNumber: saved.invoiceNumber,
          totalGross: saved.totalGross,
          status: saved.status,
        },
      }).catch(() => {});
    }

    return saved;
  }

  public static async updateInvoiceStatusAsync(
    invoiceId: string,
    status: InvoiceStatus,
    actorEmail: string
  ): Promise<AgencyInvoiceRecord> {
    const allowed: InvoiceStatus[] = ["draft", "issued", "paid", "overdue", "void"];
    if (!allowed.includes(status)) {
      throw new ValidationError(`Status factură invalid: ${status}`);
    }

    const existing = await InvoiceRepository.findByIdAsync(invoiceId);
    if (!existing) {
      throw new NotFoundError("Factura", invoiceId);
    }

    const updated = await InvoiceRepository.updateStatusAsync(invoiceId, status);
    if (!updated) {
      throw new NotFoundError("Factura", invoiceId);
    }

    await PlatformAuditLogRepository.record({
      action: "agency_invoice_status_updated",
      actorId: actorEmail,
      actorEmail,
      targetType: "billing",
      targetId: updated.id,
      targetName: updated.invoiceNumber,
      tenantId: updated.tenantId,
      details: {
        previousStatus: existing.status,
        newStatus: updated.status,
        totalGross: updated.totalGross,
      },
    }).catch(() => {});

    return updated;
  }

  public static async computePlatformRevenueMetricsAsync(): Promise<PlatformRevenueMetrics> {
    const subscriptions = SubscriptionRepository.list();
    const invoices = await InvoiceRepository.listAllAsync(200);

    let mrrEurNet = 0;
    let activePaidAgencies = 0;
    let trialAgencies = 0;
    let pastDueAgencies = 0;
    let suspendedAgencies = 0;
    let totalLicensedSeats = 0;

    for (const sub of subscriptions) {
      const seats = Math.max(1, Number(sub.seatCount || 1));
      if (sub.status === "active") {
        activePaidAgencies++;
        totalLicensedSeats += seats;
        const plan = PlanRepository.findById(sub.planId);
        if (plan) {
          const breakdown = computePerSeatBillingBreakdown({
            unitPriceMonthly: plan.priceMonthly,
            unitPriceAnnual: plan.priceAnnual,
            billingInterval: sub.billingInterval,
            seatCount: seats,
            vatRate: plan.vatRate ?? DEFAULT_VAT_RATE,
            currency: plan.currency,
          });
          const monthlyNet =
            sub.billingInterval === "year"
              ? roundMoney(breakdown.subtotalNet / 12)
              : breakdown.subtotalNet;
          mrrEurNet = roundMoney(mrrEurNet + monthlyNet);
        }
      } else if (sub.status === "trialing") {
        trialAgencies++;
        totalLicensedSeats += seats;
      } else if (sub.status === "past_due") {
        pastDueAgencies++;
      } else if (sub.status === "suspended") {
        suspendedAgencies++;
      }
    }

    let totalInvoicedGrossEur = 0;
    let totalPaidGrossEur = 0;
    let unpaidInvoicesCount = 0;

    for (const inv of invoices) {
      if (inv.status === "void" || inv.status === "draft") continue;
      totalInvoicedGrossEur = roundMoney(totalInvoicedGrossEur + Number(inv.totalGross || 0));
      if (inv.status === "paid") {
        totalPaidGrossEur = roundMoney(totalPaidGrossEur + Number(inv.totalGross || 0));
      } else if (inv.status === "issued" || inv.status === "overdue") {
        unpaidInvoicesCount++;
      }
    }

    return {
      mrrEurNet,
      arrEurNet: roundMoney(mrrEurNet * 12),
      mrrEurGross: roundMoney(mrrEurNet * (1 + DEFAULT_VAT_RATE)),
      activePaidAgencies,
      trialAgencies,
      pastDueAgencies,
      suspendedAgencies,
      totalLicensedSeats,
      totalInvoicedGrossEur,
      totalPaidGrossEur,
      unpaidInvoicesCount,
    };
  }
}
