import { auth, getFCM, isCrossOriginIframeContext } from '../lib/firebase';
import { crmApiClient } from '../core/crm/svc_crm-client';

// Notification Categories supported by the application
export interface NotificationPreferences {
  platforma: boolean;  // Messages sent by Super Admin
  agentie: boolean;    // Messages sent by Agency Admin
  activitati: boolean; // Activity reminders (created by or assigned to user)
  documente: boolean;  // Document signed by each party
  inchirieri: boolean; // Rental lead, cerere, or property assigned to user
  vanzari: boolean;    // Sales lead, cerere, or property assigned to user
  muteAll: boolean;    // Option to silence all native sounds & toasts
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  platforma: true,
  agentie: true,
  activitati: true,
  documente: true,
  inchirieri: true,
  vanzari: true,
  muteAll: false,
};

export const nativeNotificationService = {
  // Retrieve saved categories preferences from localStorage (migrating legacy keys seamlessly)
  getPreferences(): NotificationPreferences {
    try {
      const stored = localStorage.getItem('brokr_notification_preferences');
      if (stored) {
        const parsed = JSON.parse(stored) as Record<string, any>;
        return {
          platforma: typeof parsed.platforma === 'boolean' ? parsed.platforma : (typeof parsed.system === 'boolean' ? parsed.system : DEFAULT_PREFERENCES.platforma),
          agentie: typeof parsed.agentie === 'boolean' ? parsed.agentie : (typeof parsed.system === 'boolean' ? parsed.system : DEFAULT_PREFERENCES.agentie),
          activitati: typeof parsed.activitati === 'boolean' ? parsed.activitati : (typeof parsed.viewings === 'boolean' ? parsed.viewings : DEFAULT_PREFERENCES.activitati),
          documente: typeof parsed.documente === 'boolean' ? parsed.documente : DEFAULT_PREFERENCES.documente,
          inchirieri: typeof parsed.inchirieri === 'boolean' ? parsed.inchirieri : (typeof parsed.leads === 'boolean' ? parsed.leads : DEFAULT_PREFERENCES.inchirieri),
          vanzari: typeof parsed.vanzari === 'boolean' ? parsed.vanzari : (typeof parsed.leads === 'boolean' ? parsed.leads : DEFAULT_PREFERENCES.vanzari),
          muteAll: typeof parsed.muteAll === 'boolean' ? parsed.muteAll : DEFAULT_PREFERENCES.muteAll,
        };
      }
    } catch (e) {
      console.error('[NotificationService] Failed to read settings from localStorage:', e);
    }
    return DEFAULT_PREFERENCES;
  },

  // Persist categories preferences to localStorage
  savePreferences(prefs: NotificationPreferences) {
    try {
      localStorage.setItem('brokr_notification_preferences', JSON.stringify(prefs));
    } catch (e) {
      console.error('[NotificationService] Failed to persist settings to localStorage:', e);
    }
  },

  // Get current browser Notifications API permission status
  getNotificationPermission(): NotificationPermission {
    if (!('Notification' in window)) {
      return 'denied';
    }
    return Notification.permission;
  },

  // Request browser Notification API permission
  async requestPermission(): Promise<NotificationPermission> {
    if (!('Notification' in window)) {
      console.warn('[NotificationService] Standard Notifications API not supported in this browser.');
      return 'denied';
    }

    return Notification.requestPermission();
  },

  // Wait for a ServiceWorkerRegistration to become active (avoiding Firebase SDK's default-SW collision/timeout)
  async ensureMessagingServiceWorker(
    existingRegistration?: ServiceWorkerRegistration | null
  ): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || isCrossOriginIframeContext()) {
      return null;
    }

    try {
      let registration = existingRegistration || null;

      if (!registration) {
        const rootReg = await navigator.serviceWorker.getRegistration('/');
        const scriptUrl =
          rootReg?.active?.scriptURL ||
          rootReg?.waiting?.scriptURL ||
          rootReg?.installing?.scriptURL ||
          '';
        if (rootReg && scriptUrl.includes('firebase-messaging-sw.js')) {
          registration = rootReg;
        }
      }

      if (!registration) {
        registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
          scope: '/',
        });
      }

      if (registration.active) {
        return registration;
      }

      const pendingWorker = registration.installing || registration.waiting;
      if (!pendingWorker) {
        return null;
      }

      const activated = await new Promise<boolean>((resolve) => {
        const timeoutId = window.setTimeout(() => {
          pendingWorker.removeEventListener('statechange', onStateChange);
          resolve(Boolean(registration?.active));
        }, 8000);

        const onStateChange = () => {
          if (pendingWorker.state === 'activated' || registration?.active) {
            window.clearTimeout(timeoutId);
            pendingWorker.removeEventListener('statechange', onStateChange);
            resolve(true);
          } else if (pendingWorker.state === 'redundant') {
            window.clearTimeout(timeoutId);
            pendingWorker.removeEventListener('statechange', onStateChange);
            resolve(false);
          }
        };

        pendingWorker.addEventListener('statechange', onStateChange);
      });

      return activated && registration.active ? registration : null;
    } catch (err) {
      console.warn('[NotificationService] Service worker unavailable for FCM:', err);
      return null;
    }
  },

  // Register the FCM token with tenant-scoped backend API for background pushes
  async registerFCMToken(
    existingRegistration?: ServiceWorkerRegistration | null
  ): Promise<string | null> {
    try {
      const messaging = await getFCM();
      if (!messaging) {
        console.warn('[NotificationService] FCM messaging module is not supported/initialized in this environment.');
        return null;
      }

      const serviceWorkerRegistration = await this.ensureMessagingServiceWorker(existingRegistration);
      if (!serviceWorkerRegistration) {
        console.warn('[NotificationService] Skipping FCM token acquisition: service worker not active in this browser context.');
        return null;
      }

      const vapidKey = (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY || undefined;
      const { getToken } = await import('firebase/messaging');

      const token = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration,
      });

      if (token) {
        await this.saveTokenToFirestore(token);
        return token;
      } else {
        console.warn('[NotificationService] Empty FCM device token received.');
        return null;
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || err || '');
      const isExpectedContextError =
        code === 'messaging/failed-service-worker-registration' ||
        code === 'messaging/permission-blocked' ||
        code === 'messaging/unsupported-browser' ||
        /service worker|push service|abort|permission|not allowed/i.test(msg);

      if (isExpectedContextError) {
        console.warn('[NotificationService] FCM token acquisition unavailable in current context:', msg);
      } else {
        console.warn('[NotificationService] Deferred FCM token acquisition:', err);
      }
      return null;
    }
  },

  // Save the registration token scoped strictly to verified (tenantId, userId)
  async saveTokenToFirestore(token: string) {
    if (!auth.currentUser) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    try {
      await crmApiClient.upsertFcmToken({
        token,
        devicePlatform: navigator.platform || 'Unknown',
        userAgent: navigator.userAgent || 'UnknownBrowser',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg)) {
        console.warn('[NotificationService] Deferred FCM token sync (transient network error):', msg);
      } else {
        console.warn('[NotificationService] Unable to save FCM token in tenant store:', msg);
      }
    }
  },

  // Unregister/remove the FCM token from tenant-scoped store when logging out
  async removeTokenFromFirestore(token: string) {
    if (!auth.currentUser) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      await crmApiClient.deleteFcmToken(token);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn('[NotificationService] Unable to remove FCM token from tenant store:', msg);
    }
  },

  // Send a raw system notification directly matching standard Browser API (Foreground)
  showNativeOSNotification(title: string, body: string, urlPath: string = '/') {
    const prefs = this.getPreferences();
    if (prefs.muteAll) {
      return;
    }

    if (this.getNotificationPermission() === 'granted') {
      try {
        const options: NotificationOptions = {
          body: body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: 'brokr-foreground-alert',
          data: { urlPath }
        };

        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready.then((registration) => {
            registration.showNotification(title, options).catch((err) => {
              console.warn('[NotificationService] ServiceWorker showNotification failed, using fallback:', err);
              this.triggerLegacyNotification(title, options, urlPath);
            });
          }).catch((err) => {
            console.warn('[NotificationService] ServiceWorker ready promise failed, trying legacy fallback:', err);
            this.triggerLegacyNotification(title, options, urlPath);
          });
        } else {
          this.triggerLegacyNotification(title, options, urlPath);
        }
      } catch (err) {
        console.error('[NotificationService] Error launching new Native OS window notification:', err);
      }
    }
  },

  // Fallback trigger using direct standard Window Notification constructor
  triggerLegacyNotification(title: string, options: NotificationOptions, urlPath: string) {
    try {
      const notification = new Notification(title, options);
      notification.onclick = (e) => {
        e.preventDefault();
        window.focus();
        window.location.hash = `#${urlPath}`;
        notification.close();
      };
    } catch (err) {
      console.error('[NotificationService] Legacy Notification instantiation failed:', err);
    }
  },

  // Simulate a background native operating system notification after a short delayed timer
  simulateNotification(title: string, body: string, category: keyof NotificationPreferences, delaySeconds: number = 3, urlPath: string = '/') {
    const prefs = this.getPreferences();
    if (!prefs[category]) {
      return;
    }

    setTimeout(() => {
      this.showNativeOSNotification(`[Simulare] ${title}`, body, urlPath);
    }, delaySeconds * 1000);
  }
};
