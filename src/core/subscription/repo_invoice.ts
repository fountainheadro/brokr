import { AgencyInvoiceRecord, InvoiceStatus } from "./typ_invoice";
import { PersistentStoreService } from "../database/svc_persistent-store";

const COL_INVOICES = "agency_invoices";

export class InvoiceRepository {
  public static listAll(): AgencyInvoiceRecord[] {
    const items = Object.values(PersistentStoreService.getAll<AgencyInvoiceRecord>(COL_INVOICES) || {});
    return items
      .filter((item) => Boolean(item && item.id && item.tenantId))
      .sort((a, b) => Date.parse(b.issuedAt || b.createdAt) - Date.parse(a.issuedAt || a.createdAt));
  }

  public static async listAllAsync(limit = 100): Promise<AgencyInvoiceRecord[]> {
    const capped = Math.min(200, Math.max(1, Math.round(limit)));
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteRunQueryAtPath<AgencyInvoiceRecord>("", {
          from: [{ collectionId: COL_INVOICES }],
          orderBy: [{ field: { fieldPath: "issuedAt" }, direction: "DESCENDING" }],
          limit: capped,
        });
        for (const row of remote) {
          if (row.data?.id) {
            PersistentStoreService.setCacheOnly(COL_INVOICES, row.data.id, row.data);
          }
        }
      } catch {
        // Fallback to cached records if Firestore query index or creds are unavailable
      }
    }
    return this.listAll().slice(0, capped);
  }

  public static async listByTenantIdAsync(tenantId: string, limit = 50): Promise<AgencyInvoiceRecord[]> {
    const capped = Math.min(100, Math.max(1, Math.round(limit)));
    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteRunQueryAtPath<AgencyInvoiceRecord>("", {
          from: [{ collectionId: COL_INVOICES }],
          where: {
            fieldFilter: {
              field: { fieldPath: "tenantId" },
              op: "EQUAL",
              value: { stringValue: tenantId },
            },
          },
          limit: capped,
        });
        for (const row of remote) {
          if (row.data?.id) {
            PersistentStoreService.setCacheOnly(COL_INVOICES, row.data.id, row.data);
          }
        }
      } catch {
        // Fallback to in-memory cache
      }
    }
    return this.listAll()
      .filter((inv) => inv.tenantId === tenantId)
      .slice(0, capped);
  }

  public static async findByIdAsync(invoiceId: string): Promise<AgencyInvoiceRecord | null> {
    if (!invoiceId || !/^[a-zA-Z0-9_-]{3,128}$/.test(invoiceId)) {
      return null;
    }
    const cached = PersistentStoreService.get<AgencyInvoiceRecord>(COL_INVOICES, invoiceId);
    if (cached) return cached;

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        const remote = await PersistentStoreService.remoteGetAtPath<AgencyInvoiceRecord>(
          `${COL_INVOICES}/${invoiceId}`
        );
        if (remote?.id) {
          PersistentStoreService.setCacheOnly(COL_INVOICES, remote.id, remote);
          return remote;
        }
      } catch {
        // Ignore remote lookup failure
      }
    }
    return null;
  }

  public static getNextSequenceNumber(series: string): number {
    const all = this.listAll().filter((inv) => inv.series === series);
    if (all.length === 0) return 1;
    const maxSeq = all.reduce((max, inv) => Math.max(max, Number(inv.sequenceNumber) || 0), 0);
    return maxSeq + 1;
  }

  public static async saveAsync(record: AgencyInvoiceRecord): Promise<AgencyInvoiceRecord> {
    const updated: AgencyInvoiceRecord = {
      ...record,
      updatedAt: new Date().toISOString(),
    };

    if (process.env.NODE_ENV !== "test" && PersistentStoreService.isRemoteFirestoreConfigured()) {
      try {
        await PersistentStoreService.remoteSetAtPath(`${COL_INVOICES}/${updated.id}`, updated);
        PersistentStoreService.setCacheOnly(COL_INVOICES, updated.id, updated);
        return updated;
      } catch {
        // Fall through to cache store if caller lacks write permission in dev simulation
      }
    }

    PersistentStoreService.set(COL_INVOICES, updated.id, updated);
    return updated;
  }

  public static async updateStatusAsync(
    invoiceId: string,
    status: InvoiceStatus,
    paidAt?: string | null
  ): Promise<AgencyInvoiceRecord | null> {
    const existing = await this.findByIdAsync(invoiceId);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const updated: AgencyInvoiceRecord = {
      ...existing,
      status,
      paidAt:
        status === "paid"
          ? paidAt || existing.paidAt || nowIso
          : status === "void"
            ? existing.paidAt
            : null,
      updatedAt: nowIso,
    };
    return this.saveAsync(updated);
  }
}
