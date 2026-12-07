import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { toast } from "react-hot-toast";
import {
  INITIAL_WORKSPACE_PAGE_SIZE,
  appendUniqueItems,
  mergePaginatedItems,
} from "../utils/homeWorkspaceUtils";

export interface PaginatedSubscriptionMeta {
  tailCursor: unknown | null;
  hasMore: boolean;
}

export interface PaginatedPageResult<T> {
  items: T[];
  nextCursor: unknown | null;
  hasMore: boolean;
}

export interface UsePaginatedSubscriptionOptions<T extends { id?: string }> {
  enabled: boolean;
  /** Reset live & cursor state whenever this identity key changes (e.g. `${uid}:${tenantId}`). */
  resetKey: string;
  /** Clears live items immediately when disabled (default: false — keeps cached head while tab inactive). */
  clearLiveWhenDisabled?: boolean;
  pageSize?: number;
  subscribe: (
    onData: (items: T[]) => void,
    options: { limit: number; onPageMeta: (meta: PaginatedSubscriptionMeta) => void }
  ) => () => void;
  fetchPage: (params: { pageSize: number; cursor: unknown }) => Promise<PaginatedPageResult<T>>;
  loadMoreErrorMessage: string;
  logLabel: string;
}

export interface UsePaginatedSubscriptionResult<T extends { id?: string }> {
  items: T[];
  setItems: (updater: React.SetStateAction<T[]>) => void;
  setLiveItems: React.Dispatch<React.SetStateAction<T[]>>;
  hasMore: boolean;
  isLoadingMore: boolean;
  activeCursor: unknown | null;
  loadMore: () => Promise<void>;
}

/**
 * Reusable bounded cursor-pagination + live head subscription hook.
 * Guarantees 9-item initial loads + 9-item "Încarcă mai multe" pages with deduplication
 * across all paginated CRM collections (Leads, Contacts, Contract Templates, Generated Contracts).
 */
export function usePaginatedSubscription<T extends { id?: string }>(
  options: UsePaginatedSubscriptionOptions<T>
): UsePaginatedSubscriptionResult<T> {
  const {
    enabled,
    resetKey,
    clearLiveWhenDisabled = false,
    pageSize = INITIAL_WORKSPACE_PAGE_SIZE,
    subscribe,
    fetchPage,
    loadMoreErrorMessage,
    logLabel,
  } = options;

  const [liveItems, setLiveItems] = useState<T[]>([]);
  const [olderItems, setOlderItems] = useState<T[]>([]);
  const [headCursor, setHeadCursor] = useState<unknown | null>(null);
  const [headHasMore, setHeadHasMore] = useState<boolean>(false);
  const [extraCursor, setExtraCursor] = useState<unknown | null>(null);
  const [extraHasMore, setExtraHasMore] = useState<boolean | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  const subscribeRef = useRef(subscribe);
  subscribeRef.current = subscribe;
  const fetchPageRef = useRef(fetchPage);
  fetchPageRef.current = fetchPage;

  useEffect(() => {
    setOlderItems([]);
    setExtraCursor(null);
    setExtraHasMore(null);
    setHeadCursor(null);
    setHeadHasMore(false);

    if (!enabled) {
      if (clearLiveWhenDisabled) {
        setLiveItems([]);
      }
      return;
    }

    setLiveItems([]);

    const unsubscribe = subscribeRef.current(
      (updated) => {
        setLiveItems(updated);
      },
      {
        limit: pageSize,
        onPageMeta: (meta) => {
          setHeadCursor(meta.tailCursor);
          setHeadHasMore(meta.hasMore);
        },
      }
    );

    return () => {
      unsubscribe();
    };
  }, [enabled, resetKey, clearLiveWhenDisabled, pageSize]);

  const items = useMemo(
    () => mergePaginatedItems(liveItems, olderItems),
    [liveItems, olderItems]
  );

  const setItems = useCallback((updater: React.SetStateAction<T[]>) => {
    if (typeof updater === "function") {
      setLiveItems((prev) => updater(prev));
      setOlderItems((prev) => (prev.length > 0 ? updater(prev) : prev));
    } else {
      setLiveItems(updater);
      if (updater.length === 0) {
        setOlderItems([]);
      }
    }
  }, []);

  const hasMore = extraHasMore !== null ? extraHasMore : headHasMore;
  const activeCursor = extraHasMore !== null ? extraCursor : headCursor;

  const loadMore = useCallback(async () => {
    if (!hasMore || !activeCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await fetchPageRef.current({
        pageSize,
        cursor: activeCursor,
      });
      setOlderItems((prev) => appendUniqueItems(prev, page.items));
      setExtraCursor(page.nextCursor);
      setExtraHasMore(page.hasMore);
    } catch (err) {
      console.error(`Failed loading next ${logLabel} page:`, err);
      toast.error(loadMoreErrorMessage);
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, activeCursor, isLoadingMore, pageSize, logLabel, loadMoreErrorMessage]);

  return {
    items,
    setItems,
    setLiveItems,
    hasMore,
    isLoadingMore,
    activeCursor,
    loadMore,
  };
}

/**
 * Lazily enables mounting a modal on its first open while preserving
 * subsequent exit animations cleanly.
 */
export function useHasOpened(isOpen: boolean): boolean {
  const [hasOpened, setHasOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen) setHasOpened(true);
  }, [isOpen]);
  return hasOpened;
}
