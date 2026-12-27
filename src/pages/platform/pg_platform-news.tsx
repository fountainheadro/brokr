import React, { useCallback, useEffect, useState } from "react";
import {
  Newspaper,
  Plus,
  Pencil,
  Trash2,
  Globe,
  Lock,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { dashboardService } from "../../services/dashboardService";
import type {
  PlatformNewsArticle,
  PlatformNewsCategory,
  PlatformNewsStatus,
} from "../../core/news/typ_news";

const CATEGORIES: readonly PlatformNewsCategory[] = [
  "Actualizare",
  "Funcționalitate",
  "Anunț",
  "Mentenanță",
];

function formatDate(iso?: string | null): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const PgPlatformNews: React.FC = () => {
  const [articles, setArticles] = useState<PlatformNewsArticle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlatformNewsArticle | null>(null);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<PlatformNewsCategory>("Actualizare");
  const [status, setStatus] = useState<PlatformNewsStatus>("published");
  const [isPublic, setIsPublic] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadArticles = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await dashboardService.listPlatformNewsAdmin();
      setArticles(list);
    } catch (err: any) {
      toast.error(err?.message || "Nu s-au putut încărca știrile platformei.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle("");
    setSummary("");
    setContent("");
    setCategory("Actualizare");
    setStatus("published");
    setIsPublic(false);
    setIsModalOpen(true);
  };

  const openEditModal = (art: PlatformNewsArticle) => {
    setEditing(art);
    setTitle(art.title);
    setSummary(art.summary);
    setContent(art.content);
    setCategory(art.category);
    setStatus(art.status);
    setIsPublic(art.isPublic);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      toast.error("Completează titlul și conținutul articolului.");
      return;
    }
    setIsSaving(true);
    try {
      if (editing) {
        const updated = await dashboardService.updatePlatformNewsAdmin(editing.id, {
          title: title.trim(),
          summary: summary.trim() || content.trim().slice(0, 180),
          content: content.trim(),
          category,
          status,
          isPublic,
        });
        setArticles((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        toast.success("Știrea platformei a fost actualizată.");
      } else {
        const created = await dashboardService.createPlatformNewsAdmin({
          title: title.trim(),
          summary: summary.trim() || content.trim().slice(0, 180),
          content: content.trim(),
          category,
          status,
          isPublic,
        });
        setArticles((prev) => [created, ...prev]);
        toast.success(
          status === "published"
            ? "Știrea platformei a fost publicată."
            : "Știrea a fost salvată ca ciornă."
        );
      }
      setIsModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Nu s-a putut salva știrea.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await dashboardService.deletePlatformNewsAdmin(id);
      setArticles((prev) => prev.filter((it) => it.id !== id));
      toast.success("Știrea a fost ștearsă.");
    } catch (err: any) {
      toast.error(err?.message || "Nu s-a putut șterge știrea.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyLink = async (id: string) => {
    const url = `${window.location.origin}/stiri/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success("Link-ul articolului a fost copiat.");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      toast.error("Nu s-a putut copia link-ul.");
    }
  };

  const publishedCount = articles.filter((a) => a.status === "published").length;
  const publicCount = articles.filter((a) => a.status === "published" && a.isPublic).length;

  return (
    <CmpPlatformLayout
      title="Știri Platformă"
      subHeader={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] sm:text-[12px] text-gray-500">
            Ultimele 3 știri publicate apar automat pe Rândul 0 din Dashboard-ul fiecărui agent.
            Fiecare articol poate fi vizibil doar utilizatorilor logați sau și public.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[12px] font-semibold transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>Adaugă știre platformă</span>
          </button>
        </div>
      }
      metricsSlot={
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border border-gray-200 rounded-lg p-3.5">
            <p className="text-[12px] sm:text-[11px] font-medium text-gray-500">Total articole</p>
            <p className="font-title text-[24px] sm:text-[22px] font-bold text-brand-navy tabular-nums mt-0.5">
              {articles.length}
            </p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-3.5">
            <p className="text-[12px] sm:text-[11px] font-medium text-gray-500">Publicate (Dashboard)</p>
            <p className="font-title text-[24px] sm:text-[22px] font-bold text-emerald-700 tabular-nums mt-0.5">
              {publishedCount}
            </p>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg p-3.5">
            <p className="text-[12px] sm:text-[11px] font-medium text-gray-500">Vizibile și public</p>
            <p className="font-title text-[24px] sm:text-[22px] font-bold text-brand-gold tabular-nums mt-0.5">
              {publicCount}
            </p>
          </div>
        </div>
      }
    >
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center">
            <Loader2 size={20} className="animate-spin text-brand-gold" />
          </div>
        ) : articles.length === 0 ? (
          <div className="p-12 text-center">
            <Newspaper size={28} className="mx-auto text-gray-300 mb-2" />
            <p className="text-[15px] sm:text-[14px] font-semibold text-brand-navy">
              Nu există știri de platformă create încă
            </p>
            <p className="text-[13px] sm:text-[12px] text-gray-500 mt-1 mb-4">
              Adaugă prima actualizare pentru a fi afișată agenților în Dashboard.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[12px] font-semibold cursor-pointer"
            >
              <Plus size={14} />
              <span>Adaugă știre</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {articles.map((art) => (
              <div
                key={art.id}
                className="p-4 hover:bg-gray-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span
                      className={`text-[11px] sm:text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        art.status === "published"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-gray-100 text-gray-600 border-gray-200"
                      }`}
                    >
                      {art.status === "published" ? "Publicată" : "Ciornă"}
                    </span>
                    <span className="text-[11px] sm:text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-navy/8 text-brand-navy">
                      {art.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] sm:text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        art.isPublic
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {art.isPublic ? <Globe size={11} /> : <Lock size={11} />}
                      {art.isPublic ? "Logați + Public" : "Doar utilizatori logați"}
                    </span>
                    <span className="text-[12px] sm:text-[11px] text-gray-400">
                      {formatDate(art.publishedAt || art.createdAt)}
                    </span>
                  </div>

                  <h3 className="text-[15px] sm:text-[14px] font-semibold text-brand-navy">{art.title}</h3>
                  {art.summary && (
                    <p className="text-[13px] sm:text-[12px] text-gray-600 mt-1 line-clamp-2">{art.summary}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/stiri/${art.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-[12px] sm:text-[11px] font-medium text-brand-navy transition-colors"
                    title="Deschide pagina articolului"
                  >
                    <ExternalLink size={12} />
                    <span>Pagina</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(art.id)}
                    className="p-1.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-navy transition-colors cursor-pointer"
                    title="Copiază link articol"
                  >
                    {copiedId === art.id ? (
                      <Check size={13} className="text-emerald-600" />
                    ) : (
                      <Copy size={13} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(art)}
                    className="p-1.5 rounded border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 hover:text-brand-navy transition-colors cursor-pointer"
                    title="Editează"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === art.id}
                    onClick={() => void handleDelete(art.id)}
                    className="p-1.5 rounded border border-gray-200 bg-white hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors cursor-pointer disabled:opacity-50"
                    title="Șterge"
                  >
                    {deletingId === art.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Platform News Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-gray-200 shadow-xl w-full max-w-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between shrink-0">
              <h3 className="font-title text-[16px] sm:text-[15px] font-bold text-brand-navy">
                {editing ? "Editează știre platformă" : "Adaugă știre platformă"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-[13px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                  Titlu articol
                </label>
                <input
                  type="text"
                  required
                  maxLength={220}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Noul modul de Dashboard Agent este acum disponibil"
                  className="w-full px-3 py-2 text-[14px] sm:text-[13px] border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                    Categorie
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PlatformNewsCategory)}
                    className="w-full px-3 py-2 text-[14px] sm:text-[13px] border border-gray-300 rounded-md bg-white focus:outline-none focus:border-brand-navy"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                    Status publicare
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PlatformNewsStatus)}
                    className="w-full px-3 py-2 text-[14px] sm:text-[13px] border border-gray-300 rounded-md bg-white focus:outline-none focus:border-brand-navy"
                  >
                    <option value="published">Publicată (vizibilă imediat)</option>
                    <option value="draft">Ciornă (nepublicată)</option>
                  </select>
                </div>
              </div>

              {/* Public vs Logged-in-only checkbox */}
              <div className="p-3 rounded-md bg-gray-50 border border-gray-200">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                    className="mt-0.5 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
                  />
                  <div>
                    <span className="text-[14px] sm:text-[13px] font-semibold text-brand-navy block">
                      Vizibilă și public (accesibilă fără autentificare)
                    </span>
                    <span className="text-[12px] sm:text-[11px] text-gray-500 block mt-0.5">
                      Când este bifată, pagina articolului poate fi citită atât de utilizatorii
                      autentificați, cât și public prin link direct. Când este nebifată, pagina
                      este accesibilă exclusiv utilizatorilor logați în platformă.
                    </span>
                  </div>
                </label>
              </div>

              <div>
                <label className="block text-[13px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                  Rezumat scurt (afișat pe cardul din Dashboard)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="O propoziție scurtă care rezumă anunțul (opțional)"
                  className="w-full px-3 py-2 text-[14px] sm:text-[13px] border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                />
              </div>

              <div>
                <label className="block text-[13px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                  Conținut articol
                </label>
                <textarea
                  required
                  rows={8}
                  maxLength={25000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Scrie conținutul complet al articolului..."
                  className="w-full px-3 py-2 text-[14px] sm:text-[13px] border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-2 text-[13px] sm:text-[12px] font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-md cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] sm:text-[12px] font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md cursor-pointer disabled:opacity-60"
                >
                  {isSaving && <Loader2 size={13} className="animate-spin" />}
                  <span>{editing ? "Salvează modificările" : "Salvează articolul"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </CmpPlatformLayout>
  );
};
