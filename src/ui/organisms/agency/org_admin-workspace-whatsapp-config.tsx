import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import {
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { whatsappService } from "../../../services/whatsappService";
import {
  DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY,
  type WhatsAppConfigResponse,
  type WhatsAppTemplate,
} from "../../../core/whatsapp/typ_whatsapp";

export const OrgAdministrativWhatsAppConfig: React.FC = React.memo(() => {
  const [data, setData] = useState<WhatsAppConfigResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [displayPhone, setDisplayPhone] = useState(DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [autoAssign, setAutoAssign] = useState(true);
  const [autoNotify, setAutoNotify] = useState(true);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);

  // New template draft
  const [newTplName, setNewTplName] = useState("");
  const [newTplLabel, setNewTplLabel] = useState("");
  const [newTplCategory, setNewTplCategory] = useState<"UTILITY" | "MARKETING">("UTILITY");
  const [newTplBody, setNewTplBody] = useState("");
  const [showAddTemplate, setShowAddTemplate] = useState(false);

  const loadConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await whatsappService.getConfig();
      setData(res);
      setDisplayPhone(res.config.displayPhone || DEFAULT_WHATSAPP_BUSINESS_PHONE_DISPLAY);
      setPhoneNumberId(res.config.phoneNumberId || "");
      setWabaId(res.config.wabaId || "");
      setAutoAssign(res.config.autoAssignToContactAgent);
      setAutoNotify(res.config.autoCreateNotification);
      setTemplates(res.config.templates || []);
    } catch (err: any) {
      toast.error(err?.message || "Nu s-a putut încărca configurarea WhatsApp.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/whatsapp/webhook`
      : "/api/whatsapp/webhook";

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      toast.success("URL-ul Webhook a fost copiat.");
    } catch {
      toast.error("Nu s-a putut copia URL-ul Webhook.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await whatsappService.updateConfig({
        displayPhone: displayPhone.trim(),
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim(),
        autoAssignToContactAgent: autoAssign,
        autoCreateNotification: autoNotify,
        templates,
      });
      setData(res);
      setDisplayPhone(res.config.displayPhone);
      toast.success("Configurarea WhatsApp Business a fost salvată.");
    } catch (err: any) {
      toast.error(err?.message || "Eroare la salvarea configurării.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncTemplates = async () => {
    setIsSyncing(true);
    try {
      const res = await whatsappService.syncTemplates();
      setTemplates(res.templates);
      if (res.message) {
        toast(res.message, { icon: "ℹ️" });
      } else {
        toast.success(`Au fost sincronizate ${res.templates.length} șabloane din Meta.`);
      }
      await loadConfig();
    } catch (err: any) {
      toast.error(err?.message || "Sincronizarea șabloanelor a eșuat.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAddTemplate = () => {
    const cleanName = newTplName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_");
    const cleanBody = newTplBody.trim();
    if (!cleanName || !cleanBody) {
      toast.error("Completează codul tehnic (ex: brokr_salut) și textul șablonului.");
      return;
    }
    const placeholders = cleanBody.match(/\{\{\d+\}\}/g) || [];
    const varCount = new Set(placeholders).size;
    const created: WhatsAppTemplate = {
      id: `tpl_${Date.now()}`,
      name: cleanName,
      label: newTplLabel.trim() || cleanName.replace(/_/g, " "),
      language: "ro",
      category: newTplCategory,
      status: "APPROVED",
      bodyText: cleanBody,
      variables: Array.from({ length: varCount }, (_, idx) => `Variabila ${idx + 1}`),
    };
    setTemplates((prev) => [...prev, created]);
    setNewTplName("");
    setNewTplLabel("");
    setNewTplBody("");
    setShowAddTemplate(false);
    toast.success("Șablon adăugat în listă. Apasă „Salvează configurarea” pentru a persista.");
  };

  const handleDeleteTemplate = (id: string) => {
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 p-10">
        <div className="inline-flex items-center gap-2 text-[13px] sm:text-xs text-gray-500">
          <Loader2 size={15} className="animate-spin text-brand-gold" />
          <span>Se încarcă configurarea WhatsApp Business...</span>
        </div>
      </div>
    );
  }

  const runtime = data?.runtime;
  const isLive = runtime?.mode === "live_meta";

  return (
    <main className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-gray-50">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Card */}
        <section className="bg-white border border-gray-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center shrink-0">
                <MessageSquare size={19} className="text-brand-gold" />
              </div>
              <div>
                <h1 className="font-title text-[18px] sm:text-lg font-semibold text-brand-navy">
                  WhatsApp Business Cloud API
                </h1>
                <p className="text-[15px] sm:text-[13px] text-gray-500 mt-0.5">
                  Conectează numărul agenției ({displayPhone}) la Meta WhatsApp Business Cloud API
                  pentru conversații bidirecționale direct în CRM.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[13px] sm:text-xs font-medium shrink-0 ${
                isLive
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-800 border border-amber-200"
              }`}
            >
              {isLive ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {isLive ? "Conectat Live Meta" : "Așteaptă credențiale Faza 1"}
            </span>
          </div>
        </section>

        {/* Form Card */}
        <form onSubmit={handleSave} className="space-y-6">
          <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
            <h2 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy">
              Date identificare Meta & Rutare CRM
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700 mb-1">
                  Număr WhatsApp Business
                </label>
                <div className="relative">
                  <Phone
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="tel"
                    value={displayPhone}
                    onChange={(e) => setDisplayPhone(e.target.value)}
                    placeholder="+40 723 911 931"
                    className="w-full h-[48px] sm:h-9 pl-9 pr-3 text-[15px] sm:text-[13px] border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700 mb-1">
                  Phone Number ID (din Meta Developers)
                </label>
                <input
                  type="text"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  placeholder="Se completează după Faza 1 (ex: 482910384719201)"
                  className="w-full h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] font-mono border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                />
              </div>

              <div>
                <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700 mb-1">
                  WhatsApp Business Account ID (WABA ID)
                </label>
                <input
                  type="text"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  placeholder="Se completează după Faza 1 (ex: 109283746519283)"
                  className="w-full h-[48px] sm:h-9 px-3 text-[15px] sm:text-[13px] font-mono border border-gray-200 rounded-lg focus:outline-none focus:border-brand-navy/50"
                />
              </div>

              <div>
                <label className="block text-[14px] sm:text-[12px] font-medium text-gray-700 mb-1">
                  Webhook Callback URL (de copiat în Meta)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={webhookUrl}
                    className="flex-1 h-[48px] sm:h-9 px-3 text-[14px] sm:text-[12px] font-mono bg-gray-50 border border-gray-200 rounded-lg text-gray-700"
                  />
                  <button
                    type="button"
                    onClick={handleCopyWebhook}
                    className="h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Copy size={13} />
                    <span>Copiază</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Routing preferences */}
            <div className="pt-3 border-t border-gray-100 space-y-3">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-[15px] sm:text-[13px] font-medium text-brand-navy">
                    Alocare automată către agentul contactului
                  </div>
                  <div className="text-[14px] sm:text-[12px] text-gray-500">
                    La primirea unui mesaj de la un contact existent din CRM, conversația este
                    alocată automat agentului responsabil.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoAssign}
                  onChange={(e) => setAutoAssign(e.target.checked)}
                  className="w-4 h-4 accent-brand-navy cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-[15px] sm:text-[13px] font-medium text-brand-navy">
                    Notificări în CRM la mesaje primite
                  </div>
                  <div className="text-[14px] sm:text-[12px] text-gray-500">
                    Generează o notificare instant în CRM atunci când un client trimite un mesaj
                    nou pe WhatsApp.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoNotify}
                  onChange={(e) => setAutoNotify(e.target.checked)}
                  className="w-4 h-4 accent-brand-navy cursor-pointer"
                />
              </label>
            </div>

            {/* Read-only Server Environment Checklist (Zero API Key Inputs in UI) */}
            <div className="pt-4 border-t border-gray-100">
              <div className="flex items-center gap-1.5 text-[14px] sm:text-[12px] font-semibold text-brand-navy mb-2">
                <ShieldCheck size={14} className="text-brand-gold" />
                <span>Secrete server Meta (stocate exclusiv în variabile de mediu pe server)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[14px] sm:text-[12px]">
                {[
                  { label: "WHATSAPP_ACCESS_TOKEN", ok: Boolean(runtime?.hasAccessToken) },
                  { label: "WHATSAPP_APP_SECRET", ok: Boolean(runtime?.hasAppSecret) },
                  { label: "WHATSAPP_VERIFY_TOKEN", ok: Boolean(runtime?.hasVerifyToken) },
                ].map((envItem) => (
                  <div
                    key={envItem.label}
                    className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-[13px] sm:text-[11px] text-gray-700 truncate">
                      {envItem.label}
                    </span>
                    <span
                      className={`text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        envItem.ok
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-gray-200 text-gray-600"
                      }`}
                    >
                      {envItem.ok ? "Setat" : "Lipsă"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy text-white text-[14px] sm:text-[12px] font-medium hover:bg-brand-navy/90 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Salvează configurarea</span>
              </button>
            </div>
          </section>
        </form>

        {/* Templates Manager Card */}
        <section className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] sm:text-[14px] font-semibold text-brand-navy flex items-center gap-1.5">
                <FileText size={15} className="text-brand-gold" />
                <span>Șabloane mesaje aprobate ({templates.length})</span>
              </h2>
              <p className="text-[14px] sm:text-[12px] text-gray-500 mt-0.5">
                Folosite pentru inițierea conversațiilor sau redeschiderea ferestrei de 24 ore.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAddTemplate((prev) => !prev)}
                className="h-[44px] sm:h-8 px-3 rounded-lg border border-gray-200 bg-white text-brand-navy hover:bg-gray-50 text-[14px] sm:text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Adaugă șablon</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSyncTemplates()}
                disabled={isSyncing}
                className="h-[44px] sm:h-8 px-3 rounded-lg bg-brand-navy text-white hover:bg-brand-navy/90 disabled:opacity-50 text-[14px] sm:text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} className={isSyncing ? "animate-spin" : ""} />
                <span>Sincronizează din Meta</span>
              </button>
            </div>
          </div>

          {showAddTemplate && (
            <div className="p-4 rounded-lg bg-gray-50 border border-gray-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="Cod Meta (ex: brokr_followup)"
                  className="h-[48px] sm:h-9 px-3 text-[14px] sm:text-[12px] font-mono bg-white border border-gray-200 rounded-lg"
                />
                <input
                  type="text"
                  value={newTplLabel}
                  onChange={(e) => setNewTplLabel(e.target.value)}
                  placeholder="Nume afișat în CRM"
                  className="h-[48px] sm:h-9 px-3 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-lg"
                />
                <select
                  value={newTplCategory}
                  onChange={(e) => setNewTplCategory(e.target.value as "UTILITY" | "MARKETING")}
                  className="h-[48px] sm:h-9 px-3 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-lg"
                >
                  <option value="UTILITY">UTILITY</option>
                  <option value="MARKETING">MARKETING</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={newTplBody}
                onChange={(e) => setNewTplBody(e.target.value)}
                placeholder="Bună ziua {{1}}, revenim referitor la proprietatea {{2}}..."
                className="w-full px-3 py-2 text-[14px] sm:text-[12px] bg-white border border-gray-200 rounded-lg resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddTemplate(false)}
                  className="px-3 py-1.5 text-[14px] sm:text-[12px] text-gray-600 hover:bg-gray-200/70 rounded-lg cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="button"
                  onClick={handleAddTemplate}
                  className="px-3.5 py-1.5 text-[14px] sm:text-[12px] font-medium bg-brand-navy text-white rounded-lg cursor-pointer"
                >
                  Adaugă în listă
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-3.5 bg-white flex items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] sm:text-[13px] font-semibold text-brand-navy">{tpl.label}</span>
                    <span className="text-[13px] sm:text-[11px] font-mono text-gray-400">{tpl.name}</span>
                    <span className="text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                      {tpl.category}
                    </span>
                    <span className="text-[12px] sm:text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                      {tpl.status}
                    </span>
                  </div>
                  <p className="text-[14px] sm:text-[12px] text-gray-600 whitespace-pre-wrap">{tpl.bodyText}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteTemplate(tpl.id)}
                  className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer"
                  title="Elimină șablon"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
});

OrgAdministrativWhatsAppConfig.displayName = "OrgAdministrativWhatsAppConfig";
