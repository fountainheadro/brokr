import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Bell,
  CheckCheck,
  Clock,
  Trash2,
  Sliders,
  Search,
  Send,
  Loader2,
  ShieldAlert,
  ChevronRight,
} from "lucide-react";
import toast from "react-hot-toast";
import { Notification, notificationsService } from "../services/notificationsService";
import { formatDistanceToNow } from "date-fns";
import { ro } from "date-fns/locale";
import { useNotifications } from "./NotificationProvider";
import { auth } from "../lib/firebase";
import { getApiAuthHeaders } from "../lib/apiAuth";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_ORDER,
  NOTIFICATION_SUBTYPE_MAP,
  SYSTEM_NOTIFICATION_SUBTYPES,
  isCanonicalNotification,
  isNotificationEnabledInPreferences,
  resolveNotificationCategory,
  resolveNotificationSubtype,
  type NotificationCategory,
} from "../core/notifications/cfg_notifications";
import {
  NotificationCategoryIcon,
  NotificationMessageText,
} from "../ui/atoms/notifications/atm_notification-visuals";

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: Notification[];
  onSelectNotification?: (notification: Notification) => void;
}

type FilterKey = "all" | "unread" | NotificationCategory;

type SystemSubtypeId =
  | "sistem_termeni"
  | "sistem_mentenanta"
  | "sistem_eroare"
  | "sistem_avertisment"
  | "sistem_informativ";

const SYSTEM_SUBTYPE_BADGE: Record<SystemSubtypeId, string> = {
  sistem_termeni: "bg-slate-100 text-slate-800 border-slate-300",
  sistem_mentenanta: "bg-amber-50 text-amber-800 border-amber-200",
  sistem_eroare: "bg-red-50 text-red-700 border-red-200",
  sistem_avertisment: "bg-orange-50 text-orange-800 border-orange-200",
  sistem_informativ: "bg-sky-50 text-sky-700 border-sky-200",
};

function formatNotificationTime(createdAt: any): string {
  if (!createdAt) return "Acum";
  try {
    let date: Date;
    if (typeof createdAt?.toDate === "function") {
      date = createdAt.toDate();
    } else if (typeof createdAt?.seconds === "number") {
      date = new Date(createdAt.seconds * 1000);
    } else {
      date = new Date(createdAt);
    }
    if (Number.isNaN(date.getTime())) return "Recent";
    return formatDistanceToNow(date, { addSuffix: true, locale: ro });
  } catch {
    return "Recent";
  }
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onSelectNotification,
}) => {
  const { openSettings, preferences } = useNotifications();
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    async function verifySuperAdmin() {
      if (!isOpen || !auth.currentUser) {
        if (active) setIsPlatformAdmin(false);
        return;
      }
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch("/api/platform/me", { headers });
        if (active) setIsPlatformAdmin(res.ok);
      } catch {
        if (active) setIsPlatformAdmin(false);
      }
    }
    void verifySuperAdmin();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSystemComposer, setShowSystemComposer] = useState(false);
  const [systemSubtype, setSystemSubtype] = useState<SystemSubtypeId>("sistem_informativ");
  const [broadcastTitle, setBroadcastTitle] = useState("");
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  // Escape key closes drawer
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Keep strictly canonical notifications enabled by the agent's preferences
  const visibleNotifications = useMemo(() => {
    return notifications.filter(
      (n) => isCanonicalNotification(n) && isNotificationEnabledInPreferences(preferences, n)
    );
  }, [notifications, preferences]);

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const countsByCategory = useMemo(() => {
    const map: Record<NotificationCategory, { total: number; unread: number }> = {
      sistem: { total: 0, unread: 0 },
      inchirieri: { total: 0, unread: 0 },
      vanzari: { total: 0, unread: 0 },
      matching: { total: 0, unread: 0 },
      calendar: { total: 0, unread: 0 },
      documente: { total: 0, unread: 0 },
      contacte: { total: 0, unread: 0 },
      academie: { total: 0, unread: 0 },
    };
    for (const n of visibleNotifications) {
      const cat = resolveNotificationCategory(n);
      if (!cat) continue;
      map[cat].total += 1;
      if (!n.read) map[cat].unread += 1;
    }
    return map;
  }, [visibleNotifications]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleNotifications.filter((n) => {
      const cat = resolveNotificationCategory(n);
      if (!cat) return false;
      if (activeFilter === "unread" && n.read) return false;
      if (activeFilter !== "all" && activeFilter !== "unread" && cat !== activeFilter) {
        return false;
      }
      if (q) {
        const sub = resolveNotificationSubtype(n);
        const subLabel = sub ? NOTIFICATION_SUBTYPE_MAP[sub].label : "";
        const hay = `${n.title || ""} ${n.message || ""} ${subLabel} ${
          NOTIFICATION_CATEGORIES[cat].label
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [visibleNotifications, activeFilter, searchQuery]);

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.read) {
      void notificationsService.markAsRead(notification.id);
    }
    onSelectNotification?.(notification);
    onClose();
  };

  const handleMarkAllAsRead = async () => {
    await notificationsService.markAllAsRead(visibleNotifications);
    toast.success("Toate notificările au fost marcate ca citite.");
  };

  const handleDeleteNotification = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await notificationsService.deleteNotification(id);
  };

  const handleSendSystemBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = broadcastTitle.trim();
    const message = broadcastMessage.trim();
    if (!title || !message) {
      toast.error("Completează titlul și mesajul notificării de sistem.");
      return;
    }
    setIsSendingBroadcast(true);
    try {
      const res = await notificationsService.sendSystemBroadcast({
        subtype: systemSubtype,
        title,
        message,
      });
      toast.success(`Notificare Sistem trimisă către ${res.sentCount} utilizatori.`);
      setBroadcastTitle("");
      setBroadcastMessage("");
      setShowSystemComposer(false);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la trimiterea notificării de sistem.");
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[400]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
          />

          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[calc(100vw-3.5rem)] md:w-[460px] md:max-w-[85vw] bg-white shadow-2xl border-l border-gray-200 flex flex-col z-[401] font-sans"
          >
            {/* Header */}
            <div className="min-h-[64px] sm:min-h-14 px-4 sm:px-5 py-2.5 border-b border-gray-200 bg-white flex items-center justify-between gap-2 shrink-0 select-none">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 sm:w-7 sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 text-brand-navy flex items-center justify-center shrink-0">
                  <Bell size={14} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                      Notificări
                    </h2>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[12px] sm:text-[11px] font-semibold rounded bg-brand-gold text-white tabular-nums shrink-0">
                        {unreadCount}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] sm:text-[11px] text-gray-500 truncate">
                    Click pe o notificare pentru a deschide detaliul direct
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isPlatformAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowSystemComposer((prev) => !prev)}
                    className={`p-2 rounded-md transition-colors cursor-pointer ${
                      showSystemComposer
                        ? "bg-brand-navy text-white"
                        : "text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                    }`}
                    title="Trimite notificare Sistem"
                  >
                    <ShieldAlert size={15} />
                  </button>
                )}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllAsRead()}
                    className="p-2 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                    title="Marchează toate ca citite"
                  >
                    <CheckCheck size={15} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={openSettings}
                  className="p-2 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                  title="Setări notificări"
                >
                  <Sliders size={15} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer focus:outline-none"
                  title="Închide meniul"
                  aria-label="Închide meniul"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Super Admin System Notification Composer */}
            {isPlatformAdmin && showSystemComposer && (
              <form
                onSubmit={handleSendSystemBroadcast}
                className="px-5 py-3.5 bg-slate-50 border-b border-gray-200 space-y-2.5 shrink-0"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <ShieldAlert size={13} />
                    Notificare Sistem (Super Admin)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSystemComposer(false)}
                    className="text-[13px] sm:text-[11px] text-gray-500 hover:text-gray-800 cursor-pointer"
                  >
                    Anulează
                  </button>
                </div>

                <div>
                  <select
                    value={systemSubtype}
                    onChange={(e) => setSystemSubtype(e.target.value as SystemSubtypeId)}
                    className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold"
                    aria-label="Tip notificare sistem"
                  >
                    {SYSTEM_NOTIFICATION_SUBTYPES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="Titlu notificare sistem..."
                  maxLength={140}
                  className="w-full h-[44px] sm:h-8 px-2.5 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold"
                />

                <textarea
                  rows={2}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="Mesaj pentru utilizatori..."
                  maxLength={1000}
                  className="w-full p-2.5 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold resize-none"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSendingBroadcast}
                    className="h-[44px] sm:h-8 px-3.5 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold hover:bg-brand-navy-hover transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingBroadcast ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Send size={13} />
                    )}
                    <span>Trimite notificare Sistem</span>
                  </button>
                </div>
              </form>
            )}

            {/* Search + Category Filters */}
            <div className="px-4 py-3 border-b border-gray-200 bg-gray-50/60 space-y-2.5 shrink-0">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Caută după ID, categorie sau mesaj..."
                  className="w-full h-[44px] sm:h-8 pl-8 pr-3 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-gold"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setActiveFilter("all")}
                  className={`px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    activeFilter === "all"
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  Toate ({visibleNotifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter("unread")}
                  className={`px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    activeFilter === "unread"
                      ? "bg-brand-navy text-white border-brand-navy"
                      : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  Necitite ({unreadCount})
                </button>
                {NOTIFICATION_CATEGORY_ORDER.map((catId) => {
                  const catMeta = NOTIFICATION_CATEGORIES[catId];
                  const stats = countsByCategory[catId];
                  const isActive = activeFilter === catId;
                  return (
                    <button
                      key={catId}
                      type="button"
                      onClick={() => setActiveFilter(catId)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                        isActive
                          ? "bg-brand-navy text-white border-brand-navy"
                          : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                      }`}
                    >
                      <NotificationCategoryIcon
                        category={catId}
                        size={12}
                        className={isActive ? "text-brand-gold" : "text-gray-500"}
                      />
                      <span>{catMeta.shortLabel}</span>
                      {stats.unread > 0 && (
                        <span
                          className={`px-1 rounded text-[12px] sm:text-[10px] font-semibold tabular-nums ${
                            isActive
                              ? "bg-brand-gold text-white"
                              : "bg-brand-navy/10 text-brand-navy"
                          }`}
                        >
                          {stats.unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notification List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-gray-100">
              {preferences.muteAll ? (
                <div className="p-10 text-center space-y-2">
                  <Bell size={28} className="mx-auto text-gray-300" />
                  <p className="text-[15px] sm:text-[13px] font-semibold text-gray-700">
                    Notificările sunt oprite temporar
                  </p>
                  <p className="text-[14px] sm:text-[12px] text-gray-500">
                    Reactivează-le oricând din Setări Notificări.
                  </p>
                  <button
                    type="button"
                    onClick={openSettings}
                    className="mt-2 px-3 py-1.5 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold cursor-pointer"
                  >
                    Deschide Setări
                  </button>
                </div>
              ) : filteredNotifications.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Bell size={28} className="mx-auto text-gray-300" />
                  <p className="text-[15px] sm:text-[13px] font-semibold text-gray-700">
                    Nu există notificări în această selecție
                  </p>
                  <p className="text-[14px] sm:text-[12px] text-gray-500">
                    Alertele noi vor apărea aici în timp real.
                  </p>
                </div>
              ) : (
                filteredNotifications.map((notification) => {
                  const category = resolveNotificationCategory(notification) || "sistem";
                  const subtype = resolveNotificationSubtype(notification);
                  const catMeta = NOTIFICATION_CATEGORIES[category];
                  const subMeta = subtype ? NOTIFICATION_SUBTYPE_MAP[subtype] : null;
                  const systemBadgeClass =
                    subtype && subtype in SYSTEM_SUBTYPE_BADGE
                      ? SYSTEM_SUBTYPE_BADGE[subtype as SystemSubtypeId]
                      : null;

                  return (
                    <div
                      key={notification.id}
                      onClick={() => handleNotificationClick(notification)}
                      className={`group px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                        notification.read
                          ? "bg-white hover:bg-gray-50"
                          : "bg-brand-gold/[0.05] hover:bg-brand-gold/[0.09]"
                      }`}
                    >
                      {/* Exact main-menu category icon */}
                      <div className="relative shrink-0 mt-0.5">
                        <div
                          className={`w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg flex items-center justify-center border ${
                            systemBadgeClass || catMeta.badgeClass
                          }`}
                        >
                          <NotificationCategoryIcon category={category} size={17} />
                        </div>
                        {!notification.read && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-brand-gold ring-2 ring-white" />
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-semibold border ${
                                systemBadgeClass || catMeta.badgeClass
                              }`}
                            >
                              {catMeta.label}
                            </span>
                            {subMeta && (
                              <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 truncate">
                                {subMeta.group ? `${subMeta.group} • ` : ""}
                                {subMeta.label}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => void handleDeleteNotification(e, notification.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-all cursor-pointer"
                              title="Șterge notificarea"
                              aria-label="Șterge notificarea"
                            >
                              <Trash2 size={13} />
                            </button>
                            <ChevronRight
                              size={14}
                              className="text-gray-300 group-hover:text-brand-navy transition-colors"
                            />
                          </div>
                        </div>

                        <p
                          className={`text-[15px] sm:text-[12.5px] leading-relaxed break-words ${
                            notification.read
                              ? "text-gray-600 font-normal"
                              : "text-gray-900 font-medium"
                          }`}
                        >
                          <NotificationMessageText message={notification.message} />
                        </p>

                        <div className="mt-1.5 flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-400">
                          <Clock size={11} />
                          <span>{formatNotificationTime(notification.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
