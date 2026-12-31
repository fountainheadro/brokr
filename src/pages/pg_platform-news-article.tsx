import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, Globe, Lock, Loader2, AlertCircle, User } from "lucide-react";
import { useAuth } from "../core/auth/ctx_auth";
import {
  dashboardService,
  NewsArticleFetchError,
} from "../services/dashboardService";
import type { PlatformNewsArticle } from "../core/news/typ_news";
import { useScrollDirectionHeader } from "../hooks/useScrollDirectionHeader";

function formatFullDate(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export const PgPlatformNewsArticle: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isLoading: authLoading, loginWithGoogle } = useAuth();

  const [article, setArticle] = useState<PlatformNewsArticle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const isHeaderVisible = useScrollDirectionHeader();

  const loadArticle = useCallback(async () => {
    if (!id) {
      setErrorMessage("Articolul nu a fost specificat.");
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setAuthRequired(false);
    setErrorMessage(null);

    try {
      const data = await dashboardService.fetchPlatformNewsArticle(id);
      setArticle(data);
    } catch (err: any) {
      setArticle(null);
      if (
        err instanceof NewsArticleFetchError &&
        (err.status === 401 || err.code === "UNAUTHORIZED" || err.code === "AUTH_REQUIRED")
      ) {
        setAuthRequired(true);
        setErrorMessage(err.message);
      } else {
        setErrorMessage(err?.message || "Articolul nu a fost găsit.");
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    void loadArticle();
  }, [authLoading, user?.uid, loadArticle]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      await loginWithGoogle();
    } catch {
      // handled by auth provider
    } finally {
      setIsLoggingIn(false);
    }
  };

  const paragraphs = article
    ? article.content
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="min-h-screen bg-gray-50 font-sans flex flex-col">
      {/* Top Bar matching Brokr header height (56px / h-14) */}
      <header
        className={`h-[64px] sm:h-14 bg-white border-b border-gray-200 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-20 transition-transform duration-200 ease-out will-change-transform ${
          isHeaderVisible ? "translate-y-0" : "-translate-y-full pointer-events-none"
        }`}
      >
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="font-title text-[26px] sm:text-[22px] font-extrabold tracking-tight text-brand-navy leading-none cursor-pointer"
          >
            brokr<span className="text-brand-gold">.</span>
          </button>
          <span className="h-4 w-px bg-gray-200 hidden sm:inline-block" />
          <span className="text-[14px] sm:text-[12px] font-medium text-gray-500 hidden sm:inline">
            Știri platformă
          </span>
        </div>

        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[14px] sm:text-[12px] font-semibold text-brand-navy transition-colors cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>{user ? "Înapoi în CRM" : "Spre platformă"}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {isLoading || authLoading ? (
          <div className="bg-white border border-gray-200 rounded-lg p-12 flex flex-col items-center justify-center">
            <Loader2 size={22} className="animate-spin text-brand-gold" />
            <p className="text-[14px] sm:text-[12px] text-gray-500 mt-3">Se încarcă articolul...</p>
          </div>
        ) : authRequired && !user ? (
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center shadow-2xs max-w-md mx-auto mt-8">
            <div className="w-12 h-12 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center mx-auto mb-4">
              <Lock size={22} />
            </div>
            <h1 className="font-title text-[22px] sm:text-[18px] font-bold text-brand-navy">
              Articol rezervat utilizatorilor autentificați
            </h1>
            <p className="text-[15px] sm:text-[13px] text-gray-600 mt-2 mb-6 leading-relaxed">
              {errorMessage ||
                "Această știre de platformă este disponibilă exclusiv utilizatorilor autentificați în brokr."}
            </p>
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={handleLogin}
              className="w-full h-[48px] sm:h-10 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[15px] sm:text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isLoggingIn && <Loader2 size={14} className="animate-spin text-brand-gold" />}
              <span>Autentificare cu Google</span>
            </button>
          </div>
        ) : !article ? (
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center shadow-2xs max-w-md mx-auto mt-8">
            <AlertCircle size={28} className="text-gray-400 mx-auto mb-3" />
            <h1 className="font-title text-[20px] sm:text-[17px] font-bold text-brand-navy">
              Articolul nu a fost găsit
            </h1>
            <p className="text-[15px] sm:text-[13px] text-gray-500 mt-1 mb-5">
              {errorMessage || "Această știre nu există sau nu mai este disponibilă."}
            </p>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="px-4 py-2 rounded-md bg-brand-navy text-white text-[14px] sm:text-[12px] font-semibold hover:bg-brand-navy-hover cursor-pointer"
            >
              Înapoi acasă
            </button>
          </div>
        ) : (
          <article className="bg-white border border-gray-200 rounded-lg shadow-2xs overflow-hidden">
            <div className="px-6 sm:px-8 pt-7 pb-5 border-b border-gray-100">
              <div className="flex items-center gap-2 flex-wrap mb-3">
                <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-brand-navy/8 text-brand-navy">
                  {article.category}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium px-2 py-0.5 rounded border ${
                    article.isPublic
                      ? "bg-blue-50 text-blue-700 border-blue-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {article.isPublic ? <Globe size={11} /> : <Lock size={11} />}
                  {article.isPublic ? "Articol public" : "Doar utilizatori autentificați"}
                </span>
                {article.status === "draft" && (
                  <span className="text-[13px] sm:text-[11px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-600">
                    Previzualizare Ciornă
                  </span>
                )}
              </div>

              <h1 className="font-title text-[28px] sm:text-[28px] font-extrabold text-brand-navy leading-snug">
                {article.title}
              </h1>

              {article.summary && (
                <p className="text-[17px] sm:text-[15px] text-gray-600 mt-3 leading-relaxed">
                  {article.summary}
                </p>
              )}

              <div className="flex items-center gap-4 flex-wrap mt-4 pt-3 border-t border-gray-100 text-[14px] sm:text-[12px] text-gray-500">
                <span className="inline-flex items-center gap-1.5">
                  <User size={13} className="text-brand-gold" />
                  {article.authorName}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={13} className="text-brand-gold" />
                  {formatFullDate(article.publishedAt || article.createdAt)}
                </span>
              </div>
            </div>

            <div className="px-6 sm:px-8 py-6 space-y-4 text-[16px] sm:text-[14px] text-gray-800 leading-relaxed">
              {paragraphs.map((para, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
            </div>
          </article>
        )}
      </main>
    </div>
  );
};
