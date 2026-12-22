import { crmApiClient } from "../core/crm/svc_crm-client";
import { apiFetchJson } from "../lib/apiAuth";
import {
  isCanonicalNotification,
  type NotificationCategory,
  type NotificationSubtype,
} from "../core/notifications/cfg_notifications";

export type NotificationTargetType =
  | "system"
  | "lead"
  | "cerere"
  | "proprietate"
  | "matching"
  | "calendar"
  | "document"
  | "contact"
  | "academie";

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: NotificationCategory;
  subtype: NotificationSubtype;
  read: boolean;
  createdAt: any;
  userId?: string;
  entityId?: string;
  propertyId?: string;
  cerereId?: string;
  contractId?: string;
  contactId?: string;
  guideId?: string;
  chapterId?: string;
  activityId?: string;
  activityDate?: string;
  activityHour?: string;
  matchingScope?: "rent" | "sale";
  transactionType?: string;
  targetType?: NotificationTargetType;
  senderName?: string;
  senderRole?: string;
  dedupeKey?: string;
  url?: string;
}

const NOTIFICATIONS_COLLECTION = "notifications";

export const notificationsService = {
  getNotifications: (callback: (notifications: Notification[]) => void) => {
    return crmApiClient.subscribe<Notification>(
      NOTIFICATIONS_COLLECTION,
      (items) => {
        // Strictly show only canonical notifications belonging to the new taxonomy
        callback(items.filter((item) => isCanonicalNotification(item)));
      },
      { onlyMine: true, limit: 100 }
    );
  },

  markAsRead: async (notificationId: string) => {
    try {
      await crmApiClient.update<Notification>(NOTIFICATIONS_COLLECTION, notificationId, {
        read: true,
      });
    } catch (error) {
      console.error("Error marking notification as read:", error);
    }
  },

  markAllAsRead: async (notifications: Notification[]) => {
    try {
      const unread = notifications.filter((n) => !n.read);
      await Promise.all(
        unread.map((n) =>
          crmApiClient.update<Notification>(NOTIFICATIONS_COLLECTION, n.id, { read: true })
        )
      );
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
    }
  },

  deleteNotification: async (notificationId: string) => {
    try {
      await crmApiClient.remove(NOTIFICATIONS_COLLECTION, notificationId);
    } catch (error) {
      console.error("Error deleting notification:", error);
    }
  },

  clearAll: async (notifications: Notification[]) => {
    try {
      await Promise.all(
        notifications.map((n) => crmApiClient.remove(NOTIFICATIONS_COLLECTION, n.id))
      );
    } catch (error) {
      console.error("Error clearing notifications:", error);
    }
  },

  addNotification: async (
    notification: Omit<Notification, "id" | "createdAt" | "read"> & { userId?: string }
  ) => {
    try {
      await crmApiClient.create<Notification>(NOTIFICATIONS_COLLECTION, {
        ...notification,
        read: false,
      });
    } catch (error) {
      console.error("Error adding notification:", error);
    }
  },

  sendSystemBroadcast: async (payload: {
    subtype:
      | "sistem_termeni"
      | "sistem_mentenanta"
      | "sistem_eroare"
      | "sistem_avertisment"
      | "sistem_informativ";
    title: string;
    message: string;
    tenantId?: string;
  }): Promise<{ sentCount: number; tenantCount?: number }> => {
    const res = await apiFetchJson<{
      success?: boolean;
      data?: { sentCount: number; tenantCount?: number };
      error?: { message?: string };
    }>("/api/notifications/broadcast/system", {
      method: "POST",
      body: payload,
    });
    if (!res?.success || !res.data) {
      throw new Error(res?.error?.message || "Nu s-a putut trimite notificarea de sistem.");
    }
    return res.data;
  },
};
