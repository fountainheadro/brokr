import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { useAuth } from "../../core/auth/ctx_auth";
import { AgencyAiPreferences } from "../../core/ai/typ_ai-engine";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";

export const PgAgencyAdminAiConfig: React.FC = () => {
  const { tenant } = useTenantContext();
  const { user } = useAuth();

  const [preferences, setPreferences] = useState<AgencyAiPreferences | null>(null);
  const [newRule, setNewRule] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Live Test Chat State
  const [chatMessages, setChatMessages] = useState<Array<{ role: string; content: string }>>([
    {
      role: "assistant",
      content: "Bună! Sunt asistentul AI al agenției dumneavoastră. Cu ce vă pot ajuta astăzi?",
    },
  ]);
  const [inputMessage, setInputMessage] = useState<string>("");
  const [isSending, setIsSending] = useState<boolean>(false);

  async function fetchConfig() {
    setIsLoading(true);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const previewToken = localStorage.getItem("brokr_preview_token") || "";
      const res = await fetch("/api/tenant/ai/config", {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(previewToken ? { "x-preview-token": previewToken } : {}),
        },
      });

      const json = await res.json();
      if (json.success) {
        setPreferences(json.data.preferences);
      } else {
        setError(json.error?.message || "Eroare la încărcarea configurării AI.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchConfig();
  }, [tenant, user]);

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!preferences) return;

    setIsSaving(true);
    setSaveSuccess(false);
    setError(null);
    try {
      const token = await user?.getIdToken();
      const previewToken = localStorage.getItem("brokr_preview_token") || "";
      const res = await fetch("/api/tenant/ai/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(previewToken ? { "x-preview-token": previewToken } : {}),
        },
        body: JSON.stringify(preferences),
      });

      const json = await res.json();
      if (json.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        setError(json.error?.message || "Eroare la salvarea preferințelor AI.");
      }
    } catch (err: any) {
      setError(err?.message || "Eroare de conexiune.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleAddRule() {
    if (!newRule.trim() || !preferences) return;
    setPreferences({
      ...preferences,
      customAgencyRules: [...preferences.customAgencyRules, newRule.trim()],
    });
    setNewRule("");
  }

  function handleRemoveRule(index: number) {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      customAgencyRules: preferences.customAgencyRules.filter((_, i) => i !== index),
    });
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!inputMessage.trim() || isSending) return;

    const userText = inputMessage.trim();
    setInputMessage("");
    setChatMessages((prev) => [...prev, { role: "user", content: userText }]);
    setIsSending(true);

    try {
      const token = await user?.getIdToken();
      const previewToken = localStorage.getItem("brokr_preview_token") || "";
      const res = await fetch("/api/tenant/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(previewToken ? { "x-preview-token": previewToken } : {}),
        },
        body: JSON.stringify({ prompt: userText }),
      });

      const json = await res.json();
      if (json.success) {
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", content: json.data.response },
        ]);
      } else {
        setChatMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `⚠️ Eroare: ${json.error?.message || "Nu am putut genera răspunsul."}`,
          },
        ]);
      }
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: `⚠️ Eroare rețea: ${err?.message}` },
      ]);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <CmpAgencyAdminLayout title="Personalizare Asistent AI Dedicat">
      <div className="max-w-6xl w-full mx-auto space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Configuration Form (LeadCard container) */}
          <div className="lg:col-span-7">
            <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-md bg-[#051D35] text-[#BE9662] flex items-center justify-center shrink-0">
                    <Sparkles size={14} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-title text-[13px] font-semibold text-[#051D35] truncate">
                      Setări Asistent & Reguli Operaționale Agenție
                    </h2>
                    <p className="text-[11px] text-gray-500 truncate">
                      Definiți identitatea, tonul și instrucțiunile aplicate brokerilor din agenție.
                    </p>
                  </div>
                </div>

                {saveSuccess && (
                  <span className="font-title inline-flex items-center gap-1 text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2.5 py-0.5 leading-snug rounded border border-emerald-200 shrink-0">
                    <CheckCircle2 size={12} />
                    <span>Salvat</span>
                  </span>
                )}
              </div>

              {isLoading ? (
                <div className="p-10 text-center text-xs text-gray-400">Se încarcă preferințele AI...</div>
              ) : error ? (
                <div className="p-5">
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">{error}</div>
                </div>
              ) : preferences ? (
                <form onSubmit={handleSaveConfig} className="text-xs">
                  <div className="p-5 space-y-4">
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1.5">Nume Asistent AI</label>
                      <input
                        type="text"
                        required
                        value={preferences.assistantName}
                        onChange={(e) => setPreferences({ ...preferences, assistantName: e.target.value })}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                        placeholder="Ex: brokr. AI Copilot"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-semibold text-gray-700 mb-1.5">Ton Comunicare</label>
                        <select
                          value={preferences.systemTone}
                          onChange={(e) =>
                            setPreferences({ ...preferences, systemTone: e.target.value as any })
                          }
                          className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                        >
                          <option value="professional">Profesionist & Sobru</option>
                          <option value="analytical">Analitic & Axat pe Cifre</option>
                          <option value="friendly">Prietenos & Consultativ</option>
                          <option value="authoritative">Autoritar & Sigur</option>
                          <option value="concise">Concis & Direct</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-gray-700 mb-1.5">Limbă Implicită</label>
                        <select
                          value={preferences.language}
                          onChange={(e) =>
                            setPreferences({ ...preferences, language: e.target.value as any })
                          }
                          className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                        >
                          <option value="ro">Română (Standard)</option>
                          <option value="en">Engleză</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-gray-700 mb-1.5">Semnătură Contact Anunțuri</label>
                      <input
                        type="text"
                        value={preferences.contactSignature || ""}
                        onChange={(e) => setPreferences({ ...preferences, contactSignature: e.target.value })}
                        className="w-full h-9 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                        placeholder="Ex: Echipa de vânzări a agenției brokr."
                      />
                    </div>

                    {/* Custom Agency Rules */}
                    <div className="pt-2 border-t border-gray-100">
                      <label className="block font-semibold text-[#051D35] mb-1">
                        Reguli Operaționale Specifice Agenției
                      </label>
                      <p className="text-[11px] text-gray-500 mb-3">
                        Aceste reguli sunt transmise asistentului în contextul fiecărei generări (ex: focalizare zonală, puncte cheie).
                      </p>

                      <div className="space-y-2 mb-3">
                        {preferences.customAgencyRules.map((rule, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between px-3 py-2 bg-gray-50/70 border border-gray-200 rounded-lg text-xs"
                          >
                            <span className="text-gray-800">• {rule}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveRule(idx)}
                              className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2.5">
                        <input
                          type="text"
                          placeholder="Adaugă o regulă (ex: Menționează întotdeauna proximitatea de parcuri)..."
                          value={newRule}
                          onChange={(e) => setNewRule(e.target.value)}
                          className="flex-1 h-8 px-3 bg-gray-50 border border-gray-200 rounded-md text-xs font-normal focus:bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={handleAddRule}
                          className="h-8 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 hover:text-[#051D35] rounded-md font-medium text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <Plus size={13} className="text-[#BE9662]" />
                          <span>Adaugă</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Footer Action Bar */}
                  <div className="px-5 py-3 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-gray-500 flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
                      <span>Regulile de securitate ale platformei rămân mereu obligatorii.</span>
                    </span>

                    <button
                      type="submit"
                      disabled={isSaving}
                      className="h-8 px-3.5 inline-flex items-center gap-2 bg-[#051D35] hover:bg-[#0a2b4a] text-white font-semibold rounded-md shadow-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Save size={13} className="text-[#BE9662]" />
                      <span>{isSaving ? "Se salvează..." : "Salvează Preferințele"}</span>
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          </div>

          {/* Right Column: Live Simulator Chat (LeadCard container) */}
          <div className="lg:col-span-5 flex flex-col h-[560px] bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
            {/* Chat Header */}
            <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-md bg-[#051D35] text-[#BE9662] flex items-center justify-center font-semibold text-xs shrink-0">
                  AI
                </div>
                <div className="min-w-0">
                  <h3 className="font-title text-[13px] font-semibold text-[#051D35] truncate">
                    {preferences?.assistantName || "Simulator Asistent AI"}
                  </h3>
                  <span className="text-[10px] text-gray-500 block truncate">
                    Context: {tenant?.name} ({tenant?.id})
                  </span>
                </div>
              </div>
              <span className="font-title px-2 py-0.5 leading-snug rounded text-[11px] font-normal bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                Izolat Tenant
              </span>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3 text-xs custom-scrollbar">
              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-lg px-3 py-2 leading-relaxed font-normal ${
                      msg.role === "user"
                        ? "bg-[#051D35] text-white"
                        : "bg-gray-50 text-gray-900 border border-gray-200"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {isSending && (
                <div className="flex justify-start">
                  <div className="bg-gray-50 text-gray-500 border border-gray-200 rounded-lg px-3 py-2 text-xs italic animate-pulse">
                    Asistentul formulează răspunsul...
                  </div>
                </div>
              )}
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="px-4 py-3 border-t border-gray-100 bg-gray-50/70 flex gap-2 shrink-0">
              <input
                type="text"
                placeholder="Trimite o întrebare asistentului (ex: Caută apartamente în Floreasca)..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                className="flex-1 h-8 px-3 border border-gray-200 rounded-md text-xs font-normal bg-white focus:outline-none focus:border-[#BE9662] transition-colors"
              />
              <button
                type="submit"
                disabled={isSending || !inputMessage.trim()}
                className="h-8 w-8 inline-flex items-center justify-center bg-[#051D35] text-[#BE9662] rounded-md font-semibold text-xs hover:bg-[#0a2b4a] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                <Send size={13} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </CmpAgencyAdminLayout>
  );
};
