import React from "react";
import {
  Calendar,
  FileSignature,
  GitCompareArrows,
  GraduationCap,
  KeyRound,
  ShieldAlert,
  Tag,
  Users,
} from "lucide-react";
import {
  NOTIFICATION_CATEGORIES,
  tokenizeNotificationMessage,
  type NotificationCategory,
  type NotificationIconName,
} from "../../../core/notifications/cfg_notifications";

export interface NotificationCategoryIconProps {
  category: NotificationCategory;
  size?: number;
  className?: string;
}

const ICON_MAP: Record<NotificationIconName, React.FC<{ size?: number; className?: string }>> = {
  ShieldAlert,
  KeyRound,
  Tag,
  GitCompareArrows,
  Calendar,
  FileSignature,
  Users,
  GraduationCap,
};

/**
 * Renders the exact Lucide icon from the main CRM navigation menu (`Sidebar.tsx`)
 * for each notification category.
 */
export const NotificationCategoryIcon: React.FC<NotificationCategoryIconProps> = ({
  category,
  size = 16,
  className = "",
}) => {
  const meta = NOTIFICATION_CATEGORIES[category] || NOTIFICATION_CATEGORIES.sistem;
  const IconComp = ICON_MAP[meta.iconName] || ShieldAlert;
  return <IconComp size={size} className={className} />;
};

export interface NotificationMessageTextProps {
  message: string;
  className?: string;
  tagClassName?: string;
}

/**
 * Safely renders notification body text with inline `[#CODE]` tokens styled as crisp ID tags.
 * Never uses dangerouslySetInnerHTML.
 */
export const NotificationMessageText: React.FC<NotificationMessageTextProps> = ({
  message,
  className = "",
  tagClassName = "",
}) => {
  const segments = React.useMemo(() => tokenizeNotificationMessage(message), [message]);
  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.type === "tag" ? (
          <span
            key={`${seg.value}-${idx}`}
            className={`inline-flex items-center px-1.5 py-[1px] mx-0.5 rounded bg-brand-navy/8 border border-brand-navy/15 font-mono text-[13px] sm:text-[11px] font-semibold text-brand-navy leading-tight align-baseline ${tagClassName}`}
          >
            {seg.value}
          </span>
        ) : (
          <React.Fragment key={`t-${idx}`}>{seg.value}</React.Fragment>
        )
      )}
    </span>
  );
};
