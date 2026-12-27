import React, { useState } from "react";
import {
  Megaphone,
  Pin,
  Plus,
  Check,
  CheckCheck,
  Pencil,
  Trash2,
  X,
  Loader2,
} from "lucide-react";
import { toast } from "react-hot-toast";
import type { AgencyNewsCategory, AgencyNewsItem } from "../../../core/news/typ_news";
import { dashboardService } from "../../../services/dashboardService";
import {
  useEntityNavigation,
  isMeaningfulPersonLabel,
} from "../../../core/crm/ctx_entity-navigation";

export interface OrgDashboardAgencyNewsRowProps {
  items: AgencyNewsItem[];
  canManage: boolean;
  tenantId?: string;
  onItemsChange: (updater: (prev: AgencyNewsItem[]) => AgencyNewsItem[]) => void;
}

const AGENCY_CATEGORIES: readonly AgencyNewsCategory[] = [
  "Anunț administrativ",
  "Noutăți",
  "Obiective",
  "Comunicare internă",
];

function formatDateTime(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export const OrgDashboardAgencyNewsRow: React.FC<OrgDashboardAgencyNewsRowProps> = React.memo(
  ({ items, canManage, tenantId, onItemsChange }) => {
    const entityNav = useEntityNavigation();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<AgencyNewsItem | null>(null);
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [category, setCategory] = useState<AgencyNewsCategory>("Anunț administrativ");
    const [pinned, setPinned] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const openCreateModal = () => {
      setEditingItem(null);
      setTitle("");
      setContent("");
      setCategory("Anunț administrativ");
      setPinned(false);
      setIsModalOpen(true);
    };

    const openEditModal = (item: AgencyNewsItem) => {
      setEditingItem(item);
      setTitle(item.title);
      setContent(item.content);
      setCategory(item.category);
      setPinned(item.pinned);
      setIsModalOpen(true);
    };

    const handleSave = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!title.trim() || !content.trim()) {
        toast.error("Completează titlul și conținutul comunicării.");
        return;
      }
      setIsSaving(true);
      try {
        if (editingItem) {
          const updated = await dashboardService.updateAgencyNews(
            editingItem.id,
            { title: title.trim(), content: content.trim(), category, pinned },
            tenantId
          );
          onItemsChange((prev) =>
            prev
              .map((it) => (it.id === updated.id ? { ...updated, isRead: it.isRead } : it))
              .sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : Date.parse(b.createdAt) - Date.parse(a.createdAt)))
          );
          toast.success("Anunțul agenției a fost actualizat.");
        } else {
          const created = await dashboardService.createAgencyNews(
            { title: title.trim(), content: content.trim(), category, pinned },
            tenantId
          );
          onItemsChange((prev) =>
            [created, ...prev].sort((a, b) =>
              a.pinned !== b.pinned
                ? a.pinned
                  ? -1
                  : 1
                : Date.parse(b.createdAt) - Date.parse(a.createdAt)
            )
          );
          toast.success("Anunțul a fost publicat pentru echipă.");
        }
        setIsModalOpen(false);
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut salva comunicarea.");
      } finally {
        setIsSaving(false);
      }
    };

    const handleConfirmRead = async (newsId: string) => {
      setAcknowledgingId(newsId);
      try {
        await dashboardService.markAgencyNewsRead(newsId, tenantId);
        onItemsChange((prev) =>
          prev.map((it) => (it.id === newsId ? { ...it, isRead: true } : it))
        );
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut confirma citirea.");
      } finally {
        setAcknowledgingId(null);
      }
    };

    const handleDelete = async (newsId: string) => {
      setDeletingId(newsId);
      try {
        await dashboardService.deleteAgencyNews(newsId, tenantId);
        onItemsChange((prev) => prev.filter((it) => it.id !== newsId));
        toast.success("Anunțul a fost șters.");
      } catch (err: any) {
        toast.error(err?.message || "Nu s-a putut șterge anunțul.");
      } finally {
        setDeletingId(null);
      }
    };

    const unreadCount = items.filter((it) => !it.isRead).length;

    return (
      <section className="bg-white border border-gray-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone size={16} className="text-brand-gold shrink-0" />
            <h3 className="font-title text-[16px] sm:text-[14px] font-bold text-brand-navy truncate">
              Știri agenție
            </h3>
            {unreadCount > 0 && (
              <span className="text-[12px] sm:text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-gold/15 text-brand-navy tabular-nums">
                {unreadCount} necitite
              </span>
            )}
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[14px] sm:text-[12px] font-semibold transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span>Publică anunț</span>
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="p-8 text-center">
            <Megaphone size={24} className="mx-auto text-gray-300 mb-2" />
            <p className="text-[15px] sm:text-[13px] font-medium text-gray-700">
              Nu există comunicări interne publicate încă
            </p>
            <p className="text-[14px] sm:text-[12px] text-gray-400 mt-1">
              Anunțurile administrative, obiectivele și noutățile agenției vor apărea aici.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {items.map((item) => (
              <article
                key={item.id}
                className={`px-4 py-3.5 transition-colors ${
                  item.isRead ? "bg-white" : "bg-brand-gold/[0.04]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      {item.pinned && (
                        <span className="inline-flex items-center gap-1 text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-navy text-brand-gold">
                          <Pin size={10} />
                          Fixat
                        </span>
                      )}
                      <span className="text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">
                        {item.category}
                      </span>
                      <span className="text-[13px] sm:text-[11px] text-gray-400">
                        {entityNav.isAvailable && isMeaningfulPersonLabel(item.authorName) ? (
                          <button
                            type="button"
                            onClick={() =>
                              entityNav.openStaff({
                                userId: item.authorUid,
                                name: item.authorName,
                              })
                            }
                            className="hover:text-brand-navy hover:underline cursor-pointer"
                            title={`Deschide detalii membru: ${item.authorName}`}
                          >
                            {item.authorName}
                          </button>
                        ) : (
                          item.authorName
                        )}{" "}
                        • {formatDateTime(item.createdAt)}
                      </span>
                    </div>

                    <h4 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy">{item.title}</h4>
                    <p className="text-[15px] sm:text-[13px] text-gray-600 mt-1 whitespace-pre-line leading-relaxed">
                      {item.content}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.isRead ? (
                      <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded">
                        <CheckCheck size={13} />
                        Citit
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={acknowledgingId === item.id}
                        onClick={() => handleConfirmRead(item.id)}
                        className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-semibold text-brand-navy bg-white hover:bg-gray-50 border border-gray-300 px-2.5 py-1 rounded transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {acknowledgingId === item.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={13} />
                        )}
                        <span>Confirmă citirea</span>
                      </button>
                    )}

                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-1.5 rounded text-gray-400 hover:text-brand-navy hover:bg-gray-100 transition-colors cursor-pointer"
                          title="Editează anunțul"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                          title="Șterge anunțul"
                        >
                          {deletingId === item.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Trash2 size={13} />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Create / Edit Agency News Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg border border-gray-200 shadow-xl w-full max-w-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
                <h4 className="font-title text-[17px] sm:text-[15px] font-bold text-brand-navy">
                  {editingItem ? "Editează anunț agenție" : "Publică anunț intern"}
                </h4>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSave} className="p-5 space-y-4">
                <div>
                  <label className="block text-[14px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                    Titlu
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={220}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Obiective trimestrul curent / Procedură nouă"
                    className="w-full px-3 py-2 text-[15px] sm:text-[13px] border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[14px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                      Categorie
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as AgencyNewsCategory)}
                      className="w-full px-3 py-2 text-[15px] sm:text-[13px] border border-gray-300 rounded-md bg-white focus:outline-none focus:border-brand-navy"
                    >
                      {AGENCY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-[15px] sm:text-[13px] text-gray-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pinned}
                        onChange={(e) => setPinned(e.target.checked)}
                        className="rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
                      />
                      <span>Fixează în partea de sus</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-[14px] sm:text-[12px] font-semibold text-gray-700 mb-1">
                    Mesaj
                  </label>
                  <textarea
                    required
                    rows={5}
                    maxLength={25000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Scrie comunicarea internă pentru echipa agenției..."
                    className="w-full px-3 py-2 text-[15px] sm:text-[13px] border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy resize-y"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-3.5 py-2 text-[14px] sm:text-[12px] font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-md cursor-pointer"
                  >
                    Anulează
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[14px] sm:text-[12px] font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-md cursor-pointer disabled:opacity-60"
                  >
                    {isSaving && <Loader2 size={13} className="animate-spin" />}
                    <span>{editingItem ? "Salvează modificările" : "Publică"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </section>
    );
  }
);

OrgDashboardAgencyNewsRow.displayName = "OrgDashboardAgencyNewsRow";
