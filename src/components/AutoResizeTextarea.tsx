import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from "react";

export interface AutoResizeTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "rows"> {
  /** "md" matches 36px detail inputs (h-9); "sm" matches 32px form inputs (h-8). */
  sizeVariant?: "sm" | "md";
  /** Optional cap in px; when unset, grows cleanly to match all content lines. */
  maxHeightPx?: number;
}

/**
 * Textarea that starts at exact single-line textfield height (36px for detail views,
 * 32px for compact forms) and expands automatically to match content rows so there
 * is 0px height shift between view mode and edit mode.
 */
export const AutoResizeTextarea = forwardRef<HTMLTextAreaElement, AutoResizeTextareaProps>(
  ({ sizeVariant = "md", maxHeightPx, value, defaultValue, onChange, style, className = "", ...rest }, forwardedRef) => {
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    const minHeightPx = sizeVariant === "sm" ? 32 : 36;

    const setRefs = useCallback(
      (node: HTMLTextAreaElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          (forwardedRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = node;
        }
      },
      [forwardedRef]
    );

    const syncHeight = useCallback(() => {
      const el = innerRef.current;
      if (!el) return;
      el.style.height = "0px";
      const computed = window.getComputedStyle(el);
      const borderY =
        (parseFloat(computed.borderTopWidth) || 0) +
        (parseFloat(computed.borderBottomWidth) || 0);
      const rawTarget = Math.max(minHeightPx, Math.ceil(el.scrollHeight + borderY));
      if (maxHeightPx && rawTarget > maxHeightPx) {
        el.style.height = `${maxHeightPx}px`;
        el.style.overflowY = "auto";
      } else {
        el.style.height = `${rawTarget}px`;
        el.style.overflowY = "hidden";
      }
    }, [minHeightPx, maxHeightPx]);

    useLayoutEffect(() => {
      syncHeight();
    }, [value, defaultValue, syncHeight]);

    useEffect(() => {
      const el = innerRef.current;
      if (!el || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(() => {
        syncHeight();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, [syncHeight]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChange?.(e);
      syncHeight();
    };

    const baseClasses =
      sizeVariant === "sm"
        ? "w-full block min-h-[44px] sm:min-h-8 px-2.5 py-[5px] text-[13px] sm:text-xs leading-[20px] font-sans font-normal rounded-md border border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 outline-none shadow-none resize-none focus:border-brand-gold transition-colors disabled:opacity-60"
        : "w-full block min-h-[48px] sm:min-h-9 px-3 py-[7px] text-[14px] sm:text-[12px] leading-[20px] font-sans font-normal rounded-md border border-gray-200 bg-gray-50/90 hover:bg-gray-100/70 text-gray-900 placeholder:text-gray-400 outline-none shadow-none resize-none focus:bg-amber-50/35 focus:border-brand-gold transition-colors disabled:opacity-60";

    return (
      <textarea
        ref={setRefs}
        data-autoresize="true"
        rows={1}
        value={value}
        defaultValue={defaultValue}
        onChange={handleChange}
        style={{
          minHeight: `${minHeightPx}px`,
          ...(maxHeightPx ? { maxHeight: `${maxHeightPx}px` } : {}),
          ...style,
        }}
        className={`${baseClasses} ${className}`.trim()}
        {...rest}
      />
    );
  }
);

AutoResizeTextarea.displayName = "AutoResizeTextarea";
