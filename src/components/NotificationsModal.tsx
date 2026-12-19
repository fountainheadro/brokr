import React, { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Bell,
  Clock,
  CheckCircle2,
  CheckCheck,
  Settings,
  Trash2,
  Search,
  Building2,
  ShieldCheck,
  Calendar,
  FileSignature,
  KeyRound,
  Tag,
  Send,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import { Notification, notificationsService } from "../services/notificationsService";
import {
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_CATEGORY_ORDER,
  normalizeNotificationCategory,
  type NotificationCategory,
} from "../core/notifications/cfg_notifications";
import { useNotifications } from "./NotificationProvider";
import { VirtualizedStack } from "./VirtualizedList";
import { useTenantContext } from "../core/tenancy/ctx_tenant";
import { isFullAgencyAdminRole } from "../core/tenancy/svc_rbac";
import { auth } from "../lib/firebase";
import { getApiAuthHeaders } from "../lib/apiAuth";

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: Notification[];
  onSelectNotification?: (notification: Notification) => void;
}

type FilterType = "toate" | "necitite" | NotificationCategory;

export function renderNotificationCategoryIcon(
  category: NotificationCategory,
  size: number = 15,
  className?: string
): React.ReactNode {
  switch (category) {
    case "platforma":
      return <ShieldCheck size={size} className={className} />;
    case "agentie":
      return <Building2 size={size} className={className} />;
    case "activitati":
      return <Calendar size={size} className={className} />;
    case "documente":
      return <FileSignature size={size} className={className} />;
    case "inchirieri":
      return <KeyRound size={size} className={className} />;
    case "vanzari":
      return <Tag size={size} className={className} />;
  }
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onSelectNotification,
}) => {
  const { openSettings } = useNotifications();
  const { tenantContext } = useTenantContext();
  const [activeFilter, setActiveFilter] = useState<FilterType>("toate");
  const [searchQuery, setSearchQuery] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState(false);
  const isAgencyAdmin = isFullAgencyAdminRole(tenantContext?.role);

  const [composeTarget, setComposeTarget] = useState<"platforma" | "agentie" | null>(null);
  const [composeTitle, setComposeTitle] = useState("");
  const [composeMessage, setComposeMessage] = useState("");
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  useEffect(() => {
    let active = true;
    async function verifySuperAdmin() {
      if (!isOpen || !auth.currentUser) {
        if (active) setIsPlatformSuperAdmin(false);
        return;
      }
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch("/api/platform/me", { headers });
        if (active) setIsPlatformSuperAdmin(res.ok);
      } catch {
        if (active) setIsPlatformSuperAdmin(false);
      }
    }
    void verifySuperAdmin();
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Normalized categories & counts for all 6 filters
  const counts = useMemo(() => {
    const base: Record<FilterType, number> = {
      toate: notifications.length,
      necitite: 0,
      platforma: 0,
      agentie: 0,
      activitati: 0,
      documente: 0,
      inchirieri: 0,
      vanzari: 0,
    };
    for (const n of notifications) {
      if (!n.read) base.necitite++;
      const cat = normalizeNotificationCategory(n);
      base[cat]++;
    }
    return base;
  }, [notifications]);

  // Filtered notifications
  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (activeFilter === "necitite" && item.read) return false;
      if (activeFilter !== "toate" && activeFilter !== "necitite") {
        if (normalizeNotificationCategory(item) !== activeFilter) return false;
      }

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const titleMatch = item.title?.toLowerCase().includes(query);
        const msgMatch = item.message?.toLowerCase().includes(query);
        return Boolean(titleMatch || msgMatch);
      }

      return true;
    });
  }, [notifications, activeFilter, searchQuery]);

  const handleMarkAsRead = (notification: Notification) => {
    if (!notification.read && notification.id) {
      notificationsService.markAsRead(notification.id);
    }
  };

  const handleMarkAllAsRead = async () => {
    await notificationsService.markAllAsRead(notifications);
  };

  const handleDelete = async (e: React.MouseEvent, notificationId?: string) => {
    e.stopPropagation();
    if (notificationId) {
      await notificationsService.deleteNotification(notificationId);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTarget) return;
    const cleanTitle = composeTitle.trim();
    const cleanMessage = composeMessage.trim();
    if (!cleanTitle || !cleanMessage) {
      toast.error("Completează titlul și mesajul notificării.");
      return;
    }

    setIsSendingBroadcast(true);
    try {
      if (composeTarget === "platforma") {
        const res = await notificationsService.sendPlatformBroadcast({
          title: cleanTitle,
          message: cleanMessage,
        });
        toast.success(`Mesaj Platformă trimis către ${res.sentCount} utilizatori.`);
      } else {
        const res = await notificationsService.sendAgencyBroadcast({
          title: cleanTitle,
          message: cleanMessage,
        });
        toast.success(`Mesaj Agenție trimis către ${res.sentCount} membri.`);
      }
      setComposeTitle("");
      setComposeMessage("");
      setComposeTarget(null);
    } catch (err: any) {
      toast.error(err?.message || "Eroare la trimiterea mesajului.");
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return "";
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleString("ro-RO", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const filterTabs: Array<{
    id: FilterType;
    label: string;
    count: number;
    icon?: React.ReactNode;
  }> = [
    { id: "toate", label: "Toate", count: counts.toate },
    { id: "necitite", label: "Necitite", count: counts.necitite },
    ...NOTIFICATION_CATEGORY_ORDER.map((cat) => ({
      id: cat as FilterType,
      label: NOTIFICATION_CATEGORY_META[cat].label,
      count: counts[cat],
      icon: renderNotificationCategoryIcon(cat, 12),
    })),
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-xs z-[999]"
          />

          {/* Full-Height Drawer Menu from the Right */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed inset-y-0 right-0 w-[30%] min-w-[320px] max-w-[30%] h-full bg-white z-[1000] flex flex-col border-l border-gray-200 shadow-2xl overflow-hidden"
          >
            {/* 1. Drawer Header */}
            <div className="h-12 px-5 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-md bg-brand-navy/5 border border-brand-navy/15 flex items-center justify-center text-brand-navy shrink-0">
                  <Bell size={14} />
                </span>
                <h3 className="text-[13px] font-semibold text-brand-navy truncate">
                  Notificări
                </h3>
                {counts.necitite > 0 && (
                  <span className="text-[11px] font-normal px-2 py-0.5 rounded bg-brand-navy/10 text-brand-navy tabular-nums shrink-0">
                    {counts.necitite}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors cursor-pointer shrink-0"
                title="Închide meniul"
              >
                <X size={16} />
              </button>
            </div>

            {/* 2. Top Filter Menu & Admin Broadcast Shortcuts */}
            <div className="px-5 py-3 border-b border-gray-200 bg-white shrink-0 space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {filterTabs.map((tab) => {
                  const isActive = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`h-7 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer select-none ${
                        isActive
                          ? "bg-brand-navy text-white shadow-xs"
                          : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                      }`}
                    >
                      {tab.icon && (
                        <span className={isActive ? "text-brand-gold" : "text-gray-500"}>
                          {tab.icon}
                        </span>
                      )}
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10px] font-sans font-normal tabular-nums px-1 py-0 rounded ${
                          isActive
                            ? "bg-brand-gold text-white"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Admin Broadcast Triggers (Super Admin -> Platformă, Agency Admin -> Agenție) */}
              {(isPlatformSuperAdmin || isAgencyAdmin) && (
                <div className="flex flex-wrap items-center gap-2">
                  {isPlatformSuperAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setComposeTarget((prev) => (prev === "platforma" ? null : "platforma"))
                      }
                      className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        composeTarget === "platforma"
                          ? "bg-brand-navy text-white border-brand-navy"
                          : "bg-white text-brand-navy border-brand-navy/20 hover:bg-brand-navy/5"
                      }`}
                    >
                      <ShieldCheck size={12} />
                      <span>Trimite mesaj Platformă</span>
                    </button>
                  )}
                  {isAgencyAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setComposeTarget((prev) => (prev === "agentie" ? null : "agentie"))
                      }
                      className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        composeTarget === "agentie"
                          ? "bg-brand-navy text-white border-brand-navy"
                          : "bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                      }`}
                    >
                      <Building2 size={12} />
                      <span>Trimite mesaj Agenție</span>
                    </button>
                  )}
                </div>
              )}

              {/* Inline Single-Column Broadcast Composer */}
              {composeTarget && (
                <form
                  onSubmit={handleSendBroadcast}
                  className="p-3 rounded-lg border border-gray-200 bg-gray-50/70 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-brand-navy flex items-center gap-1.5">
                      {renderNotificationCategoryIcon(composeTarget, 13, "text-brand-gold")}
                      <span>
                        {composeTarget === "platforma"
                          ? "Mesaj nou Platformă (Super Admin)"
                          : "Mesaj nou Agenție (Admin Agenție)"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setComposeTarget(null)}
                      className="text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <input
                    type="text"
                    required
                    maxLength={140}
                    placeholder="Titlu notificare..."
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-navy"
                  />

                  <textarea
                    rows={2}
                    required
                    maxLength={1000}
                    placeholder="Scrie mesajul..."
                    value={composeMessage}
                    onChange={(e) => setComposeMessage(e.target.value)}
                    className="w-full p-2.5 text-xs bg-white border border-gray-200 rounded-md focus:outline-none focus:border-brand-navy resize-none"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setComposeTarget(null)}
                      className="h-7 px-2.5 text-[11px] text-gray-600 hover:bg-gray-200/70 rounded-md cursor-pointer"
                    >
                      Anulează
                    </button>
                    <button
                      type="submit"
                      disabled={isSendingBroadcast}
                      className="h-7 px-3 text-[11px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isSendingBroadcast ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Send size={12} className="text-brand-gold" />
                      )}
                      <span>Trimite</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Quick Search in notifications */}
              {notifications.length > 5 && (
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="text"
                    placeholder="Filtrează în notificări..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-7 pl-8 pr-8 text-[12px] font-normal bg-gray-50/70 border border-gray-200 rounded-md focus:bg-white focus:outline-none focus:border-brand-navy transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 3. Notifications List Area */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto custom-scrollbar">
              {filteredNotifications.length > 0 ? (
                <VirtualizedStack
                  items={filteredNotifications}
                  scrollContainerRef={scrollContainerRef}
                  getItemKey={(notification, idx) => notification.id || `notif-${idx}`}
                  estimateItemHeight={90}
                  overscanRatio={0.5}
                  className="divide-y divide-gray-100"
                  renderItem={(notification, _idx, itemRef) => {
                    const category = normalizeNotificationCategory(notification);
                    const meta = NOTIFICATION_CATEGORY_META[category];
                    return (
                      <div
                        ref={itemRef}
                        onClick={() => {
                          handleMarkAsRead(notification);
                          onSelectNotification?.(notification);
                          onClose();
                        }}
                        className={`group w-full px-4 py-3 flex items-start justify-between transition-colors cursor-pointer select-none text-left relative ${
                          notification.read
                            ? "bg-white hover:bg-gray-50/70 opacity-75"
                            : "bg-brand-navy/[0.02] hover:bg-brand-navy/[0.05]"
                        }`}
                      >
                        {/* Unread Left Border / Indicator */}
                        {!notification.read && (
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-brand-gold" />
                        )}

                        <div className="flex items-start gap-3 min-w-0 pr-3">
                          {/* Category Icon Box */}
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-1 ${meta.boxStyle}`}
                          >
                            {renderNotificationCategoryIcon(category, 15, meta.iconColorClass)}
                          </div>

                          {/* Title, message & timestamp */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h4
                                className={`font-title text-xs font-semibold leading-tight truncate ${
                                  notification.read ? "text-gray-800" : "text-gray-900"
                                }`}
                              >
                                {notification.title}
                              </h4>
                              {!notification.read && (
                                <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0" />
                              )}
                            </div>

                            <p
                              className={`text-[12px] leading-snug mt-1 ${
                                notification.read ? "text-gray-500" : "text-gray-700"
                              }`}
                            >
                              {notification.message}
                            </p>

                            <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-2 font-normal">
                              <Clock size={11} className="text-gray-400 shrink-0" />
                              <span>{formatDate(notification.createdAt)}</span>
                              {notification.senderName && (
                                <>
                                  <span>•</span>
                                  <span className="truncate">{notification.senderName}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right Badge & Quick Actions */}
                        <div className="flex flex-col items-end gap-2 shrink-0 pt-1">
                          <span
                            className={`text-[10px] font-semibold px-2 py-1 rounded border shrink-0 flex items-center gap-1 ${meta.badgeStyle}`}
                          >
                            {renderNotificationCategoryIcon(category, 10)}
                            <span>{meta.label}</span>
                          </span>

                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {!notification.read && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMarkAsRead(notification);
                                }}
                                className="p-1 text-gray-400 hover:text-emerald-600 hover:bg-gray-100 rounded cursor-pointer"
                                title="Marchează citită"
                              >
                                <CheckCircle2 size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, notification.id)}
                              className="p-1 text-gray-400 hover:text-rose-600 hover:bg-gray-100 rounded cursor-pointer"
                              title="Șterge notificarea"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
                  <div className="w-14 h-14 rounded-full bg-gray-50 border border-dashed border-gray-200 flex items-center justify-center mb-3 text-gray-300">
                    <Bell size={24} />
                  </div>
                  <p className="text-xs font-semibold text-gray-800">
                    Nicio notificare găsită
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1 max-w-[240px]">
                    {activeFilter === "toate"
                      ? "Vei primi aici alerte pentru Platformă, Agenție, Activități, Documente, Închirieri și Vânzări."
                      : `Nu există notificări în categoria "${filterTabs.find((t) => t.id === activeFilter)?.label}".`}
                  </p>
                </div>
              )}
            </div>

            {/* 4. Fixed Action Buttons at Base */}
            <div className="p-4 border-t border-gray-200 bg-gray-50/80 shrink-0 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openSettings();
                }}
                className="h-8 px-3 text-[12px] font-normal text-gray-600 hover:text-brand-navy bg-white border border-gray-200 hover:bg-gray-100 rounded-md transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                title="Configurare Alerte Push"
              >
                <Settings size={13} />
                <span>Setări Alerte</span>
              </button>

              <button
                type="button"
                onClick={handleMarkAllAsRead}
                disabled={counts.necitite === 0}
                className="h-8 px-4 text-[12px] font-semibold bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <CheckCheck size={14} className="text-brand-gold" />
                <span>
                  Marchează citite{counts.necitite > 0 ? ` (${counts.necitite})` : ""}
                </span>
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
