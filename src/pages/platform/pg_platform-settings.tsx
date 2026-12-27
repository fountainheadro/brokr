import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Save, CheckCircle2, Workflow, ArrowRight, Globe, Settings } from "lucide-react";
import toast from "react-hot-toast";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { PgPlatformDomains } from "./pg_platform-domains";
import { PlatformSettingsRecord } from "../../core/platform/typ_platform-admin";
import { useAuth } from "../../core/auth/ctx_auth";
import { apiFetchJson, isAbortError } from "../../lib/apiAuth";

type SettingsSection = "general" | "domains";

export const PgPlatformSettings: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection: SettingsSection =
    searchParams.get("section") === "domains" ? "domains" : "general";

  const handleSelectSection = (section: SettingsSection) => {
    const next = new URLSearchParams(searchParams);
    if (section === "domains") next.set("section", "domains");
    else next.delete("section");
    setSearchParams(next, { replace: true });
  };
  const [settings, setSettings] = useState<PlatformSettingsRecord | null>(null);
  const [platformName, setPlatformName] = useState<string>("");
  const [supportEmail, setSupportEmail] = useState<string>("");
  const [defaultTrialDurationDays, setDefaultTrialDurationDays] = useState<number>(14);
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const saveSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveSuccessTimerRef.current) {
        clearTimeout(saveSuccessTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();

    async function loadSettings() {
      try {
        const json = await apiFetchJson<{ success?: boolean; data?: PlatformSettingsRecord }>(
          "/api/platform/settings",
          { signal: controller.signal }
        );
        if (controller.signal.aborted || !json.success || !json.data) return;
        const s = json.data;
        setSettings(s);
        setPlatformName(s.platformName);
        setSupportEmail(s.supportEmail);
        setDefaultTrialDurationDays(s.defaultTrialDurationDays);
        setMaintenanceMode(s.maintenanceMode);
      } catch (err: unknown) {
        if (controller.signal.aborted || isAbortError(err)) {
          return;
        }
        console.error("Failed to load platform settings:", err);
      }
    }

    void loadSettings();
    return () => controller.abort();
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      const json = await apiFetchJson<{ success?: boolean; data?: PlatformSettingsRecord }>(
        "/api/platform/settings",
        {
          method: "PUT",
          body: {
            platformName,
            supportEmail,
            defaultTrialDurationDays,
            maintenanceMode,
          },
        }
      );

      if (json.success && json.data) {
        setSettings(json.data);
        setSaveSuccess(true);
        toast.success("Setările platformei au fost salvate.");
        if (saveSuccessTimerRef.current) clearTimeout(saveSuccessTimerRef.current);
        saveSuccessTimerRef.current = setTimeout(() => {
          saveSuccessTimerRef.current = null;
          setSaveSuccess(false);
        }, 3000);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Eroare la salvarea setărilor.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <CmpPlatformLayout title="Setări & Domenii">
      <div className="space-y-4">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-gray-200 rounded-lg shadow-2xs">
          <button
            type="button"
            onClick={() => handleSelectSection("general")}
            className={`h-[40px] sm:h-7 px-3 rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === "general"
                ? "bg-brand-navy text-white shadow-2xs"
                : "text-gray-600 hover:text-brand-navy hover:bg-gray-50"
            }`}
          >
            <Settings size={13} className={activeSection === "general" ? "text-brand-gold" : "text-gray-400"} />
            <span>Setări Generale</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectSection("domains")}
            className={`h-[40px] sm:h-7 px-3 rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === "domains"
                ? "bg-brand-navy text-white shadow-2xs"
                : "text-gray-600 hover:text-brand-navy hover:bg-gray-50"
            }`}
          >
            <Globe size={13} className={activeSection === "domains" ? "text-brand-gold" : "text-gray-400"} />
            <span>Domenii & Mapare</span>
          </button>
        </div>

        {activeSection === "domains" ? (
          <PgPlatformDomains embedded />
        ) : (
        <div className="max-w-2xl space-y-4">
        {saveSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-[13px] sm:text-xs flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span>Setările platformei au fost actualizate și salvate cu succes în jurnalul de audit.</span>
          </div>
        )}

        <form onSubmit={handleSave} className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden text-[13px] sm:text-xs hover:border-brand-gold/50 transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100">
            <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Parametri Generali Platformă
            </h3>
            <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">Configurație globală partajată pe toate agențiile.</p>
          </div>

          <div className="p-4 bg-white space-y-4">
            <div>
              <label className="block font-semibold text-brand-navy mb-1">Numele Oficial al Platformei:</label>
              <input
                type="text"
                value={platformName}
                onChange={(e) => setPlatformName(e.target.value)}
                required
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold transition-colors font-sans font-normal text-[13px] sm:text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-brand-navy mb-1">Email Suport Tehnic & Notificări:</label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                required
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold transition-colors font-sans font-normal text-[13px] sm:text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-brand-navy mb-1">Durată Implicită Perioadă Trial (zile):</label>
              <input
                type="number"
                min={1}
                max={90}
                value={defaultTrialDurationDays}
                onChange={(e) => setDefaultTrialDurationDays(parseInt(e.target.value) || 14)}
                required
                className="w-full h-[48px] sm:h-9 px-3 bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:bg-white focus:border-brand-gold transition-colors font-sans font-normal tabular-nums text-[13px] sm:text-xs"
              />
            </div>

            {/* Maintenance Mode Toggle */}
            <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold text-brand-navy block">Mod Mentenanță Platformă</span>
                <span className="text-[13px] sm:text-[11px] text-gray-500">
                  Afișează un ecran informativ de mentenanță pentru toate agențiile.
                </span>
              </div>
              <input
                type="checkbox"
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
                className="h-4 w-4 accent-brand-navy rounded border-gray-300 cursor-pointer"
              />
            </div>

            {/* Read-only infrastructure configuration info */}
            <div className="pt-4 border-t border-gray-100 space-y-2">
              <h4 className="font-title text-[13px] sm:text-[11px] font-semibold text-gray-500">
                Infrastructură Domenii (Configurată prin Mediu):
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-sans text-[13px] sm:text-[11px]">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 block">Domeniu Rădăcină (PLATFORM_ROOT_DOMAIN):</span>
                  <span className="font-normal text-brand-navy mt-0.5 block">
                    {settings?.configuredRootDomain || "Neconfigurat (opțional)"}
                  </span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 block">Subdomeniu Admin (PLATFORM_ADMIN_SUBDOMAIN):</span>
                  <span className="font-normal text-brand-navy mt-0.5 block">{settings?.adminSubdomain || "admin"}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-gray-50/70 border-t border-gray-100 flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-xs transition-colors disabled:opacity-50"
            >
              <Save size={13} className="text-brand-gold" />
              <span>{isSaving ? "Se salvează..." : "Salvează Modificările"}</span>
            </button>
          </div>
        </form>

        <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden hover:border-brand-gold/50 hover:shadow-md transition-all">
          <div className="px-4 py-2.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Workflow size={14} className="text-brand-gold" />
              <h3 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                Automatizare Implicită Globală (Titluri Anunțuri Externe)
              </h3>
            </div>
            <Link
              to="/platform/automatizare"
              className="shrink-0 h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <span>Configurează</span>
              <ArrowRight size={13} className="text-brand-gold" />
            </Link>
          </div>
          <div className="p-4 bg-white">
            <p className="text-[13px] sm:text-xs text-gray-500">
              Configurați șablonul implicit de titluri (Vânzare / Închiriere) moștenit automat de agențiile fără regulă personalizată.
            </p>
          </div>
        </div>
        </div>
        )}
      </div>
    </CmpPlatformLayout>
  );
};
