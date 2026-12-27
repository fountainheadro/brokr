import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Newspaper, X, ArrowUpRight, Globe, Lock } from "lucide-react";
import type { PlatformNewsArticle } from "../../../core/news/typ_news";

const DISMISSED_STORAGE_KEY = "brokr_dashboard_dismissed_platform_news_v1";

function loadSessionDismissedIds(): string[] {
  try {
    const raw = sessionStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function saveSessionDismissedIds(ids: string[]): void {
  try {
    sessionStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage limits
  }
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  return new Date(ts).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export interface OrgDashboardPlatformNewsRowProps {
  articles: PlatformNewsArticle[];
}

export const OrgDashboardPlatformNewsRow: React.FC<OrgDashboardPlatformNewsRowProps> = React.memo(
  ({ articles }) => {
    const navigate = useNavigate();
    const [dismissedIds, setDismissedIds] = useState<string[]>(() => loadSessionDismissedIds());

    const visibleArticles = useMemo(
      () => articles.slice(0, 3).filter((art) => !dismissedIds.includes(art.id)),
      [articles, dismissedIds]
    );

    if (visibleArticles.length === 0) {
      return null;
    }

    const handleDismissOne = (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setDismissedIds((prev) => {
        const next = prev.includes(id) ? prev : [...prev, id];
        saveSessionDismissedIds(next);
        return next;
      });
    };

    const handleDismissAll = () => {
      setDismissedIds((prev) => {
        const next = Array.from(new Set([...prev, ...visibleArticles.map((a) => a.id)]));
        saveSessionDismissedIds(next);
        return next;
      });
    };

    return (
      <section
        aria-label="Știri platformă"
        className="bg-brand-navy/[0.03] border border-brand-gold/35 rounded-lg p-3.5"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
              <Newspaper size={14} />
            </span>
            <h2 className="font-title text-[14px] sm:text-[13px] font-bold text-brand-navy truncate">
              Știri platformă
            </h2>
            <span className="text-[12px] sm:text-[11px] text-gray-500 hidden sm:inline">
              • Ultimele actualizări brokr
            </span>
          </div>

          <button
            type="button"
            onClick={handleDismissAll}
            className="text-[12px] sm:text-[11px] font-medium text-gray-500 hover:text-brand-navy flex items-center gap-1 px-2 py-1 rounded hover:bg-white/80 transition-colors cursor-pointer"
            title="Ascunde știrile platformei pentru această sesiune"
          >
            <span>Ascunde sesiunea aceasta</span>
            <X size={13} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {visibleArticles.map((art) => (
            <div
              key={art.id}
              onClick={() => navigate(`/stiri/${art.id}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  navigate(`/stiri/${art.id}`);
                }
              }}
              className="group bg-white border border-gray-200 hover:border-brand-gold rounded-md p-3 transition-all cursor-pointer flex flex-col justify-between gap-2 shadow-2xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] sm:text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-brand-navy/8 text-brand-navy">
                      {art.category}
                    </span>
                    <span
                      className="text-gray-400"
                      title={
                        art.isPublic
                          ? "Vizibilă și public"
                          : "Vizibilă doar utilizatorilor autentificați"
                      }
                    >
                      {art.isPublic ? <Globe size={11} /> : <Lock size={11} />}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDismissOne(art.id, e)}
                    className="p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                    title="Ascunde știrea în această sesiune"
                    aria-label="Ascunde știrea"
                  >
                    <X size={12} />
                  </button>
                </div>

                <h3 className="text-[14px] sm:text-[13px] font-semibold text-brand-navy group-hover:text-brand-gold transition-colors line-clamp-1">
                  {art.title}
                </h3>
                {art.summary && (
                  <p className="text-[13px] sm:text-[12px] text-gray-600 mt-1 line-clamp-2 leading-snug">
                    {art.summary}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between text-[12px] sm:text-[11px] text-gray-400 pt-1 border-t border-gray-100">
                <span>{formatShortDate(art.publishedAt || art.createdAt)}</span>
                <span className="inline-flex items-center gap-0.5 font-medium text-brand-navy group-hover:text-brand-gold transition-colors">
                  Citește
                  <ArrowUpRight size={12} />
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }
);

OrgDashboardPlatformNewsRow.displayName = "OrgDashboardPlatformNewsRow";
