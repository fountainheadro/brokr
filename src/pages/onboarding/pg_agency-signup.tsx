import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  LogOut,
  RefreshCw,
  Sliders,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../core/auth/ctx_auth";
import type {
  AgencySignupRequest,
  AgencySignupSelectionMode,
} from "../../core/onboarding/typ_agency-signup";
import type {
  ModuleDefinition,
  ModuleId,
  SubscriptionPlanRecord,
} from "../../core/subscription/typ_subscription";
import { useScrollDirectionHeader } from "../../hooks/useScrollDirectionHeader";

interface SubdomainCheckState {
  checking: boolean;
  checkedSlug: string;
  available: boolean | null;
  fullDomain: string;
  reason?: string;
}

export const PgAgencySignup: React.FC = () => {
  const navigate = useNavigate();
  const { user, isLoading: isAuthLoading, loginWithGoogle, logout } = useAuth();
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const isHeaderVisible = useScrollDirectionHeader();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [rootDomain, setRootDomain] = useState<string>("highline.ro");
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [modules, setModules] = useState<ModuleDefinition[]>([]);
  const [myRequests, setMyRequests] = useState<AgencySignupRequest[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Form state
  const [agencyName, setAgencyName] = useState<string>("");
  const [companyCui, setCompanyCui] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [subdomainInput, setSubdomainInput] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [selectionMode, setSelectionMode] = useState<AgencySignupSelectionMode>("plan");
  const [selectedPlanId, setSelectedPlanId] = useState<string>("plan_pro");
  const [selectedCustomModules, setSelectedCustomModules] = useState<ModuleId[]>([
    "mod_contacts",
    "mod_rentals",
    "mod_sales",
  ]);
  const [subdomainCheck, setSubdomainCheck] = useState<SubdomainCheckState>({
    checking: false,
    checkedSlug: "",
    available: null,
    fullDomain: "",
  });

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [allowNewAfterReject, setAllowNewAfterReject] = useState<boolean>(false);

  const loadInitialData = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    try {
      const token = await user.getIdToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [catalogRes, reqRes] = await Promise.all([
        fetch("/api/onboarding/catalog", { headers }),
        fetch("/api/onboarding/my-requests", { headers }),
      ]);

      const catalogJson = await catalogRes.json().catch(() => ({}));
      const reqJson = await reqRes.json().catch(() => ({}));

      if (!catalogRes.ok) {
        throw new Error(catalogJson?.error?.message || "Nu s-a putut încărca catalogul de planuri.");
      }

      const loadedPlans: SubscriptionPlanRecord[] = Array.isArray(catalogJson?.data?.plans)
        ? catalogJson.data.plans
        : [];
      const loadedModules: ModuleDefinition[] = Array.isArray(catalogJson?.data?.modules)
        ? catalogJson.data.modules
        : [];

      setRootDomain(catalogJson?.data?.rootDomain || "highline.ro");
      setPlans(loadedPlans);
      setModules(loadedModules);
      if (loadedPlans.length > 0) {
        const preferred =
          loadedPlans.find((p) => p.id === "plan_pro") || loadedPlans[0];
        setSelectedPlanId((prev) =>
          loadedPlans.some((p) => p.id === prev) ? prev : preferred.id
        );
      }

      if (reqRes.ok && Array.isArray(reqJson?.data?.items)) {
        setMyRequests(reqJson.data.items);
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Eroare la încărcarea datelor.");
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Debounced live subdomain availability check
  useEffect(() => {
    if (!user) return;
    const clean = subdomainInput.trim().toLowerCase();
    if (!clean) {
      setSubdomainCheck({ checking: false, checkedSlug: "", available: null, fullDomain: "" });
      return;
    }

    let cancelled = false;
    setSubdomainCheck((prev) => ({ ...prev, checking: true }));

    const timer = window.setTimeout(async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(
          `/api/onboarding/subdomain-check?subdomain=${encodeURIComponent(clean)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && json?.data) {
          setSubdomainCheck({
            checking: false,
            checkedSlug: json.data.normalized || clean,
            available: Boolean(json.data.available),
            fullDomain: json.data.fullDomain || `${clean}.${rootDomain}`,
            reason: json.data.reason,
          });
        } else {
          setSubdomainCheck({
            checking: false,
            checkedSlug: clean,
            available: false,
            fullDomain: `${clean}.${rootDomain}`,
            reason: json?.error?.message || "Subdomeniul nu a putut fi verificat.",
          });
        }
      } catch {
        if (!cancelled) {
          setSubdomainCheck({
            checking: false,
            checkedSlug: clean,
            available: null,
            fullDomain: `${clean}.${rootDomain}`,
          });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subdomainInput, user, rootDomain]);

  const moduleNameMap = useMemo(() => {
    const map = new Map<string, ModuleDefinition>();
    for (const m of modules) {
      map.set(m.id, m);
    }
    return map;
  }, [modules]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId]
  );

  const estimatedCustomPrice = useMemo(() => {
    let total = 0;
    for (const id of selectedCustomModules) {
      const def = moduleNameMap.get(id);
      if (def && !def.isCoreFree) {
        total += Number(def.addonPriceMonthly || 0);
      }
    }
    return Math.round(total);
  }, [selectedCustomModules, moduleNameMap]);

  const toggleCustomModule = (moduleId: ModuleId) => {
    if (moduleId === "mod_contacts") return; // Always included free
    setSelectedCustomModules((prev) =>
      prev.includes(moduleId) ? prev.filter((id) => id !== moduleId) : [...prev, moduleId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitError(null);

    if (agencyName.trim().length < 2) {
      setSubmitError("Introduceți denumirea agenției (minim 2 caractere).");
      return;
    }
    if (!subdomainCheck.available) {
      setSubmitError(subdomainCheck.reason || "Alegeți un subdomeniu valid și disponibil.");
      return;
    }
    if (
      selectionMode === "custom" &&
      selectedCustomModules.filter((m) => m !== "mod_contacts").length === 0
    ) {
      setSubmitError("Selectați cel puțin un modul opțional (Contacte este inclus gratuit).");
      return;
    }

    setIsSubmitting(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/onboarding/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agencyName: agencyName.trim(),
          companyCui: companyCui.trim(),
          phone: phone.trim(),
          requestedSubdomain: subdomainInput.trim().toLowerCase(),
          selectionMode,
          requestedPlanId: selectionMode === "plan" ? selectedPlanId : "plan_start",
          requestedModules: selectionMode === "custom" ? selectedCustomModules : undefined,
          notes: notes.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message || "Cererea nu a putut fi înregistrată.");
      }

      if (json?.data) {
        setMyRequests((prev) => [json.data, ...prev]);
        setAllowNewAfterReject(false);
      }
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Eroare la trimiterea cererii.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const latestRequest = myRequests[0] || null;
  const activePendingRequest = myRequests.find((r) => r.status === "pending") || null;
  const latestApprovedRequest = myRequests.find((r) => r.status === "approved") || null;

  if (isAuthLoading || isLoading) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center p-6">
        <Loader2 size={22} className="animate-spin text-brand-gold" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 select-none">
        <div className="w-full max-w-sm bg-white border border-gray-200 rounded-xl p-6 shadow-xs text-center space-y-4">
          <div className="w-11 h-11 mx-auto rounded-lg bg-brand-navy/5 border border-brand-navy/10 flex items-center justify-center text-brand-gold">
            <Building2 size={20} />
          </div>
          <div>
            <h1 className="text-[16px] sm:text-base font-semibold text-brand-navy">
              Înregistrare Agenție Imobiliară
            </h1>
            <p className="text-[13px] sm:text-xs text-gray-600 mt-1 leading-relaxed">
              Autentifică-te cu contul Google pentru a alege subdomeniul și modulele agenției tale.
            </p>
          </div>
          <button
            type="button"
            disabled={isSigningIn}
            onClick={async () => {
              setIsSigningIn(true);
              setLoadError(null);
              try {
                await loginWithGoogle();
              } catch (err: unknown) {
                setLoadError(err instanceof Error ? err.message : "Autentificarea cu Google a eșuat.");
              } finally {
                setIsSigningIn(false);
              }
            }}
            className="w-full h-[48px] sm:h-10 px-5 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white transition-colors rounded-md font-semibold text-[13px] sm:text-xs flex items-center justify-center gap-3 shadow-2xs cursor-pointer"
          >
            {isSigningIn ? (
              <Loader2 size={15} className="animate-spin text-brand-gold" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Continuă cu Google</span>
          </button>
          {loadError && <p className="text-[13px] sm:text-xs text-red-600">{loadError}</p>}
          <button
            type="button"
            onClick={() => navigate("/")}
            className="text-[13px] sm:text-xs text-gray-500 hover:text-brand-navy cursor-pointer"
          >
            Înapoi la pagina principală
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f9fafb] text-gray-900">
      {/* Top Bar */}
      <header
        className={`bg-white border-b border-gray-200 sticky top-0 z-20 transition-transform duration-200 ease-out will-change-transform ${
          isHeaderVisible ? "translate-y-0" : "-translate-y-full pointer-events-none"
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-[64px] sm:h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-gray-600 hover:text-brand-navy transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Înapoi</span>
            </button>
            <div className="h-4 w-px bg-gray-200" />
            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={16} className="text-brand-gold shrink-0" />
              <span className="text-[14px] sm:text-sm font-semibold text-brand-navy truncate">
                Înregistrare Agenție Imobiliară
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-[13px] sm:text-xs text-gray-500">{user?.email}</span>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 text-[13px] sm:text-xs font-medium text-gray-500 hover:text-brand-navy cursor-pointer"
            >
              <LogOut size={13} />
              <span>Deconectare</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {loadError && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] sm:text-xs text-red-700 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadInitialData()}
              className="text-[13px] sm:text-xs font-semibold underline cursor-pointer"
            >
              Reîncearcă
            </button>
          </div>
        )}

        {/* Active Pending Request Status View */}
        {activePendingRequest ? (
          <div className="max-w-2xl mx-auto bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-2xs">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                <Clock size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[16px] sm:text-base font-semibold text-brand-navy">
                    Cererea ta este în curs de verificare
                  </h1>
                  <span className="px-2 py-0.5 text-[13px] sm:text-[11px] font-medium rounded bg-amber-50 text-amber-800 border border-amber-200">
                    În așteptare aprobare
                  </span>
                </div>
                <p className="text-[13px] sm:text-xs text-gray-600 mt-1.5 leading-relaxed">
                  Echipa noastră verifică datele agenției și pregătește subdomeniul dedicat. După
                  aprobare, vei primi acces automat ca administrator al agenției.
                </p>

                <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] sm:text-xs border-t border-gray-100 pt-4">
                  <div>
                    <dt className="text-gray-500">Agenție</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {activePendingRequest.agencyName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Subdomeniu solicitat</dt>
                    <dd className="font-mono font-semibold text-brand-navy mt-0.5">
                      {activePendingRequest.requestedSubdomain}.{rootDomain}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Configurație solicitată</dt>
                    <dd className="font-medium text-gray-900 mt-0.5">
                      {activePendingRequest.selectionMode === "custom"
                        ? `Pachet Custom (${activePendingRequest.requestedModules.length} module)`
                        : plans.find((p) => p.id === activePendingRequest.requestedPlanId)
                            ?.displayName || activePendingRequest.requestedPlanId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Estimare tarif</dt>
                    <dd className="font-semibold text-gray-900 tabular-nums mt-0.5">
                      {activePendingRequest.estimatedMonthlyPrice}{" "}
                      {activePendingRequest.currency || "EUR"} / agent / lună + TVA
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 pt-4 border-t border-gray-100">
                  <div className="text-[13px] sm:text-[11px] font-medium text-gray-500 mb-2">Module incluse:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {activePendingRequest.requestedModules.map((modId) => (
                      <span
                        key={modId}
                        className="px-2 py-1 text-[13px] sm:text-[11px] rounded border border-gray-200 bg-gray-50 text-gray-700"
                      >
                        {moduleNameMap.get(modId)?.name || modId}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void loadInitialData()}
                    className="h-[48px] sm:h-9 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw size={13} />
                    <span>Verifică din nou statusul</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/")}
                    className="h-[48px] sm:h-9 px-4 rounded-md border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium cursor-pointer transition-colors"
                  >
                    Înapoi la pagina principală
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : latestApprovedRequest && !allowNewAfterReject ? (
          /* Approved Status View */
          <div className="max-w-2xl mx-auto bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-2xs">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-[16px] sm:text-base font-semibold text-brand-navy">
                  Agenția „{latestApprovedRequest.agencyName}” a fost aprobată
                </h1>
                <p className="text-[13px] sm:text-xs text-gray-600 mt-1.5 leading-relaxed">
                  Contul de agenție și subdomeniul dedicat au fost activate. Ai acces complet ca
                  Administrator al agenției.
                </p>

                <div className="mt-4 p-3.5 rounded-lg bg-gray-50 border border-gray-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] sm:text-[11px] text-gray-500">Adresă CRM dedicată</div>
                    <div className="text-[13px] sm:text-xs font-mono font-semibold text-brand-navy mt-0.5">
                      https://{latestApprovedRequest.provisionedSubdomain || latestApprovedRequest.requestedSubdomain}.{rootDomain}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 text-[13px] sm:text-[11px] font-medium rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Activ
                  </span>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate("/")}
                    className="h-[48px] sm:h-9 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>Deschide CRM-ul</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowNewAfterReject(true)}
                    className="h-[48px] sm:h-9 px-4 rounded-md border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium cursor-pointer transition-colors"
                  >
                    Înregistrează altă agenție
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Self-Service Registration Form */
          <form onSubmit={handleSubmit} className="space-y-6">
            {latestRequest?.status === "rejected" && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-start gap-3">
                <XCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
                <div className="text-[13px] sm:text-xs text-red-800">
                  <div className="font-semibold">
                    Cererea anterioară pentru „{latestRequest.agencyName}” a fost respinsă
                  </div>
                  <p className="mt-1 text-red-700">
                    Motiv: {latestRequest.rejectionReason || "Nespecificat."} Poți corecta datele și
                    trimite o cerere nouă mai jos.
                  </p>
                </div>
              </div>
            )}

            <div>
              <h1 className="text-[21px] sm:text-xl font-semibold text-brand-navy tracking-tight">
                Solicită activarea contului pentru agenția ta
              </h1>
              <p className="text-[13px] sm:text-xs text-gray-600 mt-1">
                Alege subdomeniul dedicat și structura de module dorită. Agenda de Contacte este
                întotdeauna inclusă gratuit.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Agency Identity & Subdomain */}
              <div className="lg:col-span-5 bg-white border border-gray-200 rounded-xl p-5 space-y-4">
                <h2 className="text-[14px] sm:text-sm font-semibold text-brand-navy pb-2 border-b border-gray-100">
                  1. Date Agenție & Subdomeniu
                </h2>

                <div>
                  <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                    Denumire agenție *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={agencyName}
                    onChange={(e) => {
                      setAgencyName(e.target.value);
                      if (!subdomainInput) {
                        const suggested = e.target.value
                          .toLowerCase()
                          .normalize("NFD")
                          .replace(/[\u0300-\u036f]/g, "")
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-+|-+$/g, "")
                          .slice(0, 28);
                        if (suggested.length >= 3) {
                          setSubdomainInput(suggested);
                        }
                      }
                    }}
                    placeholder="ex: Zenith Imobiliare București"
                    className="w-full h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                  />
                </div>

                <div>
                  <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                    Subdomeniu dorit *
                  </label>
                  <div className="flex items-stretch">
                    <div className="relative flex-1">
                      <Globe
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={subdomainInput}
                        onChange={(e) =>
                          setSubdomainInput(
                            e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")
                          )
                        }
                        placeholder="zenith"
                        className="w-full h-[48px] sm:h-9 pl-8 pr-3 text-[13px] sm:text-xs font-mono border border-gray-300 rounded-l-md focus:outline-none focus:border-brand-navy"
                      />
                    </div>
                    <span className="inline-flex items-center px-3 text-[13px] sm:text-xs font-mono text-gray-500 bg-gray-50 border border-l-0 border-gray-300 rounded-r-md">
                      .{rootDomain}
                    </span>
                  </div>

                  {/* Live Availability Feedback */}
                  <div className="mt-1.5 min-h-[18px]">
                    {subdomainCheck.checking ? (
                      <span className="inline-flex items-center gap-1.5 text-[13px] sm:text-[11px] text-gray-500">
                        <Loader2 size={11} className="animate-spin" />
                        Verificare disponibilitate...
                      </span>
                    ) : subdomainCheck.available === true ? (
                      <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 size={12} />
                        {subdomainCheck.fullDomain} este disponibil
                      </span>
                    ) : subdomainCheck.available === false ? (
                      <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] text-red-600">
                        <XCircle size={12} />
                        {subdomainCheck.reason || "Subdomeniu indisponibil"}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                      CUI / CIF (opțional)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={companyCui}
                      onChange={(e) => setCompanyCui(e.target.value)}
                      placeholder="RO12345678"
                      className="w-full h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                    />
                  </div>
                  <div>
                    <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                      Telefon contact
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="07xx xxx xxx"
                      className="w-full h-[48px] sm:h-9 px-3 text-[13px] sm:text-xs border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] sm:text-xs font-medium text-gray-700 mb-1">
                    Observații (opțional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Nr. estimat de agenți, cerințe specifice de configurare..."
                    className="w-full p-2.5 text-[13px] sm:text-xs border border-gray-300 rounded-md focus:outline-none focus:border-brand-navy resize-none"
                  />
                </div>
              </div>

              {/* Right Column: Plan / Custom Module Configurator */}
              <div className="lg:col-span-7 bg-white border border-gray-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-gray-100">
                  <h2 className="text-[14px] sm:text-sm font-semibold text-brand-navy">
                    2. Alege Planul sau Modulele Dorite
                  </h2>

                  <div className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectionMode("plan")}
                      className={`px-3 py-1 text-[13px] sm:text-xs font-medium rounded transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        selectionMode === "plan"
                          ? "bg-white text-brand-navy shadow-2xs"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Sparkles size={12} />
                      <span>Plan Predefinit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectionMode("custom")}
                      className={`px-3 py-1 text-[13px] sm:text-xs font-medium rounded transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        selectionMode === "custom"
                          ? "bg-white text-brand-navy shadow-2xs"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      <Sliders size={12} />
                      <span>Pachet Custom</span>
                    </button>
                  </div>
                </div>

                {selectionMode === "plan" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {plans.map((plan) => {
                      const isSelected = plan.id === selectedPlanId;
                      const includesAi = plan.includedModules.includes("mod_ai_extraction");
                      const annualEq =
                        plan.priceAnnualMonthlyEquivalent ??
                        Math.round((plan.priceAnnual / 12) * 100) / 100;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={`text-left p-4 rounded-lg border transition-all cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "border-brand-navy bg-brand-navy/[0.02] ring-1 ring-brand-navy"
                              : "border-gray-200 hover:border-gray-300 bg-white"
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[13px] sm:text-xs font-semibold text-brand-navy">
                                    {plan.displayName}
                                  </span>
                                  {includesAi && (
                                    <span className="px-1.5 py-0.5 text-[12px] sm:text-[10px] font-semibold rounded bg-brand-navy text-brand-gold">
                                      Include AI
                                    </span>
                                  )}
                                </div>
                                <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 line-clamp-2">
                                  {plan.description}
                                </div>
                              </div>
                              <div
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                                  isSelected
                                    ? "bg-brand-navy border-brand-navy text-white"
                                    : "border-gray-300"
                                }`}
                              >
                                {isSelected && <Check size={10} />}
                              </div>
                            </div>

                            <div className="mt-3 flex items-baseline gap-1 tabular-nums">
                              <span className="text-[18px] sm:text-lg font-bold text-brand-navy">
                                {plan.priceMonthly} €
                              </span>
                              <span className="text-[13px] sm:text-[11px] text-gray-500">
                                / agent / lună + TVA
                              </span>
                            </div>
                            <div className="text-[12px] sm:text-[10px] text-emerald-700 font-medium mt-0.5 tabular-nums">
                              Anual: {annualEq.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € / agent / lună + TVA
                            </div>
                          </div>

                          <div className="mt-2.5 pt-2.5 border-t border-gray-100 text-[13px] sm:text-[11px] text-gray-600 space-y-1">
                            <div>
                              Facturare <strong>per agent</strong> · locuri scalabile
                            </div>
                            <div>
                              <strong>{plan.includedModules.length}</strong> module active
                              {plan.trialAvailable ? ` • ${plan.trialDays} zile trial` : ""}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[13px] sm:text-[11px] text-gray-500">
                      Bifează exact modulele de care are nevoie agenția ta. Prețurile sunt per agent
                      + TVA 19%, iar Contacte este inclus gratuit.
                    </p>
                    <div className="divide-y divide-gray-100 border border-gray-200 rounded-lg overflow-hidden">
                      {modules.map((mod) => {
                        const isFree = Boolean(mod.isCoreFree);
                        const checked = isFree || selectedCustomModules.includes(mod.id);
                        return (
                          <label
                            key={mod.id}
                            className={`flex items-start justify-between gap-3 p-3 transition-colors ${
                              isFree
                                ? "bg-gray-50/80 cursor-default"
                                : "bg-white hover:bg-gray-50 cursor-pointer"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isFree}
                                onChange={() => toggleCustomModule(mod.id)}
                                className="mt-0.5 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
                              />
                              <div className="min-w-0">
                                <div className="text-[13px] sm:text-xs font-medium text-gray-900 flex items-center gap-2">
                                  <span>{mod.name}</span>
                                  {isFree && (
                                    <span className="px-1.5 py-0.5 text-[12px] sm:text-[10px] font-semibold rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Gratuit
                                    </span>
                                  )}
                                </div>
                                <div className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                                  {mod.description}
                                </div>
                              </div>
                            </div>

                            <div className="text-[13px] sm:text-xs font-semibold text-brand-navy tabular-nums shrink-0">
                              {isFree
                                ? "0 €"
                                : `${mod.addonPriceMonthly || 0} €/agent/lună + TVA`}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Summary & Submit */}
                <div className="pt-4 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] sm:text-[11px] text-gray-500">
                      Tarif estimat după perioada de probă (fără TVA)
                    </div>
                    <div className="text-[16px] sm:text-base font-bold text-brand-navy tabular-nums">
                      {selectionMode === "plan"
                        ? `${selectedPlan?.priceMonthly ?? 0} € / agent / lună + TVA`
                        : `${estimatedCustomPrice} € / agent / lună + TVA`}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !subdomainCheck.available}
                    className="h-[48px] sm:h-10 px-5 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {isSubmitting && <Loader2 size={14} className="animate-spin text-brand-gold" />}
                    <span>Trimite cererea spre aprobare</span>
                  </button>
                </div>

                {submitError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] sm:text-xs text-red-700">
                    {submitError}
                  </div>
                )}
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
