import React, { useCallback, useEffect, useRef, useState } from "react";
import { CmpAgencyAdminLayout } from "../../ui/agency/cmp_agency-admin-layout";
import { useTenantContext } from "../../core/tenancy/ctx_tenant";
import { getApiAuthHeaders } from "../../lib/apiAuth";
import {
  Building2,
  Save,
  Palette,
  Mail,
  Phone,
  Check,
  AlertCircle,
  Loader2,
  RotateCcw,
  Image as ImageIcon,
} from "lucide-react";
import { OrgAgencyDomainSettingsCard } from "../../ui/organisms/agency/org_agency-domain-settings-card";
import { MolBrandLogoUploader } from "../../ui/molecules/agency/mol_brand-logo-uploader";
import {
  DEFAULT_BRAND_PRIMARY,
  DEFAULT_BRAND_ACCENT,
  applyAgencyBrandTheme,
  normalizeHexColor,
} from "../../core/tenancy/svc_brand-theme";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Nu s-a putut citi fișierul imagine."));
      }
    };
    reader.onerror = () => reject(new Error("Eroare la citirea fișierului selectat."));
    reader.readAsDataURL(file);
  });
}

export interface PgAgencyAdminSettingsProps {
  embedded?: boolean;
  section?: "all" | "general" | "branding";
  focusSectionRequest?: { anchorId: string; requestId: number } | null;
}

export const PgAgencyAdminSettings: React.FC<PgAgencyAdminSettingsProps> = ({
  embedded = false,
  section = "all",
  focusSectionRequest = null,
}) => {
  const { tenant, refreshTenant } = useTenantContext();
  const generalSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const brandSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!focusSectionRequest?.anchorId) return;
    window.setTimeout(() => {
      document
        .getElementById(focusSectionRequest.anchorId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }, [focusSectionRequest, section]);

  // Section 1: Generale
  const [agencyName, setAgencyName] = useState<string>(tenant?.name || "Brokr Real Estate");
  const [contactEmail, setContactEmail] = useState<string>(
    tenant?.branding?.contactEmail || "contact@brokr.ro"
  );
  const [contactPhone, setContactPhone] = useState<string>(
    tenant?.branding?.contactPhone || "+40 700 000 000"
  );
  const [isSavingGeneral, setIsSavingGeneral] = useState<boolean>(false);
  const [isGeneralSaved, setIsGeneralSaved] = useState<boolean>(false);
  const [generalError, setGeneralError] = useState<string | null>(null);

  // Section 2: Brand (Logos + Colors)
  const [primaryLogoUrl, setPrimaryLogoUrl] = useState<string>(tenant?.branding?.logoUrl || "");
  const [watermarkLogoUrl, setWatermarkLogoUrl] = useState<string>(
    tenant?.branding?.watermarkLogoUrl || ""
  );
  const [uploadingLogoType, setUploadingLogoType] = useState<"primary" | "watermark" | null>(null);
  const [removingLogoType, setRemovingLogoType] = useState<"primary" | "watermark" | null>(null);

  const [primaryColor, setPrimaryColor] = useState<string>(
    normalizeHexColor(tenant?.branding?.primaryColor, DEFAULT_BRAND_PRIMARY)
  );
  const [primaryColorInput, setPrimaryColorInput] = useState<string>(
    normalizeHexColor(tenant?.branding?.primaryColor, DEFAULT_BRAND_PRIMARY)
  );
  const [accentColor, setAccentColor] = useState<string>(
    normalizeHexColor(tenant?.branding?.accentColor, DEFAULT_BRAND_ACCENT)
  );
  const [accentColorInput, setAccentColorInput] = useState<string>(
    normalizeHexColor(tenant?.branding?.accentColor, DEFAULT_BRAND_ACCENT)
  );

  const [isSavingBrand, setIsSavingBrand] = useState<boolean>(false);
  const [isBrandSaved, setIsBrandSaved] = useState<boolean>(false);
  const [brandError, setBrandError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenant) return;
    const savedPrimary = normalizeHexColor(tenant.branding?.primaryColor, DEFAULT_BRAND_PRIMARY);
    const savedAccent = normalizeHexColor(tenant.branding?.accentColor, DEFAULT_BRAND_ACCENT);

    setAgencyName(tenant.name || "Brokr Real Estate");
    setContactEmail(tenant.branding?.contactEmail || "");
    setContactPhone(tenant.branding?.contactPhone || "");
    setPrimaryLogoUrl(tenant.branding?.logoUrl || "");
    setWatermarkLogoUrl(tenant.branding?.watermarkLogoUrl || "");
    setPrimaryColor(savedPrimary);
    setPrimaryColorInput(savedPrimary);
    setAccentColor(savedAccent);
    setAccentColorInput(savedAccent);
  }, [
    tenant?.id,
    tenant?.name,
    tenant?.branding?.contactEmail,
    tenant?.branding?.contactPhone,
    tenant?.branding?.logoUrl,
    tenant?.branding?.watermarkLogoUrl,
    tenant?.branding?.primaryColor,
    tenant?.branding?.accentColor,
  ]);

  // Live preview of brand colors as the admin adjusts them; restores persisted agency theme if unmounted unsaved
  useEffect(() => {
    applyAgencyBrandTheme(primaryColor, accentColor, { persistCache: false });
  }, [primaryColor, accentColor]);

  useEffect(() => {
    return () => {
      if (tenant) {
        applyAgencyBrandTheme(
          tenant.branding?.primaryColor || DEFAULT_BRAND_PRIMARY,
          tenant.branding?.accentColor || DEFAULT_BRAND_ACCENT,
          { persistCache: false }
        );
      }
    };
  }, [tenant?.branding?.primaryColor, tenant?.branding?.accentColor]);

  useEffect(() => {
    return () => {
      if (generalSavedTimerRef.current) clearTimeout(generalSavedTimerRef.current);
      if (brandSavedTimerRef.current) clearTimeout(brandSavedTimerRef.current);
    };
  }, []);

  const flashGeneralSaved = useCallback(() => {
    setIsGeneralSaved(true);
    if (generalSavedTimerRef.current) clearTimeout(generalSavedTimerRef.current);
    generalSavedTimerRef.current = setTimeout(() => setIsGeneralSaved(false), 3500);
  }, []);

  const flashBrandSaved = useCallback(() => {
    setIsBrandSaved(true);
    if (brandSavedTimerRef.current) clearTimeout(brandSavedTimerRef.current);
    brandSavedTimerRef.current = setTimeout(() => setIsBrandSaved(false), 3500);
  }, []);

  const buildAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    return getApiAuthHeaders({ "Content-Type": "application/json" });
  }, []);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setIsGeneralSaved(false);
    setIsSavingGeneral(true);

    try {
      const headers = await buildAuthHeaders();
      const res = await fetch("/api/tenant/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          name: agencyName.trim(),
          branding: {
            agencyName: agencyName.trim(),
            contactEmail: contactEmail.trim(),
            contactPhone: contactPhone.trim(),
          },
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Nu s-au putut salva datele generale ale agenției."
        );
      }

      await refreshTenant({ silent: true });
      flashGeneralSaved();
    } catch (err: any) {
      setGeneralError(err?.message || "Eroare la salvarea datelor generale.");
    } finally {
      setIsSavingGeneral(false);
    }
  };

  const handleUploadLogo = async (logoType: "primary" | "watermark", file: File) => {
    setBrandError(null);
    setUploadingLogoType(logoType);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const headers = await buildAuthHeaders();
      const res = await fetch("/api/tenant/branding/logo", {
        method: "POST",
        headers,
        body: JSON.stringify({
          logoType,
          dataUrl,
          fileName: file.name,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Încărcarea logo-ului a eșuat.");
      }

      const uploadedUrl = json?.data?.url || "";
      if (logoType === "primary") {
        setPrimaryLogoUrl(uploadedUrl);
      } else {
        setWatermarkLogoUrl(uploadedUrl);
      }
      await refreshTenant({ silent: true });
      flashBrandSaved();
    } finally {
      setUploadingLogoType(null);
    }
  };

  const handleRemoveLogo = async (logoType: "primary" | "watermark") => {
    setBrandError(null);
    setRemovingLogoType(logoType);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch("/api/tenant/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          branding:
            logoType === "primary"
              ? { logoUrl: "" }
              : { watermarkLogoUrl: "" },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Nu s-a putut elimina logo-ul.");
      }
      if (logoType === "primary") {
        setPrimaryLogoUrl("");
      } else {
        setWatermarkLogoUrl("");
      }
      await refreshTenant({ silent: true });
      flashBrandSaved();
    } finally {
      setRemovingLogoType(null);
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrandError(null);
    setIsBrandSaved(false);
    setIsSavingBrand(true);

    try {
      const finalPrimary = normalizeHexColor(primaryColor, DEFAULT_BRAND_PRIMARY);
      const finalAccent = normalizeHexColor(accentColor, DEFAULT_BRAND_ACCENT);
      const headers = await buildAuthHeaders();

      const res = await fetch("/api/tenant/settings", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          branding: {
            primaryColor: finalPrimary,
            accentColor: finalAccent,
          },
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(
          json?.error?.message || "Nu s-au putut salva setările de brand în baza de date."
        );
      }

      applyAgencyBrandTheme(finalPrimary, finalAccent, { persistCache: true });
      await refreshTenant({ silent: true });
      flashBrandSaved();
    } catch (err: any) {
      setBrandError(err?.message || "Eroare la salvarea setărilor de brand.");
    } finally {
      setIsSavingBrand(false);
    }
  };

  const handleResetDefaultColors = () => {
    setPrimaryColor(DEFAULT_BRAND_PRIMARY);
    setPrimaryColorInput(DEFAULT_BRAND_PRIMARY);
    setAccentColor(DEFAULT_BRAND_ACCENT);
    setAccentColorInput(DEFAULT_BRAND_ACCENT);
  };

  const isDefaultColors =
    primaryColor.toUpperCase() === DEFAULT_BRAND_PRIMARY &&
    accentColor.toUpperCase() === DEFAULT_BRAND_ACCENT;

  const showGeneral = section === "all" || section === "general";
  const showBranding = section === "all" || section === "branding";

  const content = (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* SECTION 1: GENERALE */}
      {showGeneral && (
        <form
          id="admin-section-identitate-general"
          onSubmit={handleSaveGeneral}
          className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
                <Building2 size={14} />
              </div>
              <div className="min-w-0">
                <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Generale
                </h2>
                <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                  Denumirea agenției și datele oficiale de contact.
                </p>
              </div>
            </div>
            {isGeneralSaved && (
              <span className="font-title flex items-center gap-1 text-[13px] sm:text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2.5 py-0.5 leading-snug rounded border border-emerald-200 shrink-0">
                <Check size={12} />
                <span>Modificări salvate</span>
              </span>
            )}
          </div>

          <div className="p-5 space-y-4">
            {generalError && (
              <div className="flex items-center gap-2 text-[13px] sm:text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{generalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px] sm:text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-gray-700 block">Nume Agenție</label>
                <div className="relative">
                  <Building2
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gold"
                  />
                  <input
                    type="text"
                    required
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    className="w-full h-[48px] sm:h-9 pl-9 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-gray-700 block">
                  Identificator Unic (Tenant ID)
                </label>
                <input
                  type="text"
                  disabled
                  value={tenant?.id || "ten_brokr_default"}
                  className="w-full h-[48px] sm:h-9 px-3 bg-gray-100 border border-gray-200 rounded-md text-[13px] sm:text-xs font-sans font-normal text-gray-500 cursor-not-allowed"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-gray-700 block">Email Oficial Contact</label>
                <div className="relative">
                  <Mail
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gold"
                  />
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full h-[48px] sm:h-9 pl-9 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-gray-700 block">
                  Telefon Asistență / Contact
                </label>
                <div className="relative">
                  <Phone
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gold"
                  />
                  <input
                    type="text"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="w-full h-[48px] sm:h-9 pl-9 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs font-normal focus:bg-white focus:outline-none focus:border-brand-gold transition-colors"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="px-5 py-3 bg-gray-50/70 border-t border-gray-100 flex justify-end">
            <button
              type="submit"
              disabled={isSavingGeneral}
              className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              {isSavingGeneral ? (
                <Loader2 size={13} className="animate-spin text-brand-gold" />
              ) : (
                <Save size={13} className="text-brand-gold" />
              )}
              <span>{isSavingGeneral ? "Se salvează..." : "Salvează Datele Generale"}</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION 2: BRAND (Dedicated section separated from Generale) */}
      {showBranding && (
        <form
          onSubmit={handleSaveBrand}
          className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
                <Palette size={14} />
              </div>
              <div className="min-w-0">
                <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  Brand
                </h2>
                <p className="text-[13px] sm:text-[11px] text-gray-500 truncate">
                  Logo-urile oficiale și culorile de brand aplicate dinamic în întreaga aplicație.
                </p>
              </div>
            </div>
            {isBrandSaved && (
              <span className="font-title flex items-center gap-1 text-[13px] sm:text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2.5 py-0.5 leading-snug rounded border border-emerald-200 shrink-0">
                <Check size={12} />
                <span>Brand actualizat</span>
              </span>
            )}
          </div>

          <div className="p-5 space-y-6">
            {brandError && (
              <div className="flex items-center gap-2 text-[13px] sm:text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{brandError}</span>
              </div>
            )}

            {/* First Element in Brand: Primary Logo + Watermark Logo */}
            <div id="admin-section-identitate-logo">
              <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy mb-3 flex items-center gap-2">
                <ImageIcon size={14} className="text-brand-gold" />
                <span>Logo Primar & Logo Watermark</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MolBrandLogoUploader
                  title="Logo Primar"
                  subtitle="Logo-ul principal al agenției. Transparența și semi-transparența PNG/WebP sunt păstrate intacte."
                  logoUrl={primaryLogoUrl || undefined}
                  isUploading={uploadingLogoType === "primary"}
                  isRemoving={removingLogoType === "primary"}
                  onUploadFile={(file) => handleUploadLogo("primary", file)}
                  onRemove={() => handleRemoveLogo("primary")}
                />

                <MolBrandLogoUploader
                  title="Logo Watermark"
                  subtitle="Logo dedicat aplicării ca watermark pe imagini (recomandat PNG/WebP semi-transparent)."
                  logoUrl={watermarkLogoUrl || undefined}
                  isUploading={uploadingLogoType === "watermark"}
                  isRemoving={removingLogoType === "watermark"}
                  onUploadFile={(file) => handleUploadLogo("watermark", file)}
                  onRemove={() => handleRemoveLogo("watermark")}
                />
              </div>
            </div>

            {/* Second Element in Brand: Brand Colors */}
            <div id="admin-section-identitate-colors" className="pt-5 border-t border-gray-100">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy flex items-center gap-2">
                  <Palette size={14} className="text-brand-gold" />
                  <span>Culori de Brand & Accente Vizuale</span>
                </h3>
                {!isDefaultColors && (
                  <button
                    type="button"
                    onClick={handleResetDefaultColors}
                    className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={11} className="text-brand-gold" />
                    <span>Resetează la implicit</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px] sm:text-xs">
                <div className="flex items-center justify-between gap-3 p-3 bg-gray-50/70 border border-gray-200 rounded-lg">
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => {
                        const next = e.target.value.toUpperCase();
                        setPrimaryColor(next);
                        setPrimaryColorInput(next);
                      }}
                      className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-md cursor-pointer border border-gray-300 shrink-0"
                      aria-label="Selector Culoare Primară"
                    />
                    <div className="min-w-0">
                      <span className="font-semibold text-brand-navy block">Culoare Primară</span>
                      <span className="text-[13px] sm:text-[11px] text-gray-500 block">
                        Implicit: {DEFAULT_BRAND_PRIMARY}
                      </span>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={primaryColorInput}
                    maxLength={7}
                    onChange={(e) => {
                      const raw = e.target.value.toUpperCase();
                      setPrimaryColorInput(raw);
                      if (HEX_COLOR_RE.test(raw)) {
                        setPrimaryColor(raw);
                      }
                    }}
                    onBlur={() => setPrimaryColorInput(primaryColor)}
                    className="w-24 h-[44px] sm:h-8 px-2 bg-white border border-gray-200 rounded-md text-[13px] sm:text-xs font-mono uppercase text-center tabular-nums"
                    aria-label="Cod hex Culoare Primară"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 bg-gray-50/70 border border-gray-200 rounded-lg">
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => {
                        const next = e.target.value.toUpperCase();
                        setAccentColor(next);
                        setAccentColorInput(next);
                      }}
                      className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-md cursor-pointer border border-gray-300 shrink-0"
                      aria-label="Selector Culoare Accent"
                    />
                    <div className="min-w-0">
                      <span className="font-semibold text-brand-navy block">Culoare Accent</span>
                      <span className="text-[13px] sm:text-[11px] text-gray-500 block">
                        Implicit: {DEFAULT_BRAND_ACCENT}
                      </span>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={accentColorInput}
                    maxLength={7}
                    onChange={(e) => {
                      const raw = e.target.value.toUpperCase();
                      setAccentColorInput(raw);
                      if (HEX_COLOR_RE.test(raw)) {
                        setAccentColor(raw);
                      }
                    }}
                    onBlur={() => setAccentColorInput(accentColor)}
                    className="w-24 h-[44px] sm:h-8 px-2 bg-white border border-gray-200 rounded-md text-[13px] sm:text-xs font-mono uppercase text-center tabular-nums"
                    aria-label="Cod hex Culoare Accent"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="px-5 py-3 bg-gray-50/70 border-t border-gray-100 flex justify-end">
            <button
              type="submit"
              disabled={isSavingBrand}
              className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white rounded-md font-semibold text-[13px] sm:text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              {isSavingBrand ? (
                <Loader2 size={13} className="animate-spin text-brand-gold" />
              ) : (
                <Save size={13} className="text-brand-gold" />
              )}
              <span>{isSavingBrand ? "Se salvează..." : "Salvează Brandul"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Dedicated Subdomain & Custom Domain DNS Verification Card */}
      {showGeneral && (
        <div id="admin-section-identitate-domain">
          <OrgAgencyDomainSettingsCard />
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar bg-gray-50">
        {content}
      </main>
    );
  }

  return <CmpAgencyAdminLayout title="Preferințe">{content}</CmpAgencyAdminLayout>;
};
