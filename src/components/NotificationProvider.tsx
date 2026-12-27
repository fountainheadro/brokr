import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Settings2,
  Volume2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { auth } from "../lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import { apiFetchJson } from "../lib/apiAuth";
import {
  nativeNotificationService,
  type NotificationPreferences,
} from "../services/nativeNotificationService";
import { notificationsService, type Notification } from "../services/notificationsService";
import { activityService, type Activity } from "../services/activityService";
import { viewingsService, type Viewing } from "../services/viewingsService";
import { leadsService } from "../services/leadsService";
import { contactsService, isOwnerContactType } from "../services/contactsService";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_ORDER,
  NOTIFICATION_SUBTYPES,
  NOTIFICATION_SUBTYPE_MAP,
  MANDATORY_CALENDAR_REMINDER_MINUTES,
  buildCalendarCustomReminderContent,
  buildCalendarMandatoryReminderContent,
  createDefaultNotificationPreferences,
  getSubtypesForCategory,
  isCanonicalNotification,
  isNotificationEnabledInPreferences,
  resolveNotificationCategory,
  resolveNotificationSubtype,
  type NotificationCategory,
  type NotificationSubtype,
} from "../core/notifications/cfg_notifications";
import {
  NotificationCategoryIcon,
  NotificationMessageText,
} from "../ui/atoms/notifications/atm_notification-visuals";

export const OPEN_NOTIFICATION_EVENT = "brokr:open-notification";

interface InAppAlert {
  id: string;
  notification: Notification;
  category: NotificationCategory;
  subtype: NotificationSubtype;
}

interface NotificationContextType {
  permission: NotificationPermission;
  isSupported: boolean;
  preferences: NotificationPreferences;
  unreadCount: number;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  requestSystemPermission: () => Promise<NotificationPermission>;
  updatePreferences: (next: NotificationPreferences) => void;
  toggleMuteAll: () => void;
  toggleCategory: (category: NotificationCategory) => void;
  toggleSubtype: (subtype: NotificationSubtype) => void;
  enableAllNotifications: () => void;
  markAsRead: (id: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const SENT_CALENDAR_REMINDERS_KEY = "brokr_sent_calendar_reminders_v2";
const TOAST_TTL_MS = 9000;

function loadSentCalendarKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(SENT_CALENDAR_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveSentCalendarKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(
      SENT_CALENDAR_REMINDERS_KEY,
      JSON.stringify(Array.from(keys).slice(-400))
    );
  } catch {
    // ignore quota errors
  }
}

function normalizeText(value?: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function resolveNotificationTimestamp(createdAt: any): number {
  if (!createdAt) return 0;
  if (typeof createdAt === "number") return createdAt;
  if (typeof createdAt === "string") {
    const ms = Date.parse(createdAt);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof createdAt?.toDate === "function") {
    return createdAt.toDate().getTime();
  }
  if (typeof createdAt?.seconds === "number") {
    return createdAt.seconds * 1000;
  }
  return 0;
}

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return ctx;
};

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { tenant } = useTenantContext();
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [permission, setPermission] = useState<NotificationPermission>(
    nativeNotificationService.getPermission()
  );
  const [isSupported] = useState<boolean>(nativeNotificationService.isSupported());
  const [preferences, setPreferences] = useState<NotificationPreferences>(() =>
    nativeNotificationService.getPreferences(auth.currentUser?.uid)
  );
  const [rawNotifications, setRawNotifications] = useState<Notification[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const cat of NOTIFICATION_CATEGORY_ORDER) {
      initial[cat] = true;
    }
    return initial;
  });
  const [activeAlerts, setActiveAlerts] = useState<InAppAlert[]>([]);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const isFirstSnapshotRef = useRef<boolean>(true);
  const preferencesRef = useRef<NotificationPreferences>(preferences);
  preferencesRef.current = preferences;
  const userRef = useRef<User | null>(user);
  userRef.current = user;

  // Track authenticated user & load per-agent notification preferences
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      nativeNotificationService.setActiveUser(currentUser?.uid);
      setPreferences(nativeNotificationService.getPreferences(currentUser?.uid));
      seenNotifIdsRef.current.clear();
      isFirstSnapshotRef.current = true;
    });
    return () => unsub();
  }, []);

  const updatePreferences = useCallback((next: NotificationPreferences) => {
    const uid = userRef.current?.uid;
    setPreferences(next);
    nativeNotificationService.savePreferences(next, uid);
  }, []);

  const toggleMuteAll = useCallback(() => {
    const prev = preferencesRef.current;
    updatePreferences({
      ...prev,
      muteAll: !prev.muteAll,
    });
  }, [updatePreferences]);

  const toggleCategory = useCallback(
    (category: NotificationCategory) => {
      const prev = preferencesRef.current;
      const nextValue = !prev.categories[category];
      const nextSubtypes = { ...prev.subtypes };
      for (const sub of getSubtypesForCategory(category)) {
        nextSubtypes[sub.id] = nextValue;
      }
      updatePreferences({
        ...prev,
        categories: {
          ...prev.categories,
          [category]: nextValue,
        },
        subtypes: nextSubtypes,
      });
    },
    [updatePreferences]
  );

  const toggleSubtype = useCallback(
    (subtype: NotificationSubtype) => {
      const prev = preferencesRef.current;
      const meta = NOTIFICATION_SUBTYPE_MAP[subtype];
      const nextSubValue = !prev.subtypes[subtype];
      const nextSubtypes = {
        ...prev.subtypes,
        [subtype]: nextSubValue,
      };
      const siblings = getSubtypesForCategory(meta.category);
      const anySiblingEnabled = siblings.some((s) => nextSubtypes[s.id]);
      updatePreferences({
        ...prev,
        categories: {
          ...prev.categories,
          [meta.category]: anySiblingEnabled,
        },
        subtypes: nextSubtypes,
      });
    },
    [updatePreferences]
  );

  const enableAllNotifications = useCallback(() => {
    updatePreferences(createDefaultNotificationPreferences());
    toast.success("Toate categoriile de notificări au fost activate.");
  }, [updatePreferences]);

  const dismissAlert = useCallback((alertId: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.id !== alertId));
  }, []);

  const pushInAppAlert = useCallback(
    (notification: Notification) => {
      const category = resolveNotificationCategory(notification);
      const subtype = resolveNotificationSubtype(notification);
      if (!category || !subtype) return;
      if (!isNotificationEnabledInPreferences(preferencesRef.current, notification)) return;

      const alertId = `${notification.id || Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setActiveAlerts((prev) => [{ id: alertId, notification, category, subtype }, ...prev].slice(0, 4));

      nativeNotificationService.playAlertSound();
      if (nativeNotificationService.getPermission() === "granted") {
        void nativeNotificationService.triggerNativeNotification(
          notification.title,
          notification.message,
          {
            type: category,
            subtype,
            tag: notification.dedupeKey || notification.id,
            url: notification.url || "/",
          }
        );
      }

      window.setTimeout(() => {
        setActiveAlerts((prev) => prev.filter((a) => a.id !== alertId));
      }, TOAST_TTL_MS);
    },
    []
  );

  const requestSystemPermission = useCallback(async () => {
    const res = await nativeNotificationService.requestPermission();
    setPermission(res);
    if (res === "granted") {
      toast.success("Notificările native ale sistemului au fost activate!");
      if (auth.currentUser) {
        void nativeNotificationService.registerFCMToken(
          auth.currentUser.uid,
          auth.currentUser.email
        );
      }
    } else if (res === "denied") {
      toast.error(
        "Accesul la notificări a fost refuzat din browser. Le poți reactiva din setările site-ului."
      );
    }
    return res;
  }, []);

  const markAsRead = useCallback(async (id: string) => {
    await notificationsService.markAsRead(id);
  }, []);

  // Register FCM token & foreground listener when authenticated
  useEffect(() => {
    if (!user || permission !== "granted") return;
    void nativeNotificationService.registerFCMToken(user.uid, user.email);
    const unsubFg = nativeNotificationService.listenToForegroundFCM((payload) => {
      const title = payload?.notification?.title || "Notificare nouă";
      const body = payload?.notification?.body || "";
      if (body && !preferencesRef.current.muteAll) {
        toast(body, { duration: 6000 });
        nativeNotificationService.playAlertSound();
      } else if (title && !preferencesRef.current.muteAll) {
        toast(title, { duration: 5000 });
      }
    });
    return () => unsubFg();
  }, [user, permission]);

  // Subscribe to canonical tenant-scoped notifications for the current agent
  useEffect(() => {
    if (!user || !tenant?.id) {
      setRawNotifications([]);
      return;
    }

    const unsub = notificationsService.getNotifications((list) => {
      const canonical = list.filter((n) => isCanonicalNotification(n));
      setRawNotifications(canonical);

      if (isFirstSnapshotRef.current) {
        for (const item of canonical) {
          seenNotifIdsRef.current.add(item.id);
        }
        isFirstSnapshotRef.current = false;
        return;
      }

      const nowMs = Date.now();
      for (const item of canonical) {
        if (seenNotifIdsRef.current.has(item.id)) continue;
        seenNotifIdsRef.current.add(item.id);
        const createdMs = resolveNotificationTimestamp(item.createdAt);
        const isFresh = createdMs === 0 || nowMs - createdMs < 5 * 60 * 1000;
        if (!item.read && isFresh) {
          pushInAppAlert(item);
        }
      }
    });

    return () => {
      unsub();
    };
  }, [user, tenant?.id, pushInAppAlert]);

  // Unread count strictly reflects canonical + enabled notifications for this agent
  const unreadCount = useMemo(() => {
    return rawNotifications.filter(
      (n) => !n.read && isNotificationEnabledInPreferences(preferences, n)
    ).length;
  }, [rawNotifications, preferences]);

  // Calendar reminders evaluator:
  // Fires ONLY:
  // 1) Reamintire personalizată (customReminderAt + customReminderMessage)
  // 2) Reamintire obligatorie (exactly 1 hour before scheduled activity/viewing)
  useEffect(() => {
    if (!user || !tenant?.id) return;

    let cancelled = false;

    const evaluateDueCalendarReminders = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      const now = new Date();
      const todayIso = now.toISOString().split("T")[0];
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const tomorrowIso = tomorrow.toISOString().split("T")[0];

      try {
        const [activities, viewings] = await Promise.all([
          activityService
            .fetchActivitiesInDateRange(todayIso, tomorrowIso, {
              limit: 60,
              tenantId: tenant.id,
            })
            .catch(() => [] as Activity[]),
          viewingsService
            .fetchViewingsInDateRange(todayIso, tomorrowIso, {
              limit: 60,
              tenantId: tenant.id,
            })
            .catch(() => [] as Viewing[]),
        ]);
        if (cancelled) return;

        // Sync upcoming calendar items to server background scheduler (for offline push)
        const syncPayload = [
          ...activities
            .filter((a) => a.status !== "Anulată" && a.status !== "Realizată" && a.date && a.hour)
            .map((a) => ({
              id: a.id || a.activityId || `${a.date}_${a.hour}`,
              date: a.date,
              hour: a.hour,
              activityType: a.type || "Vizionare",
              contactName: a.clientName || a.contacts?.[0]?.name || "",
              contactCode: a.contacts?.[0]?.code || "",
              propertyId: a.propertyId || a.propertyIds?.[0] || "",
              address: a.address || "",
              ownerName: a.ownerName || "",
              ownerCode: a.ownerCode || "",
              customReminderAt: a.customReminderAt || "",
              customReminderMessage: a.customReminderMessage || "",
              agentId: a.assignedUserId || a.createdByUid || user.uid,
              createdByUid: a.createdByUid || user.uid,
              assignedUserId: a.assignedUserId || user.uid,
            })),
          ...viewings
            .filter((v) => Boolean(v.date && v.hour))
            .map((v) => ({
              id: v.id || `v_${v.date}_${v.hour}`,
              date: v.date,
              hour: v.hour,
              activityType: "Vizionare",
              contactName: v.contactName || "",
              propertyId: v.propertyId || "",
              agentId: v.agentId || user.uid,
              createdByUid: user.uid,
              assignedUserId: user.uid,
            })),
        ];

        if (syncPayload.length > 0) {
          void apiFetchJson("/api/notifications/sync-viewings", {
            method: "POST",
            body: { userId: user.uid, viewings: syncPayload },
          }).catch(() => {});
        }

        const sentKeys = loadSentCalendarKeys();
        let keysMutated = false;

        const isMine = (a: {
          assignedUserId?: string;
          createdByUid?: string;
          staffName?: string;
        }) => {
          const uid = user.uid;
          if (a.assignedUserId && a.assignedUserId === uid) return true;
          if (a.createdByUid && a.createdByUid === uid) return true;
          if (!a.assignedUserId && !a.createdByUid) return true;
          const myNameNorm = normalizeText(user.displayName || user.email || "");
          if (myNameNorm && a.staffName && normalizeText(a.staffName) === myNameNorm) return true;
          return false;
        };

        for (const act of activities) {
          if (act.status === "Anulată" || act.status === "Realizată") continue;
          if (!isMine(act)) continue;
          const actId = act.id || act.activityId || `${act.date}_${act.hour}`;

          // 1) Reamintire personalizată (manuală)
          if (act.customReminderAt && act.customReminderMessage?.trim()) {
            const customTarget = new Date(act.customReminderAt);
            if (!Number.isNaN(customTarget.getTime())) {
              const diffCustomMin = (customTarget.getTime() - now.getTime()) / 60_000;
              if (diffCustomMin <= 0 && diffCustomMin > -15) {
                const customKey = `cal_custom__${actId}__${act.customReminderAt}`;
                if (!sentKeys.has(customKey)) {
                  sentKeys.add(customKey);
                  keysMutated = true;
                  const content = buildCalendarCustomReminderContent({
                    activityType: act.type || "Vizionare",
                    customMessage: act.customReminderMessage,
                  });
                  await notificationsService.addNotification({
                    title: content.title,
                    message: content.message,
                    type: content.category,
                    subtype: content.subtype,
                    targetType: "calendar",
                    entityId: act.id || actId,
                    activityId: act.id || actId,
                    activityDate: act.date,
                    activityHour: act.hour,
                    ...(act.propertyId ? { propertyId: act.propertyId } : {}),
                    dedupeKey: customKey,
                    url: "/calendar",
                  });
                }
              }
            }
          }

          // 2) Reamintire obligatorie (cu 1 oră înainte)
          if (!act.date || !act.hour) continue;
          const eventDateTime = new Date(`${act.date}T${act.hour}:00`);
          if (Number.isNaN(eventDateTime.getTime())) continue;
          const diffMinutes = Math.round((eventDateTime.getTime() - now.getTime()) / 60_000);

          if (
            diffMinutes <= MANDATORY_CALENDAR_REMINDER_MINUTES &&
            diffMinutes > MANDATORY_CALENDAR_REMINDER_MINUTES - 5
          ) {
            const mandatoryKey = `cal_mandatory_1h__${actId}__${act.date}_${act.hour}`;
            if (sentKeys.has(mandatoryKey)) continue;
            sentKeys.add(mandatoryKey);
            keysMutated = true;

            // Enrich address, owner & client details when propertyId is linked
            let address = act.address || "";
            let ownerName = act.ownerName || "";
            let ownerCode = act.ownerCode || "";
            let clientName = act.clientName || act.contacts?.[0]?.name || "";
            let clientCode = act.contacts?.[0]?.code || "";
            let clientRoleLabel = "Chiriaș";

            const propId = act.propertyId || act.propertyIds?.[0];
            if (propId) {
              try {
                const prop = await leadsService.getLead(propId);
                if (prop) {
                  const crmLoc = (prop as any)?.extractedData?.crmData?.localizare || {};
                  const streetParts = [
                    crmLoc.strada || (prop as any).strada,
                    crmLoc.numar || (prop as any).numar
                      ? `Nr. ${crmLoc.numar || (prop as any).numar}`
                      : "",
                  ].filter(Boolean);
                  if (!address) {
                    address = streetParts.join(", ") || prop.zone || "";
                  }
                  if (!ownerName && prop.ownerName && prop.ownerName !== "Nespecificat") {
                    ownerName = prop.ownerName;
                  }
                  const txNorm = normalizeText(prop.transactionType);
                  if (txNorm.includes("vanz")) {
                    clientRoleLabel = "Cumpărător";
                  }
                }
              } catch {
                // fallback to activity fields
              }

              if (!ownerCode || !clientCode) {
                try {
                  const propContacts = await new Promise<any[]>((resolve) => {
                    const u = contactsService.subscribeToPropertyContacts(propId, (list) => {
                      u();
                      resolve(list);
                    });
                    window.setTimeout(() => {
                      try {
                        u();
                      } catch {
                        // ignore
                      }
                      resolve([]);
                    }, 1500);
                  });
                  const ownerContact = propContacts.find((c) => isOwnerContactType(c.type));
                  if (ownerContact) {
                    if (!ownerName) {
                      ownerName = `${ownerContact.firstName || ""} ${ownerContact.lastName || ""}`.trim();
                    }
                    if (!ownerCode && ownerContact.contactId) {
                      ownerCode = ownerContact.contactId;
                    }
                  }
                  const clientContact = propContacts.find(
                    (c) => !isOwnerContactType(c.type) && c.type !== "Agent"
                  );
                  if (clientContact) {
                    if (!clientName) {
                      clientName = `${clientContact.firstName || ""} ${clientContact.lastName || ""}`.trim();
                    }
                    if (!clientCode && clientContact.contactId) {
                      clientCode = clientContact.contactId;
                    }
                  }
                } catch {
                  // ignore enrichment failure
                }
              }
            }

            const content = buildCalendarMandatoryReminderContent({
              activityType: act.type || "Vizionare",
              hour: act.hour,
              address,
              ownerName,
              ownerCode,
              clientName,
              clientCode,
              clientRoleLabel,
            });

            await notificationsService.addNotification({
              title: content.title,
              message: content.message,
              type: content.category,
              subtype: content.subtype,
              targetType: "calendar",
              entityId: act.id || actId,
              activityId: act.id || actId,
              activityDate: act.date,
              activityHour: act.hour,
              ...(propId ? { propertyId: propId } : {}),
              dedupeKey: mandatoryKey,
              url: "/calendar",
            });
          }
        }

        if (keysMutated) {
          saveSentCalendarKeys(sentKeys);
        }
      } catch {
        // Silent retry on next tick
      }
    };

    void evaluateDueCalendarReminders();
    const intervalId = window.setInterval(() => {
      void evaluateDueCalendarReminders();
    }, 60_000);

    const onActivitiesChanged = () => {
      void evaluateDueCalendarReminders();
    };
    window.addEventListener("brokr:activities-changed", onActivitiesChanged);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("brokr:activities-changed", onActivitiesChanged);
    };
  }, [user, tenant?.id]);

  const handleAlertClick = useCallback(
    (alert: InAppAlert) => {
      dismissAlert(alert.id);
      if (alert.notification.id && !alert.notification.read) {
        void notificationsService.markAsRead(alert.notification.id);
      }
      window.dispatchEvent(
        new CustomEvent<Notification>(OPEN_NOTIFICATION_EVENT, {
          detail: alert.notification,
        })
      );
    },
    [dismissAlert]
  );

  const enabledSubtypesTotal = useMemo(
    () =>
      NOTIFICATION_SUBTYPES.filter(
        (s) =>
          !preferences.muteAll &&
          preferences.categories[s.category] !== false &&
          preferences.subtypes[s.id] !== false
      ).length,
    [preferences]
  );

  return (
    <NotificationContext.Provider
      value={{
        permission,
        isSupported,
        preferences,
        unreadCount,
        isSettingsOpen,
        openSettings: () => setIsSettingsOpen(true),
        closeSettings: () => setIsSettingsOpen(false),
        requestSystemPermission,
        updatePreferences,
        toggleMuteAll,
        toggleCategory,
        toggleSubtype,
        enableAllNotifications,
        markAsRead,
      }}
    >
      {children}

      {/* Floating In-App Notification Alerts (bottom-right) */}
      <div className="fixed bottom-4 right-4 z-[490] flex flex-col gap-2.5 w-[380px] max-w-[calc(100vw-2rem)] pointer-events-none">
        <AnimatePresence>
          {activeAlerts.map((alert) => {
            const catMeta = NOTIFICATION_CATEGORIES[alert.category];
            const subMeta = NOTIFICATION_SUBTYPE_MAP[alert.subtype];
            return (
              <motion.div
                key={alert.id}
                initial={{ opacity: 0, x: 40, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className="pointer-events-auto bg-white rounded-xl border border-gray-200 shadow-xl overflow-hidden"
              >
                <div className="p-3.5 flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => handleAlertClick(alert)}
                    className="flex-1 flex items-start gap-3 text-left min-w-0 cursor-pointer group"
                  >
                    <div
                      className={`w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg flex items-center justify-center shrink-0 border ${catMeta.badgeClass}`}
                    >
                      <NotificationCategoryIcon category={alert.category} size={17} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold border ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 truncate">
                          {subMeta.label}
                        </span>
                      </div>
                      <p className="text-[15px] sm:text-[12.5px] leading-relaxed text-gray-800 group-hover:text-brand-navy transition-colors break-words">
                        <NotificationMessageText message={alert.notification.message} />
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissAlert(alert.id)}
                    className="p-1 text-gray-400 hover:text-gray-700 rounded-md hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                    title="Închide"
                    aria-label="Închide notificarea"
                  >
                    <X size={14} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Per-Agent Notification Settings Modal (Setări Notificări) */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-[520] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsOpen(false)}
              className="fixed inset-0 bg-brand-navy/45 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-2xl max-h-[88vh] bg-white rounded-xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden z-[521]"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
                    <Settings2 size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-title text-[18px] sm:text-[16px] font-semibold text-brand-navy truncate">
                      Setări Notificări
                    </h2>
                    <p className="text-[14px] sm:text-[12px] text-gray-500">
                      Activează sau dezactivează individual fiecare categorie și tip de mesaj ({enabledSubtypesTotal}/{NOTIFICATION_SUBTYPES.length} active)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-2 rounded-lg text-gray-400 hover:text-brand-navy hover:bg-gray-100 transition-colors cursor-pointer"
                  aria-label="Închide setări notificări"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar bg-gray-50/50">
                {/* Browser Push Permission Banner */}
                {isSupported && (
                  <div className="p-3.5 rounded-lg bg-white border border-gray-200 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          permission === "granted"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {permission === "granted" ? (
                          <CheckCircle2 size={16} />
                        ) : (
                          <Volume2 size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[15px] sm:text-[12.5px] font-semibold text-gray-900">
                          {permission === "granted"
                            ? "Notificări browser / sistem active"
                            : "Activează notificările native în browser"}
                        </p>
                        <p className="text-[13px] sm:text-[11px] text-gray-500">
                          {permission === "granted"
                            ? "Vei primi alerte desktop și cu aplicația în fundal."
                            : "Permite primirea alertelor instant chiar și când tab-ul nu este activ."}
                        </p>
                      </div>
                    </div>
                    {permission !== "granted" && (
                      <button
                        type="button"
                        onClick={() => void requestSystemPermission()}
                        className="px-3 py-1.5 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold hover:bg-brand-navy-hover transition-colors cursor-pointer shrink-0"
                      >
                        Activează alerte browser
                      </button>
                    )}
                  </div>
                )}

                {/* Master Mute Switch */}
                <div className="p-3.5 rounded-lg bg-white border border-gray-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        preferences.muteAll
                          ? "bg-rose-50 text-rose-600"
                          : "bg-brand-navy/8 text-brand-navy"
                      }`}
                    >
                      {preferences.muteAll ? <BellOff size={16} /> : <Bell size={16} />}
                    </div>
                    <div>
                      <p className="text-[15px] sm:text-[13px] font-semibold text-gray-900">
                        Oprește temporar toate notificările
                      </p>
                      <p className="text-[13px] sm:text-[11px] text-gray-500">
                        Dezactivează toate categoriile și mesajele din contul tău
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.muteAll}
                    onClick={toggleMuteAll}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                      preferences.muteAll ? "bg-rose-600" : "bg-gray-200"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        preferences.muteAll ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                {/* Hierarchical Categories & Subtypes */}
                <div className={`space-y-2.5 ${preferences.muteAll ? "opacity-55 pointer-events-none" : ""}`}>
                  {NOTIFICATION_CATEGORY_ORDER.map((catId) => {
                    const catMeta = NOTIFICATION_CATEGORIES[catId];
                    const subtypes = getSubtypesForCategory(catId);
                    const isCatEnabled = preferences.categories[catId] !== false;
                    const activeSubCount = subtypes.filter(
                      (s) => isCatEnabled && preferences.subtypes[s.id] !== false
                    ).length;
                    const isExpanded = expandedCategories[catId] !== false;

                    // Group subtypes by optional `.group` label (e.g. Lead-uri / Cereri / Proprietăți)
                    const grouped: Array<{ groupName?: string; items: typeof subtypes }> = [];
                    for (const sub of subtypes) {
                      const existing = grouped.find((g) => g.groupName === sub.group);
                      if (existing) {
                        existing.items.push(sub);
                      } else {
                        grouped.push({ groupName: sub.group, items: [sub] });
                      }
                    }

                    return (
                      <div
                        key={catId}
                        className="rounded-lg bg-white border border-gray-200 overflow-hidden"
                      >
                        {/* Category Header Row */}
                        <div className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCategories((prev) => ({
                                ...prev,
                                [catId]: !isExpanded,
                              }))
                            }
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span className="text-gray-400 shrink-0">
                              {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            </span>
                            <div
                              className={`w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-lg flex items-center justify-center shrink-0 border ${catMeta.badgeClass}`}
                            >
                              <NotificationCategoryIcon category={catId} size={16} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[15px] sm:text-[13px] font-semibold text-gray-900">
                                  {catMeta.label}
                                </span>
                                <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 tabular-nums">
                                  {activeSubCount}/{subtypes.length}
                                </span>
                              </div>
                              <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                                {catMeta.description}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-label={`Activează categoria ${catMeta.label}`}
                            aria-checked={isCatEnabled && activeSubCount > 0}
                            onClick={() => toggleCategory(catId)}
                            className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                              isCatEnabled && activeSubCount > 0
                                ? "bg-brand-navy"
                                : "bg-gray-200"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                isCatEnabled && activeSubCount > 0
                                  ? "translate-x-5.5"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        {/* Subtypes List */}
                        {isExpanded && (
                          <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-2.5 space-y-2.5">
                            {grouped.map((groupBlock, gIdx) => (
                              <div key={groupBlock.groupName || `g-${gIdx}`} className="space-y-1.5">
                                {groupBlock.groupName && (
                                  <div className="text-[12px] sm:text-[10px] font-semibold uppercase tracking-wider text-gray-400 px-1 pt-0.5">
                                    {groupBlock.groupName}
                                  </div>
                                )}
                                <div className="space-y-1">
                                  {groupBlock.items.map((sub) => {
                                    const subOn =
                                      isCatEnabled && preferences.subtypes[sub.id] !== false;
                                    return (
                                      <div
                                        key={sub.id}
                                        className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-md bg-white border border-gray-100 hover:border-gray-200 transition-colors"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <p className="text-[14px] sm:text-[12px] font-medium text-gray-800">
                                            {sub.label}
                                          </p>
                                          <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                                            {sub.description}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          role="switch"
                                          aria-label={`Activează notificarea ${sub.label}`}
                                          aria-checked={subOn}
                                          onClick={() => toggleSubtype(sub.id)}
                                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                                            subOn ? "bg-brand-gold" : "bg-gray-200"
                                          }`}
                                        >
                                          <span
                                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                              subOn ? "translate-x-4.5" : "translate-x-0.5"
                                            }`}
                                          />
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 border-t border-gray-200 bg-white flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={enableAllNotifications}
                  className="text-[14px] sm:text-[12px] font-medium text-brand-navy hover:text-brand-gold transition-colors cursor-pointer"
                >
                  Activează toate notificările
                </button>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-4 py-1.5 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold hover:bg-brand-navy-hover transition-colors cursor-pointer"
                >
                  Salvează și închide
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </NotificationContext.Provider>
  );
};
