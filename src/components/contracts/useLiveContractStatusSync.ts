import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { contractsService } from "../../services/contractsService";
import { notificationsService } from "../../services/notificationsService";
import type { GeneratedContract } from "../../types/contracts";

export const CONTRACT_SIGNED_BROADCAST_CHANNEL = "brokr_contracts_status_sync";
export const CONTRACT_SIGNED_STORAGE_KEY = "brokr_contract_signed_ping";
const DOC_SIGNED_NOTIF_STORAGE_KEY = "brokr_doc_signed_notif_v1";

function loadClientDocSignedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(DOC_SIGNED_NOTIF_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveClientDocSignedKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(DOC_SIGNED_NOTIF_STORAGE_KEY, JSON.stringify(Array.from(keys).slice(-300)));
  } catch {
    // Ignore storage quota errors
  }
}

let sharedSyncPromise: ReturnType<typeof contractsService.syncSigningStatuses> | null = null;

function runDeduplicatedSync() {
  if (!sharedSyncPromise) {
    sharedSyncPromise = contractsService.syncSigningStatuses().finally(() => {
      sharedSyncPromise = null;
    });
  }
  return sharedSyncPromise;
}

/**
 * Keeps generated contract statuses up to date immediately after each signature:
 * - Syncs on mount, window focus, visibility restore, BroadcastChannel & localStorage events
 * - Polls the zero-Firestore-read `/api/contracts/live-version` counter every 2s whenever
 *   there is at least one awaiting/partially-signed contract so remote signers (e.g. phone)
 *   trigger an immediate status update without manual refreshes.
 */
export function useLiveContractStatusSync(contracts: GeneratedContract[]) {
  const [syncing, setSyncing] = useState(false);
  const lastVersionRef = useRef<number | null>(null);

  const hasPendingSignatures = useMemo(
    () =>
      contracts.some(
        (c) =>
          c.status === "Trimis" ||
          c.status === "Parțial semnat" ||
          (c.status !== "Draft" &&
            Array.isArray(c.signers) &&
            c.signers.some((s) => s.status !== "signed"))
      ),
    [contracts]
  );

  const syncNow = useCallback(async (silent = false) => {
    if (!silent) setSyncing(true);
    try {
      const res = await runDeduplicatedSync();
      if (typeof res.version === "number") {
        lastVersionRef.current = res.version;
      }
      if (Array.isArray(res.newlySignedEvents) && res.newlySignedEvents.length > 0) {
        const sentKeys = loadClientDocSignedKeys();
        let mutated = false;
        for (const ev of res.newlySignedEvents) {
          if (ev.serverNotified) continue;
          const key = `${ev.contractId}::s${ev.signerIndex}`;
          if (sentKeys.has(key)) continue;
          sentKeys.add(key);
          mutated = true;
          const roleHint =
            ev.signerLabel && ev.signerLabel.toLowerCase() !== ev.signerName.toLowerCase()
              ? ` (${ev.signerLabel})`
              : "";
          const codeSuffix = ev.contractCode ? ` #${ev.contractCode}` : "";
          const allSignedNote =
            ev.overallStatus === "Semnat" ? " Toate părțile au semnat documentul." : "";
          void notificationsService
            .addNotification({
              title: `Document semnat: ${ev.templateName || "Document"}`,
              message: `${ev.signerName || ev.signerLabel}${roleHint} a semnat documentul${codeSuffix}.${allSignedNote}`,
              type: "documente",
              targetType: "document",
              entityId: ev.contractId,
              dedupeKey: `doc_signed__${ev.contractId}__s${ev.signerIndex}`,
            })
            .catch(() => {});
        }
        if (mutated) saveClientDocSignedKeys(sentKeys);
      }
      if (!silent) {
        if (res.syncedCount > 0) {
          toast.success(`S-au actualizat ${res.syncedCount} documente semnate.`);
        } else {
          toast.success("Statusurile documentelor sunt la zi.");
        }
      }
    } catch {
      if (!silent) toast.error("Nu s-au putut verifica statusurile.");
    } finally {
      if (!silent) setSyncing(false);
    }
  }, []);

  // Immediate sync on mount + same-browser BroadcastChannel / storage / focus events
  useEffect(() => {
    void syncNow(true);

    const handleTrigger = () => {
      void syncNow(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncNow(true);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === CONTRACT_SIGNED_STORAGE_KEY) {
        void syncNow(true);
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(CONTRACT_SIGNED_BROADCAST_CHANNEL);
        channel.onmessage = handleTrigger;
      } catch {
        channel = null;
      }
    }

    window.addEventListener("focus", handleTrigger);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", handleTrigger);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [syncNow]);

  // Lightweight live-version watcher for remote signatures (e.g. client signing on phone)
  useEffect(() => {
    if (!hasPendingSignatures) return;

    let cancelled = false;
    const checkVersion = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      try {
        const currentVersion = await contractsService.getLiveSignatureVersion();
        if (cancelled) return;
        if (lastVersionRef.current === null) {
          lastVersionRef.current = currentVersion;
          if (currentVersion > 0) {
            await syncNow(true);
          }
        } else if (currentVersion !== lastVersionRef.current) {
          lastVersionRef.current = currentVersion;
          await syncNow(true);
        }
      } catch {
        // Silent retry on next tick
      }
    };

    const intervalId = window.setInterval(() => {
      void checkVersion();
    }, 6000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [hasPendingSignatures, syncNow]);

  return { syncing, syncNow };
}
