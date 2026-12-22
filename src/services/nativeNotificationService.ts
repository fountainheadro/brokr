import { getToken, onMessage } from "firebase/messaging";
import { getFCM } from "../lib/firebase";
import { apiFetchJson } from "../lib/apiAuth";
import {
  createDefaultNotificationPreferences,
  isNotificationEnabledInPreferences,
  normalizeNotificationPreferences,
  stripNotificationTagBrackets,
  type NotificationCategory,
  type NotificationPreferences,
  type NotificationSubtype,
} from "../core/notifications/cfg_notifications";

export type { NotificationPreferences };

const PREFS_STORAGE_PREFIX = "brokr_notification_preferences_v2";
const PREFS_CHANGED_EVENT = "brokr:notification-preferences-changed";

let activePrefsUserKey = "anon";

function getPrefsStorageKey(userId?: string): string {
  const key = (userId || activePrefsUserKey || "anon").trim() || "anon";
  return `${PREFS_STORAGE_PREFIX}::${key}`;
}

export const nativeNotificationService = {
  setActiveUser: (userId?: string | null): void => {
    activePrefsUserKey = (userId || "anon").trim() || "anon";
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT));
    }
  },

  isSupported: (): boolean => {
    return typeof window !== "undefined" && "Notification" in window;
  },

  getPermission: (): NotificationPermission => {
    if (!nativeNotificationService.isSupported()) return "denied";
    return Notification.permission;
  },

  requestPermission: async (): Promise<NotificationPermission> => {
    if (!nativeNotificationService.isSupported()) return "denied";
    try {
      const permission = await Notification.requestPermission();
      return permission;
    } catch (error) {
      console.error("Failed to request native notification permission:", error);
      return "denied";
    }
  },

  getPreferences: (userId?: string): NotificationPreferences => {
    try {
      const saved = localStorage.getItem(getPrefsStorageKey(userId));
      if (saved) {
        return normalizeNotificationPreferences(JSON.parse(saved));
      }
    } catch {
      // fallback to default
    }
    return createDefaultNotificationPreferences();
  },

  savePreferences: (prefs: NotificationPreferences, userId?: string): void => {
    try {
      const normalized = normalizeNotificationPreferences(prefs);
      localStorage.setItem(getPrefsStorageKey(userId), JSON.stringify(normalized));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT));
      }
    } catch (e) {
      console.error("Failed to save notification preferences:", e);
    }
  },

  subscribePreferencesChange: (listener: () => void): (() => void) => {
    if (typeof window === "undefined") return () => {};
    window.addEventListener(PREFS_CHANGED_EVENT, listener);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, listener);
  },

  isTypeEnabled: (
    categoryOrNotification:
      | NotificationCategory
      | { type?: string; subtype?: string },
    subtype?: NotificationSubtype,
    userId?: string
  ): boolean => {
    const prefs = nativeNotificationService.getPreferences(userId);
    if (typeof categoryOrNotification === "string") {
      if (prefs.muteAll) return false;
      if (prefs.categories[categoryOrNotification] === false) return false;
      if (subtype && prefs.subtypes[subtype] === false) return false;
      return true;
    }
    return isNotificationEnabledInPreferences(prefs, categoryOrNotification);
  },

  playAlertSound: (): void => {
    try {
      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      const audioCtx = new AudioContextClass();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(587.33, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.12);

      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.15, audioCtx.currentTime + 0.03);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.4);
    } catch {
      // Browser autoplay policies might block audio without prior user interaction
    }
  },

  triggerNativeNotification: async (
    title: string,
    body: string,
    options?: {
      type?: NotificationCategory;
      subtype?: NotificationSubtype;
      tag?: string;
      url?: string;
      icon?: string;
      force?: boolean;
      onClick?: () => void;
    }
  ): Promise<boolean> => {
    if (!nativeNotificationService.isSupported()) return false;
    if (Notification.permission !== "granted") return false;

    if (!options?.force && options?.type) {
      const enabled = nativeNotificationService.isTypeEnabled(
        options.type,
        options.subtype
      );
      if (!enabled) return false;
    }

    const cleanBody = stripNotificationTagBrackets(body);

    const notifOptions: NotificationOptions = {
      body: cleanBody,
      icon: options?.icon || "/icon-192.png",
      badge: "/icon-192.png",
      tag: options?.tag || `brokr-notif-${Date.now()}`,
      silent: false,
      data: { url: options?.url || "/" },
      requireInteraction: false,
    };

    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        if (registration && registration.showNotification) {
          await registration.showNotification(title, notifOptions);
          return true;
        }
      }

      const notif = new Notification(title, notifOptions);
      notif.onclick = () => {
        window.focus();
        if (options?.onClick) {
          options.onClick();
        } else if (options?.url) {
          window.location.href = options.url;
        }
        notif.close();
      };
      return true;
    } catch (error) {
      console.error("Failed to show native OS notification:", error);
      return false;
    }
  },

  registerFCMToken: async (
    userId: string,
    email?: string | null
  ): Promise<string | null> => {
    try {
      if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
      if (Notification.permission !== "granted") return null;

      const messaging = await getFCM();
      if (!messaging) return null;

      const registration = await navigator.serviceWorker.ready;
      const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;

      const currentToken = await getToken(messaging, {
        serviceWorkerRegistration: registration,
        ...(vapidKey ? { vapidKey } : {}),
      });

      if (currentToken) {
        await apiFetchJson("/api/notifications/register-token", {
          method: "POST",
          body: {
            token: currentToken,
            userId,
            email: email || undefined,
          },
        });
        return currentToken;
      }
      return null;
    } catch (err) {
      console.warn(
        "[FCM Registration] Background push token could not be fetched:",
        err
      );
      return null;
    }
  },

  listenToForegroundFCM: (callback: (payload: any) => void): (() => void) => {
    let unsub: (() => void) | null = null;
    getFCM().then((messaging) => {
      if (!messaging) return;
      unsub = onMessage(messaging, (payload) => {
        callback(payload);
      });
    });
    return () => {
      if (unsub) unsub();
    };
  },
};
