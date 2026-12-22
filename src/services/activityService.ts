import {
  collection,
  getDocs,
  limit as firestoreLimit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { entityIdService } from './entityIdService';
import { crmApiClient, getActiveCrmTenantId, hydrateEntityTimestamps } from '../core/crm/svc_crm-client';
import { getDefaultActivityReminders } from '../core/notifications/cfg_notifications';

export type ActivityType =
  | 'Apel'
  | 'Follow-up'
  | 'Întâlnire'
  | 'Prospectare'
  | 'Evaluare'
  | 'Fotografiere'
  | 'Vizionare'
  | 'Negociere'
  | 'Semnare'
  | 'Predare'
  | 'Administrativ'
  | 'Altele'
  | 'Semnare Contract'
  | 'Notă';

export const ACTIVITY_TYPES: ActivityType[] = [
  'Apel',
  'Follow-up',
  'Întâlnire',
  'Prospectare',
  'Evaluare',
  'Fotografiere',
  'Vizionare',
  'Negociere',
  'Semnare',
  'Predare',
  'Administrativ',
  'Altele',
];

export type ActivityStatus = 'Programată' | 'Realizată' | 'Anulată';

export interface Activity {
  id?: string;
  activityId?: string; // A1, A2, A1022...
  title?: string;
  type: ActivityType;
  propertyId?: string;
  propertyIds?: string[];
  clientId?: string;
  clientIds?: string[];
  clientName: string;
  clientPhone?: string;
  contacts?: Array<{ id: string; code: string; name: string; phone?: string }>;
  staffId?: string;
  staffName?: string;
  assignedUserId?: string;
  createdByUid?: string;
  createdByName?: string;
  reminders?: string[];
  customReminderAt?: string;
  customReminderMessage?: string;
  address?: string;
  ownerName?: string;
  ownerCode?: string;
  date: string;
  hour: string;
  status?: ActivityStatus;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

const ACTIVITIES_COLLECTION = 'activities';

const cleanUndefined = (obj: any): any => {
  const result: any = {};
  for (const key in obj) {
    if (obj[key] !== undefined) {
      result[key] = obj[key];
    }
  }
  return result;
};

export const activityService = {
  addActivity: async (data: Omit<Activity, 'id' | 'createdAt' | 'updatedAt'>) => {
    const activityId = data.activityId || (await entityIdService.getNextId('activity'));
    const resolvedType: ActivityType = data.type || 'Vizionare';
    const resolvedReminders = Array.isArray(data.reminders)
      ? data.reminders
      : getDefaultActivityReminders(resolvedType);
    const sanitized = cleanUndefined({
      ...data,
      activityId,
      type: resolvedType,
      status: data.status || 'Programată',
      reminders: resolvedReminders,
      createdByUid: data.createdByUid || auth.currentUser?.uid || undefined,
      createdByName: data.createdByName || auth.currentUser?.displayName || auth.currentUser?.email || undefined,
    });

    // Server creates in /tenants/{tenantId}/activities and mirrors to tenant-scoped tours & viewings
    const created = await crmApiClient.create<Activity>(ACTIVITIES_COLLECTION, sanitized);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('brokr:activities-changed'));
    }
    return created;
  },

  updateActivity: async (activityDocId: string, data: Partial<Activity>) => {
    await crmApiClient.update<Activity>(ACTIVITIES_COLLECTION, activityDocId, data);
  },

  deleteActivity: async (activityDocId: string) => {
    await crmApiClient.remove(ACTIVITIES_COLLECTION, activityDocId);
  },

  getActivity: async (activityDocId: string) => {
    return crmApiClient.getById<Activity>(ACTIVITIES_COLLECTION, activityDocId);
  },

  subscribeToPropertyActivities: (propertyId: string, callback: (activities: Activity[]) => void) => {
    return crmApiClient.subscribe<Activity>(ACTIVITIES_COLLECTION, callback, {
      propertyId,
      limit: 25,
    });
  },

  subscribeToAllActivities: (
    callback: (activities: Activity[]) => void,
    options?: { limit?: number }
  ) => {
    return crmApiClient.subscribe<Activity>(ACTIVITIES_COLLECTION, callback, {
      limit: options?.limit ?? 30,
    });
  },

  /**
   * Fetches only activities within an explicit [startDate, endDate] ISO date window (`YYYY-MM-DD`),
   * strictly bounded so calendar views never scan historical activities.
   */
  fetchActivitiesInDateRange: async (
    startDate: string,
    endDate: string,
    options?: { limit?: number; tenantId?: string }
  ): Promise<Activity[]> => {
    const tenantId = (options?.tenantId || getActiveCrmTenantId() || '').trim();
    if (!tenantId || !auth.currentUser) return [];
    const safeLimit = Math.min(150, Math.max(1, options?.limit ?? 100));
    try {
      const snap = await getDocs(
        query(
          collection(db, 'tenants', tenantId, ACTIVITIES_COLLECTION),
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
        }) as Activity
      );
    } catch (err) {
      console.warn('[activityService] fetchActivitiesInDateRange failed:', err);
      return [];
    }
  },
};
