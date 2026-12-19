import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Bell,
  Check,
  Sparkles,
  AlertTriangle,
  Info,
  Copy,
  X,
  Volume2,
  VolumeX,
  ShieldCheck,
  Building2,
  Calendar,
  FileSignature,
  KeyRound,
  Tag,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { getFCM, auth, isCrossOriginIframeContext } from '../lib/firebase';
import { nativeNotificationService, NotificationPreferences } from '../services/nativeNotificationService';
import { notificationsService, Notification } from '../services/notificationsService';
import { activityService, type Activity } from '../services/activityService';
import { copyTextToClipboard } from '../utils/clipboardUtils';
import {
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_CATEGORY_ORDER,
  getDefaultActivityReminders,
  resolveActivityReminderOption,
  type NotificationCategory,
} from '../core/notifications/cfg_notifications';

// Context definition for notifications controller
interface NotificationContextType {
  preferences: NotificationPreferences;
  permission: NotificationPermission;
  fcmToken: string | null;
  registrationError: string | null;
  unreadCount: number;
  notificationsList: Notification[];
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  togglePreference: (category: keyof NotificationPreferences) => void;
  requestSystemPermission: () => Promise<void>;
  triggerTestPush: (category: NotificationCategory) => void;
  markRead: (id: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

let lastGlobalActivitiesSyncSignature = '';
let lastGlobalRegisteredTokenKey = '';

const FIRED_ACTIVITY_REMINDERS_KEY = 'brokr_fired_activity_reminders_v1';

function loadFiredReminderKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_ACTIVITY_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveFiredReminderKeys(keys: Set<string>): void {
  try {
    const arr = Array.from(keys);
    const trimmed = arr.length > 500 ? arr.slice(arr.length - 500) : arr;
    localStorage.setItem(FIRED_ACTIVITY_REMINDERS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

function renderSettingsCategoryIcon(category: NotificationCategory, size = 15): React.ReactNode {
  switch (category) {
    case 'platforma':
      return <ShieldCheck size={size} />;
    case 'agentie':
      return <Building2 size={size} />;
    case 'activitati':
      return <Calendar size={size} />;
    case 'documente':
      return <FileSignature size={size} />;
    case 'inchirieri':
      return <KeyRound size={size} />;
    case 'vanzari':
      return <Tag size={size} />;
  }
}

function isActivityRelevantToUser(
  activity: Activity,
  user: { uid: string; email?: string | null; displayName?: string | null }
): boolean {
  if (!activity || activity.status === 'Anulată') return false;
  const uid = user.uid;
  if (activity.createdByUid && activity.createdByUid === uid) return true;
  if (activity.assignedUserId && activity.assignedUserId === uid) return true;
  if (activity.staffId && activity.staffId === uid) return true;

  const userNameNorm = String(user.displayName || '').trim().toLowerCase();
  const userEmailNorm = String(user.email || '').trim().toLowerCase();
  const staffNameNorm = String(activity.staffName || '').trim().toLowerCase();
  if (staffNameNorm && userNameNorm && staffNameNorm === userNameNorm) return true;
  if (staffNameNorm && userEmailNorm && staffNameNorm === userEmailNorm) return true;

  // Legacy activities created before createdByUid/assignedUserId existed without an assigned staff
  if (!activity.createdByUid && !activity.assignedUserId && !activity.staffName) {
    return true;
  }

  return false;
}

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preferences, setPreferences] = useState<NotificationPreferences>(() =>
    nativeNotificationService.getPreferences()
  );
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    nativeNotificationService.getNotificationPermission()
  );
  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [notificationsList, setNotificationsList] = useState<Notification[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [inAppToasts, setInAppToasts] = useState<Array<{ id: string; title: string; body: string }>>([]);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const unsubOnMessageRef = useRef<(() => void) | null>(null);
  const toastTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const upcomingActivitiesRef = useRef<Activity[]>([]);

  // Ensure any pending toast auto-dismiss timers are cleared on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const pushInAppToast = useCallback((title: string, body: string) => {
    const toastId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    setInAppToasts((prev) => [...prev, { id: toastId, title, body }]);
    const timerId = setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setInAppToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, 5000);
    toastTimersRef.current.add(timerId);
  }, []);

  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  // Toggle categories permissions using functional state update to avoid stale closures
  const togglePreference = useCallback((category: keyof NotificationPreferences) => {
    setPreferences((prev) => {
      const nextPrefs = { ...prev, [category]: !prev[category] };
      nativeNotificationService.savePreferences(nextPrefs);
      return nextPrefs;
    });
  }, []);

  // Mark in-app notification as read
  const markRead = useCallback(async (id: string) => {
    await notificationsService.markAsRead(id);
  }, []);

  // Handle active inbound notification trigger (determines visible state vs hidden native alerts)
  const handleInboundNotification = useCallback(
    (title: string, body: string, urlPath: string = '/', category?: NotificationCategory) => {
      const isFocused = document.visibilityState === 'visible';
      const prefs = nativeNotificationService.getPreferences();

      if (prefs.muteAll) return;
      if (category && prefs[category] === false) return;

      if (isFocused) {
        pushInAppToast(title, body);
      }

      nativeNotificationService.showNativeOSNotification(title, body, urlPath);
    },
    [pushInAppToast]
  );

  // Unified Auth listener: syncs in-app notifications, PWA dock badge, and upcoming activity reminders
  useEffect(() => {
    let unsubNotifications: (() => void) | null = null;
    let reminderCheckTimer: ReturnType<typeof setInterval> | null = null;
    let lastSyncedSignature = '';
    let activeUser: { uid: string; email?: string | null; displayName?: string | null; getIdToken: () => Promise<string> } | null = null;

    const cleanupSubscriptions = () => {
      if (unsubNotifications) {
        unsubNotifications();
        unsubNotifications = null;
      }
      if (reminderCheckTimer) {
        clearInterval(reminderCheckTimer);
        reminderCheckTimer = null;
      }
      upcomingActivitiesRef.current = [];
      lastSyncedSignature = '';
    };

    const evaluateDueActivityReminders = async () => {
      const user = activeUser;
      if (!user || upcomingActivitiesRef.current.length === 0) return;

      const nowMs = Date.now();
      const firedSet = loadFiredReminderKeys();
      let changed = false;

      for (const act of upcomingActivitiesRef.current) {
        if (!act.id || !act.date || !act.hour) continue;
        if (!isActivityRelevantToUser(act, user)) continue;

        const actDateTime = new Date(`${act.date}T${act.hour}:00`);
        const actMs = actDateTime.getTime();
        if (Number.isNaN(actMs)) continue;

        // Skip activities already finished more than 15 minutes ago
        if (nowMs > actMs + 15 * 60_000) continue;

        const configuredReminders =
          Array.isArray(act.reminders) && act.reminders.length > 0
            ? act.reminders
            : getDefaultActivityReminders(act.type);

        for (const rawRem of configuredReminders) {
          const opt = resolveActivityReminderOption(rawRem);
          if (!opt) continue;

          const triggerMs = actMs - opt.offsetMinutes * 60_000;
          // Fire once when current time reaches the reminder window (up to 15 min past activity start)
          if (nowMs >= triggerMs && nowMs <= actMs + 15 * 60_000) {
            // Avoid firing stale long-term reminders (e.g. "1 month before") if the activity was just created today for tomorrow
            const createdMs =
              typeof act.createdAt?.toMillis === 'function'
                ? act.createdAt.toMillis()
                : typeof act.createdAt === 'string'
                  ? Date.parse(act.createdAt)
                  : NaN;
            if (
              opt.offsetMinutes > 0 &&
              Number.isFinite(createdMs) &&
              createdMs > triggerMs + 2 * 60_000
            ) {
              continue;
            }

            const dedupeKey = `${user.uid}::${act.id}::${act.date}::${act.hour}::${opt.key}`;
            if (firedSet.has(dedupeKey)) continue;

            firedSet.add(dedupeKey);
            changed = true;

            const actTypeLabel = act.type || 'Activitate';
            const clientLabel = act.clientName ? ` cu ${act.clientName}` : '';
            const propLabel = act.propertyId ? ` (#${act.propertyId})` : '';
            const title =
              opt.offsetMinutes === 0
                ? `${actTypeLabel} — Începe acum`
                : `${actTypeLabel} ${opt.phraseBefore}`;
            const message =
              opt.offsetMinutes === 0
                ? `${actTypeLabel}${clientLabel}${propLabel} începe acum (${act.date}, ora ${act.hour}).`
                : `${actTypeLabel}${clientLabel}${propLabel} este programată ${opt.phraseBefore} (${act.date}, ora ${act.hour}).`;

            try {
              await notificationsService.addNotification({
                title,
                message,
                type: 'activitati',
                entityId: act.id,
                propertyId: act.propertyId,
                targetType: 'activity',
                dedupeKey,
                targetUserId: user.uid,
              });
              handleInboundNotification(title, message, '/calendar', 'activitati');
            } catch (err) {
              console.warn('[ActivityReminders] Failed creating reminder notification:', err);
            }
          }
        }
      }

      if (changed) {
        saveFiredReminderKeys(firedSet);
      }
    };

    const loadAndSyncUpcomingActivities = async () => {
      const user = activeUser;
      if (!user) return;

      const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const in35DaysIso = new Date(Date.now() + 35 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

      try {
        const list = await activityService.fetchActivitiesInDateRange(yesterdayIso, in35DaysIso, {
          limit: 100,
        });
        if (!activeUser || activeUser.uid !== user.uid) return;

        const relevant = list.filter((act) => isActivityRelevantToUser(act, user));
        upcomingActivitiesRef.current = relevant;
        void evaluateDueActivityReminders();

        // Sync upcoming activities + their selected reminders to server push mirror
        const dedupedById = new Map<
          string,
          {
            id: string;
            date: string;
            hour: string;
            agentId: string;
            createdByUid?: string;
            assignedUserId?: string;
            contactName: string;
            activityType: string;
            reminders: string[];
          }
        >();
        for (const a of relevant) {
          if (!a?.id || !a.date || !a.hour) continue;
          dedupedById.set(String(a.id), {
            id: String(a.id),
            date: String(a.date),
            hour: String(a.hour),
            agentId: a.assignedUserId || user.uid,
            createdByUid: a.createdByUid || user.uid,
            assignedUserId: a.assignedUserId || undefined,
            contactName: a.clientName || 'clientul',
            activityType: a.type || 'Vizionare',
            reminders:
              Array.isArray(a.reminders) && a.reminders.length > 0
                ? a.reminders
                : getDefaultActivityReminders(a.type),
          });
        }

        const normalizedActivities = Array.from(dedupedById.values()).sort((a, b) =>
          a.id.localeCompare(b.id)
        );
        if (normalizedActivities.length === 0) return;

        const signature = JSON.stringify({ userId: user.uid, viewings: normalizedActivities });
        if (signature === lastSyncedSignature || signature === lastGlobalActivitiesSyncSignature) {
          return;
        }
        lastSyncedSignature = signature;
        lastGlobalActivitiesSyncSignature = signature;

        const idToken = await user.getIdToken();
        const pToken = localStorage.getItem('brokr_preview_token');
        const res = await fetch('/api/notifications/sync-viewings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            ...(pToken ? { 'x-preview-token': pToken } : {}),
          },
          body: JSON.stringify({
            userId: user.uid,
            viewings: normalizedActivities,
          }),
        });
        if (!res.ok) {
          lastSyncedSignature = '';
          lastGlobalActivitiesSyncSignature = '';
        }
      } catch (err) {
        lastSyncedSignature = '';
        lastGlobalActivitiesSyncSignature = '';
        console.warn('[PWA Sync] Failed to synchronize upcoming activities:', err);
      }
    };

    const handleActivitiesChanged = () => {
      void loadAndSyncUpcomingActivities();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('brokr:activities-changed', handleActivitiesChanged);
      window.addEventListener('brokr:crm-tenant-context-ready', handleActivitiesChanged);
    }

    const unsubAuth = auth.onAuthStateChanged((user) => {
      cleanupSubscriptions();
      activeUser = user;

      if (!user) {
        setNotificationsList([]);
        setUnreadCount(0);
        return;
      }

      unsubNotifications = notificationsService.getNotifications((list) => {
        setNotificationsList(list);
        const unread = list.filter((n) => !n.read).length;
        setUnreadCount(unread);

        if ('setAppBadge' in navigator) {
          if (unread > 0) {
            navigator.setAppBadge(unread).catch((e) => console.warn('[PWA Badge] Failed to set badge:', e));
          } else {
            navigator.clearAppBadge().catch((e) => console.warn('[PWA Badge] Failed to clear badge:', e));
          }
        }
      });

      void loadAndSyncUpcomingActivities();

      // Zero-Firestore-read in-memory reminder evaluation every 60s
      reminderCheckTimer = setInterval(() => {
        void evaluateDueActivityReminders();
      }, 60_000);
    });

    return () => {
      unsubAuth();
      cleanupSubscriptions();
      if (typeof window !== 'undefined') {
        window.removeEventListener('brokr:activities-changed', handleActivitiesChanged);
        window.removeEventListener('brokr:crm-tenant-context-ready', handleActivitiesChanged);
      }
    };
  }, [handleInboundNotification]);

  // Safe service worker registration and FCM initialization
  useEffect(() => {
    if (!('serviceWorker' in navigator) || isCrossOriginIframeContext()) {
      return;
    }

    let cancelled = false;

    const registerSWAndFCM = async () => {
      try {
        const registration = await nativeNotificationService.ensureMessagingServiceWorker();
        if (cancelled) return;
        swRegistrationRef.current = registration;

        const perm = nativeNotificationService.getNotificationPermission();
        setPermission(perm);

        if (perm === 'granted' && registration) {
          await initializeFCM(registration);
        }
      } catch (err: any) {
        if (cancelled) return;
        console.warn('[PWA Notification] SW Registration unavailable:', err?.message || err);
        setRegistrationError(err?.message || String(err));
      }
    };

    void registerSWAndFCM();

    return () => {
      cancelled = true;
      if (unsubOnMessageRef.current) {
        unsubOnMessageRef.current();
        unsubOnMessageRef.current = null;
      }
    };
  }, []);

  // Fetch the FCM device registration token
  const initializeFCM = async (swRegistration?: ServiceWorkerRegistration | null) => {
    try {
      setRegistrationError(null);
      const token = await nativeNotificationService.registerFCMToken(
        swRegistration ?? swRegistrationRef.current
      );
      if (token) {
        setFcmToken(token);

        const messaging = await getFCM();
        if (messaging) {
          const { onMessage } = await import('firebase/messaging');
          if (unsubOnMessageRef.current) {
            unsubOnMessageRef.current();
            unsubOnMessageRef.current = null;
          }
          unsubOnMessageRef.current = onMessage(messaging, (payload) => {
            handleInboundNotification(
              payload.notification?.title || payload.data?.title || 'Alertă',
              payload.notification?.body || payload.data?.body || '',
              payload.data?.clickAction || '/'
            );
          });
        }
      }
    } catch (err: any) {
      console.warn('[NotificationProvider] Failed to activate FCM stream:', err?.message || err);
      setRegistrationError(err?.message || 'Eroare la obținerea tokenului de trimitere.');
    }
  };

  // Register automatic token synchronization upon user availability (deduplicated per user+token)
  useEffect(() => {
    if (!fcmToken) return;

    const unsubAuth = auth.onAuthStateChanged((user) => {
      if (user) {
        const regKey = `${user.uid}::${fcmToken}`;
        if (lastGlobalRegisteredTokenKey === regKey) {
          return;
        }
        lastGlobalRegisteredTokenKey = regKey;

        user
          .getIdToken()
          .then((idToken) => {
            const pToken = localStorage.getItem('brokr_preview_token');
            return fetch('/api/notifications/register-token', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
                ...(pToken ? { 'x-preview-token': pToken } : {}),
              },
              body: JSON.stringify({
                token: fcmToken,
                userId: user.uid,
                email: user.email || '',
              }),
            });
          })
          .then((res) => {
            if (!res.ok) {
              lastGlobalRegisteredTokenKey = '';
            }
          })
          .catch((err) => {
            lastGlobalRegisteredTokenKey = '';
            console.warn('[PWA Notification] Failed to register token with server cache:', err);
          });
      }
    });

    return () => unsubAuth();
  }, [fcmToken]);

  // Trigger permission flows dynamically
  const requestSystemPermission = useCallback(async () => {
    const response = await nativeNotificationService.requestPermission();
    setPermission(response);
    if (response === 'granted') {
      await initializeFCM();
    }
  }, []);

  // Simulate a delayed native operating-system push alert for any of the 6 categories
  const triggerTestPush = useCallback(
    (category: NotificationCategory) => {
      const samples: Record<NotificationCategory, { title: string; body: string; link: string }> = {
        platforma: {
          title: 'Anunț Platformă',
          body: 'Mesaj trimis de Super Admin către toți utilizatorii platformei.',
          link: '/',
        },
        agentie: {
          title: 'Mesaj Agenție',
          body: 'Mesaj trimis de administratorul agenției către echipă.',
          link: '/',
        },
        activitati: {
          title: 'Vizionare peste 3 ore',
          body: 'Activitate programată în calendar: Vizionare Apartament 3 Camere - Ora 17:30.',
          link: '/calendar',
        },
        documente: {
          title: 'Document semnat',
          body: 'Andrei Popescu (Beneficiar) a semnat Contractul de Intermediere #CTR-001.',
          link: '/',
        },
        inchirieri: {
          title: 'Proprietate Închiriere atribuită',
          body: 'Ți-a fost atribuită proprietatea de închiriere Apartament 2 camere, Timpuri Noi.',
          link: '/',
        },
        vanzari: {
          title: 'Lead Vânzare atribuit',
          body: 'Ți-a fost atribuit un lead nou de vânzare pentru Apartament 3 camere.',
          link: '/',
        },
      };

      const sample = samples[category];
      if (permission !== 'granted') {
        pushInAppToast(`[Simulare] ${sample.title}`, sample.body);
      } else {
        nativeNotificationService.simulateNotification(
          sample.title,
          sample.body,
          category,
          3,
          sample.link
        );
      }
    },
    [permission, pushInAppToast]
  );

  const contextValue = useMemo<NotificationContextType>(
    () => ({
      preferences,
      permission,
      fcmToken,
      registrationError,
      unreadCount,
      notificationsList,
      isSettingsOpen,
      openSettings,
      closeSettings,
      togglePreference,
      requestSystemPermission,
      triggerTestPush,
      markRead,
    }),
    [
      preferences,
      permission,
      fcmToken,
      registrationError,
      unreadCount,
      notificationsList,
      isSettingsOpen,
      openSettings,
      closeSettings,
      togglePreference,
      requestSystemPermission,
      triggerTestPush,
      markRead,
    ]
  );

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}

      {/* 1. Slide-in In-App Notifications Queue and Banner Layout */}
      <div className="fixed bottom-5 right-5 z-[500] pointer-events-none flex flex-col gap-4 max-w-sm w-full font-sans">
        <AnimatePresence>
          {inAppToasts.map((toastItem) => (
            <motion.div
              key={toastItem.id}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              className="pointer-events-auto bg-white border border-gray-200 text-gray-900 p-4 rounded-lg shadow-xl flex items-start gap-3 relative overflow-hidden"
            >
              <div className="w-8 h-8 shrink-0 rounded-lg bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-gold mt-1">
                <Sparkles size={16} />
              </div>
              <div className="flex-1 min-w-0 pr-4">
                <h4 className="font-title text-[10px] font-semibold uppercase tracking-wider text-brand-gold">
                  Notificare Nouă
                </h4>
                <p className="text-xs font-semibold text-gray-900 mt-1 leading-snug">{toastItem.title}</p>
                <p className="text-[11px] text-gray-500 mt-1 font-normal leading-relaxed">{toastItem.body}</p>
              </div>
              <button
                onClick={() => setInAppToasts((prev) => prev.filter((t) => t.id !== toastItem.id))}
                className="w-6 h-6 rounded-md hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-900 cursor-pointer transition-colors"
              >
                <X size={13} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 2. Notification Preferences Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-[490] overflow-y-auto" id="notification-preferences-overlay">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
              onClick={closeSettings}
            />

            <div className="flex min-h-screen items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto custom-scrollbar rounded-lg bg-white p-5 shadow-2xl border border-gray-200 flex flex-col font-sans text-gray-900"
              >
                {/* Header */}
                <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-brand-navy/5 border border-brand-navy/15 text-brand-navy flex items-center justify-center">
                      <Bell size={16} className="text-brand-gold" />
                    </div>
                    <div>
                      <h3 className="font-title text-sm font-semibold text-gray-900">Setări Alerte Push</h3>
                      <p className="text-[11px] text-gray-500 font-normal leading-none mt-1">
                        Notificări native la nivel de sistem operativ (PWA)
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={closeSettings}
                    className="w-7 h-7 rounded-md bg-white hover:bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-900 transition-colors cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>

                {/* Main panel body */}
                <div className="space-y-4">
                  {/* Status checklist section */}
                  <div className="p-3 bg-gray-50 rounded-md space-y-2 border border-gray-200">
                    <span className="block text-[10px] font-semibold uppercase text-gray-400 tracking-wider">
                      Stare Conexiune Sistem
                    </span>

                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-gray-600 flex items-center gap-1">
                        Autentificare OS:
                      </span>
                      {permission === 'granted' ? (
                        <span className="font-normal text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md flex items-center gap-1 leading-none">
                          <Check size={12} strokeWidth={3} /> Permis
                        </span>
                      ) : permission === 'denied' ? (
                        <span className="font-normal text-rose-600 bg-rose-50 px-2 py-1 rounded-md flex items-center gap-1 leading-none">
                          Refuzat / Blocant
                        </span>
                      ) : (
                        <button
                          onClick={requestSystemPermission}
                          className="px-3 py-1 font-semibold text-[--color-brand-navy] bg-[--color-brand-gold-light] hover:bg-[--color-brand-gold-border] rounded-lg cursor-pointer transition-colors"
                        >
                          Solicită Permisiune
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs border-t border-gray-200/50 pt-2">
                      <span className="font-semibold text-gray-600 flex items-center gap-1">
                        Sincronizare Push FCM:
                      </span>
                      {fcmToken ? (
                        <span className="font-normal text-[--color-brand-navy] bg-[--color-brand-gold-light] border border-[--color-brand-gold-border] px-2 py-1 rounded-md flex items-center gap-1 leading-none">
                          <Check size={12} strokeWidth={3} /> Sincronizat
                        </span>
                      ) : registrationError ? (
                        <span
                          className="font-normal text-amber-600 bg-amber-50 px-3 py-1 rounded-md max-w-[200px] truncate leading-none text-[10px]"
                          title={registrationError}
                        >
                          Eroare SW
                        </span>
                      ) : (
                        <span className="text-gray-400 font-normal italic">În curs de înregistrare...</span>
                      )}
                    </div>
                  </div>

                  {permission === 'denied' && (
                    <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl flex gap-3 text-xs text-rose-800 leading-relaxed">
                      <AlertTriangle size={16} className="shrink-0 text-rose-500 mt-0.5" />
                      <div>
                        Resetează permisiunea de Notificări în bara de adrese a browserului pentru a primi alerte native.
                      </div>
                    </div>
                  )}

                  {!fcmToken && !registrationError && (
                    <div className="p-3 bg-[--color-brand-gold-light]/30 border border-[--color-brand-gold-border] rounded-xl flex gap-2 text-[11px] text-gray-700 leading-normal">
                      <Info size={15} className="shrink-0 text-[--color-brand-gold] mt-0.5" />
                      <div>
                        Notă: În iframe-urile sandbox sau modurile private, Service Workers pot fi limitați de browser. Poți testa alertele folosind simulatorul de mai jos.
                      </div>
                    </div>
                  )}

                  {/* 6 Canonical Notification Categories */}
                  <div className="space-y-2.5">
                    <span className="block text-[10px] font-semibold uppercase text-gray-400 tracking-wider">
                      Categorii Alerte Active
                    </span>

                    {NOTIFICATION_CATEGORY_ORDER.map((cat) => {
                      const meta = NOTIFICATION_CATEGORY_META[cat];
                      const enabled = preferences[cat];
                      return (
                        <div
                          key={cat}
                          className={`flex items-center justify-between gap-3 p-3 border rounded-xl transition-all ${
                            enabled ? 'border-brand-navy/15 bg-brand-navy/[0.02]' : 'border-gray-100 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.boxStyle}`}
                            >
                              {renderSettingsCategoryIcon(cat, 15)}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-gray-900 leading-snug">
                                {meta.label}
                              </span>
                              <span className="block text-[10px] text-gray-500 mt-0.5 font-normal leading-snug">
                                {meta.description}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => togglePreference(cat)}
                            className={`w-11 h-6 rounded-full p-1 transition-colors duration-200 cursor-pointer flex items-center shrink-0 ${
                              enabled ? 'bg-[--color-accent] justify-end' : 'bg-gray-200 justify-start'
                            }`}
                          >
                            <motion.div layout className="w-4 h-4 rounded-full bg-white shadow" />
                          </button>
                        </div>
                      );
                    })}

                    {/* Mute everything option */}
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl mt-1 border border-gray-100">
                      <div className="flex items-center gap-2 text-xs font-semibold text-gray-700">
                        {preferences.muteAll ? (
                          <VolumeX size={16} className="text-rose-500" />
                        ) : (
                          <Volume2 size={16} className="text-emerald-500" />
                        )}
                        <span>Dezactivează Sunete și Toast (Mute)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => togglePreference('muteAll')}
                        className={`w-10 h-5 rounded-full p-1 transition-colors duration-200 cursor-pointer flex items-center ${
                          preferences.muteAll ? 'bg-rose-500 justify-end' : 'bg-gray-200 justify-start'
                        }`}
                      >
                        <motion.div layout className="w-3 h-3 rounded-full bg-white shadow" />
                      </button>
                    </div>
                  </div>

                  {/* FCM Token Copy details panel */}
                  {fcmToken && (
                    <div className="p-3 bg-gray-50 border border-gray-100 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase text-gray-400 tracking-wider">
                          Identificator Unic Dispozitiv Push (FCM Token)
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const copied = await copyTextToClipboard(fcmToken);
                            if (copied) {
                              toast.success('Token copiat în clipboard!');
                            } else {
                              toast.error('Nu s-a putut copia tokenul.');
                            }
                          }}
                          className="text-[10px] text-[--color-accent] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Copy size={11} /> Copiază
                        </button>
                      </div>
                      <div className="text-[10px] font-sans tabular-nums font-normal text-gray-500 break-all select-all leading-normal bg-white p-2 rounded-lg max-h-16 overflow-y-auto">
                        {fcmToken}
                      </div>
                    </div>
                  )}

                  {/* Diagnostic Test Controls */}
                  <div className="pt-3 border-t border-gray-100">
                    <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl">
                      <div className="flex items-center gap-2 mb-2">
                        <Sparkles size={14} className="text-brand-gold" />
                        <span className="text-xs font-semibold uppercase tracking-wider text-brand-navy">
                          Test Alerte pe Categorii
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 mt-2">
                        {NOTIFICATION_CATEGORY_ORDER.map((cat) => {
                          const meta = NOTIFICATION_CATEGORY_META[cat];
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => triggerTestPush(cat)}
                              className="bg-white hover:bg-gray-100 border border-gray-200 text-brand-navy py-2 px-2 rounded-lg text-[10px] font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all"
                            >
                              <span className={meta.iconColorClass}>
                                {renderSettingsCategoryIcon(cat, 14)}
                              </span>
                              <span>{meta.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer buttons */}
                <div className="mt-5 pt-4 border-t border-gray-100 flex justify-end">
                  <button
                    type="button"
                    onClick={closeSettings}
                    className="h-8 px-4 bg-brand-navy border border-brand-navy hover:bg-brand-navy-hover text-white text-xs font-semibold rounded-md cursor-pointer shadow-xs transition-all"
                  >
                    Salvează Setările
                  </button>
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </NotificationContext.Provider>
  );
};
