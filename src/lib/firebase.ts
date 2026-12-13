import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  terminate,
  clearIndexedDbPersistence,
  type Firestore,
} from 'firebase/firestore';
import type { Messaging } from 'firebase/messaging';
import firebaseConfig from '../../firebase-applet-config.json';

export type FirestoreCacheMode = 'indexeddb-multi-tab' | 'memory-fallback' | 'server';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

let resolvedCacheMode: FirestoreCacheMode = 'server';

export const db: Firestore = (() => {
  if (typeof window !== 'undefined') {
    try {
      // Use memoryLocalCache to avoid the @firebase/firestore 12.x multi-tab IndexedDB
      // SharedClientState target-cleanup race (__PRIVATE_removeAndCleanupTarget / ID: b815)
      // when multiple browser tabs or iframe previews interact with live onSnapshot listeners.
      const instance = initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId
      );
      resolvedCacheMode = 'memory-fallback';
      return instance;
    } catch {
      resolvedCacheMode = 'memory-fallback';
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
  resolvedCacheMode = 'server';
  return getFirestore(app, firebaseConfig.firestoreDatabaseId); /* CRITICAL: The app will break without this line */
})();

export const firestoreCacheMode: FirestoreCacheMode = resolvedCacheMode;

/**
 * Terminates the local Firestore client and purges IndexedDB offline persistence
 * on explicit user sign-out so no prior account or agency records remain on disk.
 * Returns true if the local instance was terminated (caller should reload to mint a fresh runtime).
 */
export async function clearLocalFirestorePersistenceOnSignOut(): Promise<boolean> {
  if (typeof window === 'undefined' || resolvedCacheMode !== 'indexeddb-multi-tab') {
    return false;
  }
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
    return true;
  } catch (err) {
    console.warn('[Firebase] Could not purge IndexedDB persistence on sign-out:', err);
    return false;
  }
}

export const auth = getAuth(app);

export function isCrossOriginIframeContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self === window.top) return false;
    // Accessing top.location.href throws SecurityError across origins
    void window.top?.location?.href;
    return false;
  } catch {
    return true;
  }
}

function hasRequiredPushApis(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (!window.isSecureContext) return false;
  if (navigator.cookieEnabled === false) return false;
  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('indexedDB' in window)
  ) {
    return false;
  }
  return true;
}

let fcmInstancePromise: Promise<Messaging | null> | null = null;

// Memoized, lazy Messaging getter that avoids detached unsupported-browser rejections in sandboxed iframes
export const getFCM = (): Promise<Messaging | null> => {
  if (fcmInstancePromise) return fcmInstancePromise;

  fcmInstancePromise = (async (): Promise<Messaging | null> => {
    try {
      if (isCrossOriginIframeContext() || !hasRequiredPushApis()) {
        return null;
      }
      const { isSupported, getMessaging } = await import('firebase/messaging');
      const supported = await isSupported().catch(() => false);
      if (!supported) {
        return null;
      }
      return getMessaging(app);
    } catch {
      return null;
    }
  })();

  return fcmInstancePromise;
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
