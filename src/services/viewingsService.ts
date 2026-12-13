import {
  collection,
  getDocs,
  limit as firestoreLimit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { crmApiClient, getActiveCrmTenantId, hydrateEntityTimestamps } from '../core/crm/svc_crm-client';
import { entityIdService } from './entityIdService';

export interface Viewing {
  id?: string;
  activityId?: string; // A1, A2, A1234...
  propertyId: string;
  contactId: string;
  contactName: string;
  agentId?: string;
  agentName?: string;
  date: string;
  hour: string;
  createdAt: any;
  updatedAt: any;
}

const VIEWINGS_COLLECTION = 'viewings';

const cleanUndefined = (obj: any): any => {
  const result: any = {};
  for (const key in obj) {
    if (obj[key] !== undefined) {
      result[key] = obj[key];
    }
  }
  return result;
};

export const viewingsService = {
  addViewing: async (viewingData: Omit<Viewing, 'id' | 'createdAt' | 'updatedAt'>) => {
    const activityId = viewingData.activityId || (await entityIdService.getNextId('activity'));
    const sanitized = cleanUndefined({
      ...viewingData,
      activityId,
    });
    return crmApiClient.create<Viewing>(VIEWINGS_COLLECTION, sanitized);
  },

  subscribeToPropertyViewings: (propertyId: string, callback: (viewings: Viewing[]) => void) => {
    return crmApiClient.subscribe<Viewing>(VIEWINGS_COLLECTION, callback, {
      propertyId,
      limit: 25,
    });
  },

  subscribeToAllViewings: (
    callback: (viewings: Viewing[]) => void,
    options?: { limit?: number }
  ) => {
    return crmApiClient.subscribe<Viewing>(VIEWINGS_COLLECTION, callback, {
      limit: options?.limit ?? 30,
    });
  },

  /**
   * Fetches only viewings within an explicit [startDate, endDate] ISO date window (`YYYY-MM-DD`),
   * strictly bounded to `limit(100)` so calendar navigation never scans historical viewings.
   */
  fetchViewingsInDateRange: async (
    startDate: string,
    endDate: string,
    options?: { limit?: number; tenantId?: string }
  ): Promise<Viewing[]> => {
    const tenantId = (options?.tenantId || getActiveCrmTenantId() || '').trim();
    if (!tenantId || !auth.currentUser) return [];
    const safeLimit = Math.min(150, Math.max(1, options?.limit ?? 100));
    try {
      const snap = await getDocs(
        query(
          collection(db, 'tenants', tenantId, VIEWINGS_COLLECTION),
          where('date', '>=', startDate),
          where('date', '<=', endDate),
          orderBy('date', 'asc'),
          firestoreLimit(safeLimit)
        )
      );
      return snap.docs.map((d) =>
        hydrateEntityTimestamps({
          ...(d.data() as Record<string, any>),
          id: d.id,
        }) as Viewing
      );
    } catch (err) {
      console.warn('[viewingsService] fetchViewingsInDateRange failed:', err);
      return [];
    }
  },

  updateViewing: async (viewingId: string, data: Partial<Viewing>) => {
    const sanitized = cleanUndefined(data);
    return crmApiClient.update<Viewing>(VIEWINGS_COLLECTION, viewingId, sanitized);
  },

  deleteViewing: async (viewingId: string) => {
    await crmApiClient.remove(VIEWINGS_COLLECTION, viewingId);
  },
};
