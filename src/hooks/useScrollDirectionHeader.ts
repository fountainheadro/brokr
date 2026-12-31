import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

export interface UseScrollDirectionHeaderOptions {
  /** Enable or disable auto-hiding behavior (default: true). */
  enabled?: boolean;
  /** Keep header forced visible while true (e.g. drawer/modal open). */
  locked?: boolean;
  /** Ref to the header element so internal scrolls or focused inputs inside it never hide it. */
  headerRef?: React.RefObject<HTMLElement | null>;
  /** Minimum scrollTop (px) before the header can hide when scrolling down (default: 56). */
  hideAfterPx?: number;
  /** Downward scroll distance (px) required to hide (default: 8). */
  downDeltaPx?: number;
  /** Upward scroll distance (px) required to reveal (default: 6). */
  upDeltaPx?: number;
  /** Always reveal when scrollTop is at or below this threshold (default: 16). */
  topRevealPx?: number;
  /** Cooldown (ms) after toggling visibility to avoid layout-shift scroll feedback loops (default: 260). */
  transitionLockMs?: number;
  /** Minimum vertical scrollable overflow (px) required before hiding is allowed (default: 120). */
  minScrollableRangePx?: number;
  /** Optional dependency value that forces the header visible when it changes. */
  resetKey?: string | number | boolean;
}

interface ScrollTrackState {
  lastTop: number;
  accumDelta: number;
}

const IGNORED_SCROLL_CONTAINER_SELECTOR =
  '[data-scroll-header-ignore="true"], [role="listbox"], [role="menu"], [role="dialog"], aside';

function isEditableElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return el.isContentEditable;
}

function getWindowScrollMetrics(): {
  scrollTop: number;
  maxScroll: number;
} {
  const docEl = document.documentElement;
  const body = document.body;
  const scrollTop = Math.max(0, window.scrollY || window.pageYOffset || docEl.scrollTop || 0);
  const scrollHeight = Math.max(docEl.scrollHeight, body ? body.scrollHeight : 0);
  const clientHeight = window.innerHeight || docEl.clientHeight || 0;
  return {
    scrollTop,
    maxScroll: Math.max(0, scrollHeight - clientHeight),
  };
}

/**
 * Chrome-style header visibility hook:
 * - Visible initially and near the top of the scroll container
 * - Hides smoothly on downward scroll past `hideAfterPx`
 * - Reappears immediately on upward scroll
 * - Works uniformly for both document/window scrolling and inner `overflow-y-auto` CRM workspaces
 */
export function useScrollDirectionHeader(
  options: UseScrollDirectionHeaderOptions = {}
): boolean {
  const {
    enabled = true,
    locked = false,
    headerRef,
    hideAfterPx = 56,
    downDeltaPx = 8,
    upDeltaPx = 6,
    topRevealPx = 16,
    transitionLockMs = 260,
    minScrollableRangePx = 120,
    resetKey,
  } = options;

  const location = useLocation();
  const [isVisible, setIsVisible] = useState<boolean>(true);
  const isVisibleRef = useRef<boolean>(true);
  const lastToggleAtRef = useRef<number>(0);
  const trackersRef = useRef<WeakMap<EventTarget, ScrollTrackState>>(new WeakMap());

  const commitVisibility = useCallback((next: boolean) => {
    if (isVisibleRef.current === next) return;
    isVisibleRef.current = next;
    lastToggleAtRef.current = performance.now();
    setIsVisible(next);
  }, []);

  // Always show header on route changes, resetKey changes, or when disabled/locked
  useEffect(() => {
    trackersRef.current = new WeakMap();
    if (!isVisibleRef.current) {
      isVisibleRef.current = true;
      lastToggleAtRef.current = performance.now();
      setIsVisible(true);
    }
  }, [location.pathname, location.search, resetKey, enabled, locked]);

  useEffect(() => {
    if (!enabled || locked) {
      commitVisibility(true);
      return;
    }

    const processScrollTarget = (
      target: EventTarget,
      scrollTop: number,
      maxScroll: number
    ) => {
      const trackers = trackersRef.current;
      let state = trackers.get(target);
      if (!state) {
        state = {
          lastTop: scrollTop < 120 ? 0 : scrollTop,
          accumDelta: 0,
        };
        trackers.set(target, state);
      }

      const now = performance.now();
      if (now - lastToggleAtRef.current < transitionLockMs) {
        state.lastTop = scrollTop;
        state.accumDelta = 0;
        return;
      }

      // Guard top overscroll / rubber-band bounce
      if (scrollTop <= 0) {
        state.lastTop = 0;
        state.accumDelta = 0;
        commitVisibility(true);
        return;
      }

      // Guard bottom overscroll / rubber-band bounce
      if (maxScroll > 0 && scrollTop >= maxScroll - 4) {
        state.lastTop = scrollTop;
        state.accumDelta = 0;
        return;
      }

      const delta = scrollTop - state.lastTop;
      state.lastTop = scrollTop;

      // Ignore horizontal-only or sub-pixel noise
      if (Math.abs(delta) < 0.5) return;

      // Always reveal when near the top
      if (scrollTop <= topRevealPx) {
        state.accumDelta = 0;
        commitVisibility(true);
        return;
      }

      // Keep visible if user is actively typing in an input inside this header
      const headerEl = headerRef?.current;
      if (
        headerEl &&
        document.activeElement &&
        headerEl.contains(document.activeElement) &&
        isEditableElement(document.activeElement)
      ) {
        state.accumDelta = 0;
        commitVisibility(true);
        return;
      }

      // Reset accumulator on direction reversal so upward reveal feels instant like Chrome
      if ((delta > 0 && state.accumDelta < 0) || (delta < 0 && state.accumDelta > 0)) {
        state.accumDelta = delta;
      } else {
        state.accumDelta += delta;
      }

      if (state.accumDelta >= downDeltaPx && scrollTop > hideAfterPx) {
        if (maxScroll >= minScrollableRangePx) {
          state.accumDelta = 0;
          commitVisibility(false);
        }
      } else if (state.accumDelta <= -upDeltaPx) {
        state.accumDelta = 0;
        commitVisibility(true);
      }
    };

    const handleWindowScroll = () => {
      const { scrollTop, maxScroll } = getWindowScrollMetrics();
      processScrollTarget(window, scrollTop, maxScroll);
    };

    const handleDocumentCaptureScroll = (event: Event) => {
      const target = event.target;
      if (
        !target ||
        target === document ||
        target === window ||
        target === document.documentElement ||
        target === document.body
      ) {
        return;
      }

      if (!(target instanceof HTMLElement)) return;

      // Ignore scrolls originating inside the header itself (e.g. search results dropdown)
      if (headerRef?.current && headerRef.current.contains(target)) return;

      // Ignore sidebars, dropdown menus, popovers, and dialogs
      if (target.closest(IGNORED_SCROLL_CONTAINER_SELECTOR)) return;

      // Ignore tiny inline boxes and horizontal-only scroll strips
      if (target.clientHeight < 220) return;
      const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight);
      if (maxScroll < 2) return;

      processScrollTarget(target, Math.max(0, target.scrollTop), maxScroll);
    };

    // Clicking sidebar navigation items switches CRM views (sometimes without URL change) — reveal header
    const handleSidebarClick = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("aside")) {
        trackersRef.current = new WeakMap();
        commitVisibility(true);
      }
    };

    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    document.addEventListener("scroll", handleDocumentCaptureScroll, {
      capture: true,
      passive: true,
    });
    document.addEventListener("click", handleSidebarClick, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleWindowScroll);
      document.removeEventListener("scroll", handleDocumentCaptureScroll, {
        capture: true,
      });
      document.removeEventListener("click", handleSidebarClick);
    };
  }, [
    enabled,
    locked,
    headerRef,
    hideAfterPx,
    downDeltaPx,
    upDeltaPx,
    topRevealPx,
    transitionLockMs,
    minScrollableRangePx,
    commitVisibility,
  ]);

  return !enabled || locked ? true : isVisible;
}
