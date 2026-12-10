import { BillingInterval, CurrencyCode } from "./typ_subscription";
import { TenantBillingProfile } from "../tenancy/typ_tenant-context";

export type InvoiceStatus = "draft" | "issued" | "paid" | "overdue" | "void";

export type InvoiceType = "fiscal" | "proforma";

export type InvoiceProviderType = "mock_pdf" | "smartbill" | "oblio" | "stripe";

export interface InvoiceLineItem {
  description: string;
  unit: string;
  quantity: number;
  unitPriceNet: number;
  vatRate: number;
  lineNet: number;
  lineVat: number;
  lineGross: number;
}

export interface InvoiceIssuerSnapshot {
  companyName: string;
  cui: string;
  regCom: string;
  address: string;
  bankName: string;
  iban: string;
  email: string;
}

export interface AgencyInvoiceRecord {
  id: string;
  invoiceNumber: string;
  series: string;
  sequenceNumber: number;
  tenantId: string;
  agencyName: string;
  subscriptionId?: string | null;
  type: InvoiceType;
  status: InvoiceStatus;
  billingInterval: BillingInterval;
  seatCount: number;
  planId: string;
  planDisplayName: string;
  currency: CurrencyCode;
  subtotalNet: number;
  vatRate: number;
  vatAmount: number;
  totalGross: number;
  lineItems: InvoiceLineItem[];
  issuer: InvoiceIssuerSnapshot;
  customer: TenantBillingProfile;
  provider: InvoiceProviderType;
  externalInvoiceId?: string | null;
  externalInvoiceUrl?: string | null;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
  periodStart: string;
  periodEnd: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceProviderAdapter {
  readonly providerName: InvoiceProviderType;
  isConfigured(): boolean;
  syncExternalInvoice(invoice: AgencyInvoiceRecord): Promise<{
    externalInvoiceId: string | null;
    externalInvoiceUrl: string | null;
  }>;
}
