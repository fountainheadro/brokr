import React from "react";
import { Loader2 } from "lucide-react";

export interface AtmLoadMoreButtonProps {
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
  disabled?: boolean;
  showWhenDisabled?: boolean;
  title?: string;
  disabledTitle?: string;
  inline?: boolean;
  className?: string;
}

/**
 * Unified secondary "Încarcă mai multe" button used across all paginated CRM lists
 * (Leads, Cereri, Proprietăți, Contacte, Șabloane, Documente generate, Piața Imobiliară, Auto Crawl).
 * Always loads 9 additional items per click with a crisp secondary white-bordered look.
 */
export const AtmLoadMoreButton: React.FC<AtmLoadMoreButtonProps> = React.memo(({
  hasMore,
  isLoading,
  onLoadMore,
  disabled = false,
  showWhenDisabled = false,
  title = "Încarcă următoarele 9 înregistrări",
  disabledTitle = "Toate înregistrările disponibile au fost încărcate",
  inline = false,
  className = "",
}) => {
  if (!hasMore && !showWhenDisabled) return null;

  const isDisabled = !hasMore || isLoading || disabled;

  const buttonEl = (
    <button
      type="button"
      onClick={onLoadMore}
      disabled={isDisabled}
      title={hasMore ? title : disabledTitle}
      className={`inline-flex items-center justify-center gap-1.5 h-[44px] sm:h-8 px-3.5 rounded-md border border-gray-200 bg-white text-gray-700 text-[13px] sm:text-xs font-medium shadow-2xs hover:bg-gray-50 hover:text-brand-navy disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-gray-700 transition-colors cursor-pointer ${inline ? className : ""}`}
    >
      {isLoading && <Loader2 size={13} className="animate-spin text-gray-500" />}
      <span>{isLoading ? "Se încarcă..." : "Încarcă mai multe"}</span>
    </button>
  );

  if (inline) return buttonEl;

  return <div className={`flex items-center justify-center py-4 ${className}`}>{buttonEl}</div>;
});

AtmLoadMoreButton.displayName = "AtmLoadMoreButton";

