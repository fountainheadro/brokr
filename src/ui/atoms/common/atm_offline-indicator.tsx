import React, { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

/**
 * Non-intrusive offline notice shown only when browser connectivity drops.
 */
export const AtmOfflineIndicator: React.FC = React.memo(() => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[95] flex items-center gap-2 rounded-lg bg-brand-navy text-white border border-brand-gold/40 px-3 py-2 text-[13px] sm:text-xs font-medium shadow-lg"
    >
      <WifiOff size={14} className="text-brand-gold shrink-0" />
      <span>Mod offline — conexiunea la internet este întreruptă.</span>
    </div>
  );
});

AtmOfflineIndicator.displayName = "AtmOfflineIndicator";
