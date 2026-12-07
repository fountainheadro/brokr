import { auth } from '../lib/firebase';
import { crmApiClient } from '../core/crm/svc_crm-client';
import type {
  NotificationCategory,
  StoredNotificationType,
} from '../core/notifications/cfg_notifications';

export type { NotificationCategory, StoredNotificationType };

export interface Notification {
  id?: string;
  title: string;
  message: string;
  type: StoredNotificationType;
  entityId?: string;
  propertyId?: string;
  targetType?: 'lead' | 'property' | 'cerere' | 'viewing' | 'activity' | 'document' | 'contact';
  transactionType?: 'Vânzare' | 'Închiriere' | string;
  senderName?: string;
  senderRole?: 'super_admin' | 'agency_admin' | 'system' | string;
  dedupeKey?: string;
  url?: string;
  createdAt: any;
  read: boolean;
  userId: string;
}

const COLLECTION_NAME = 'notifications';

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }
  if (typeof localStorage !== 'undefined') {
    const previewToken = localStorage.getItem('brokr_preview_token');
    if (previewToken) {
      headers['x-preview-token'] = previewToken;
    }
  }
  return headers;
}

export const notificationsService = {
  getNotifications: (callback: (notifications: Notification[]) => void) => {
    if (!auth.currentUser) return () => {};
    return crmApiClient.subscribe<Notification>(COLLECTION_NAME, callback, {
      onlyMine: true,
      limit: 60,
      transform: (items) => items.slice(0, 50),
    });
  },

  markAsRead: async (notificationId: string) => {
    await crmApiClient.update<Notification>(COLLECTION_NAME, notificationId, { read: true });
  },

  markAllAsRead: async (notifications: Notification[]) => {
    const unread = notifications.filter((n) => !n.read && n.id);
    if (unread.length === 0) return;
    await Promise.all(
      unread.map((n) =>
        crmApiClient.update<Notification>(COLLECTION_NAME, n.id!, { read: true })
      )
    );
  },

  deleteNotification: async (notificationId: string) => {
    await crmApiClient.remove(COLLECTION_NAME, notificationId);
  },

  clearAll: async (notifications: Notification[]) => {
    const withIds = notifications.filter((n) => n.id);
    if (withIds.length === 0) return;
    await Promise.all(withIds.map((n) => crmApiClient.remove(COLLECTION_NAME, n.id!)));
  },

  addNotification: async (
    notification: Omit<Notification, 'id' | 'createdAt' | 'read' | 'userId'> & {
      targetUserId?: string;
    }
  ) => {
    if (!auth.currentUser) return;
    const { targetUserId, ...rest } = notification;
    await crmApiClient.create<Notification>(COLLECTION_NAME, {
      ...rest,
      read: false,
      userId: targetUserId || auth.currentUser.uid,
    });
  },

  sendAgencyBroadcast: async (payload: {
    title: string;
    message: string;
    targetUserIds?: string[];
  }): Promise<{ sentCount: number }> => {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/notifications/broadcast/agency', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || json?.error || 'Nu s-a putut trimite mesajul agenției.');
    }
    return { sentCount: Number(json.data?.sentCount || 0) };
  },

  sendPlatformBroadcast: async (payload: {
    title: string;
    message: string;
    tenantId?: string;
  }): Promise<{ sentCount: number; tenantCount: number }> => {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/notifications/broadcast/platform', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || json?.error || 'Nu s-a putut trimite mesajul platformei.');
    }
    return {
      sentCount: Number(json.data?.sentCount || 0),
      tenantCount: Number(json.data?.tenantCount || 0),
    };
  },
};
