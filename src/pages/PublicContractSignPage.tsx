import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  CheckCircle2,
  Download,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  AlertCircle,
  PenTool,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  FileText,
  Eye,
  X,
} from "lucide-react";
import {
  contractsService,
  downloadPdfFromBase64,
  type PublicSigningLoadResponse,
  type PublicSigningSubmitResponse,
} from "../services/contractsService";
import { ContractPdfPreview } from "../components/contracts/ContractPdfPreview";
import { buildWhatsAppUrl, type RequestedSignerField } from "../types/contracts";
import { ALL_COUNTRIES_RO, ROMANIAN_COUNTIES } from "../data/geoRegions";
import { CONTACT_DOCUMENT_TYPE_OPTIONS } from "../components/ManualContactFields";
import { useScrollDirectionHeader } from "../hooks/useScrollDirectionHeader";

const BASE_INPUT_CLASS =
  "w-full h-[48px] sm:h-9 px-3 rounded-md border bg-white text-[13px] sm:text-xs font-normal text-gray-900 placeholder:text-gray-400 focus:outline-none transition-colors";
const INPUT_NORMAL_CLASS = `${BASE_INPUT_CLASS} border-gray-200 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold`;
const INPUT_ERROR_CLASS = `${BASE_INPUT_CLASS} border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-1 focus:ring-red-200`;

const BASE_SELECT_CLASS =
  "w-full h-[48px] sm:h-9 pl-3 pr-8 rounded-md border bg-white text-[13px] sm:text-xs font-normal text-gray-900 focus:outline-none appearance-none transition-colors disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed";
const SELECT_NORMAL_CLASS = `${BASE_SELECT_CLASS} border-gray-200 focus:border-brand-gold focus:ring-1 focus:ring-brand-gold`;
const SELECT_ERROR_CLASS = `${BASE_SELECT_CLASS} border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-1 focus:ring-red-200`;

const LABEL_CLASS = "text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none";

const CARD_SHELL_CLASS =
  "bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden flex flex-col";
const CARD_META_BAR_CLASS =
  "px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-2";

const DashedDivider: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    className={`h-px bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)] ${className}`}
    aria-hidden="true"
  />
);

function hexToRgbTriplet(color?: string | null): string {
  const raw = String(color || "").trim();
  const shortHex = /^#([0-9a-f]{3})$/i.exec(raw);
  if (shortHex) {
    const [r, g, b] = shortHex[1].split("").map((ch) => parseInt(ch + ch, 16));
    return `${r}, ${g}, ${b}`;
  }
  const fullHex = /^#([0-9a-f]{6})$/i.exec(raw);
  if (fullHex) {
    const r = parseInt(fullHex[1].slice(0, 2), 16);
    const g = parseInt(fullHex[1].slice(2, 4), 16);
    const b = parseInt(fullHex[1].slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(raw);
  if (rgbMatch) {
    return `${Math.min(255, Number(rgbMatch[1]))}, ${Math.min(255, Number(rgbMatch[2]))}, ${Math.min(255, Number(rgbMatch[3]))}`;
  }
  return "190, 150, 98";
}

export const PublicContractSignPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();

  const [session, setSession] = useState<PublicSigningLoadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Two-step flow (Step 1 appears ONLY when non-signature placeholders exist for this signer)
  const [step, setStep] = useState<1 | 2>(2);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [step1ApiError, setStep1ApiError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [activePdfBase64, setActivePdfBase64] = useState<string | null>(null);

  // Signing controls
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [signedResult, setSignedResult] = useState<PublicSigningSubmitResponse | null>(null);
  const [showContractModal, setShowContractModal] = useState(false);

  // HTML5 Signature Pad refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokesRef = useRef<Array<Array<{ nx: number; ny: number }>>>([]);
  const dprRef = useRef<number>(1);
  const fieldContainerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const isHeaderVisible = useScrollDirectionHeader({ locked: showContractModal });

  // Unlock document scrolling (app shell sets html/body/#root overflow:hidden by default)
  useEffect(() => {
    document.documentElement.classList.add("public-share-active");
    document.body.classList.add("public-share-active");
    return () => {
      document.documentElement.classList.remove("public-share-active");
      document.body.classList.remove("public-share-active");
    };
  }, []);

  // Set page title: "Agency Name | Semnare Contract Name | ID Contract"
  useEffect(() => {
    const previousTitle = document.title;
    if (session) {
      const agencyLabel = (session.agencyName || "").trim() || "brokr";
      const contractName = (signedResult?.templateName || session.templateName || "Contract").trim();
      const contractId = (signedResult?.contractCode || session.contractCode || "").trim();
      document.title = contractId
        ? `${agencyLabel} | Semnare ${contractName} | ${contractId}`
        : `${agencyLabel} | Semnare ${contractName}`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [session, signedResult]);

  // Sync subtle signing-guide glow color from the agency's accent color setting
  useEffect(() => {
    const rgb = hexToRgbTriplet(session?.agencyAccentColor);
    document.documentElement.style.setProperty("--sign-glow-rgb", rgb);
    return () => {
      document.documentElement.style.removeProperty("--sign-glow-rgb");
    };
  }, [session?.agencyAccentColor]);

  // Close contract preview modal on Escape
  useEffect(() => {
    if (!showContractModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowContractModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showContractModal]);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setLoadError("Link-ul de semnare este invalid.");
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await contractsService.fetchPublicSigningSession(token);
        if (!cancelled) {
          setSession(data);
          setActivePdfBase64(data.pdfBase64);

          const requested = Array.isArray(data.requestedFields) ? data.requestedFields : [];
          const initialVals: Record<string, string> = {};
          for (const f of requested) {
            const pre = data.prefilledFieldValues?.[f.tokenKey];
            if (pre) {
              initialVals[f.tokenKey] = pre;
            } else if (f.fieldKey === "tara") {
              initialVals[f.tokenKey] = "România";
            } else {
              initialVals[f.tokenKey] = "";
            }
          }
          setFieldValues(initialVals);
          setFieldErrors({});
          setStep(data.status === "pending" && requested.length > 0 ? 1 : 2);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || "Link-ul de semnare nu a fost găsit sau a expirat.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const requestedFields = useMemo(
    () => (Array.isArray(session?.requestedFields) ? session!.requestedFields : []),
    [session]
  );

  const hasStep1 = Boolean(session && session.status === "pending" && requestedFields.length > 0);

  const groupedRequestedFields = useMemo(() => {
    const groups: Array<{ group: string; fields: RequestedSignerField[] }> = [];
    for (const f of requestedFields) {
      let existing = groups.find((g) => g.group === f.group);
      if (!existing) {
        existing = { group: f.group, fields: [] };
        groups.push(existing);
      }
      existing.fields.push(f);
    }
    return groups;
  }, [requestedFields]);

  const redrawStoredStrokes = (canvas: HTMLCanvasElement, dpr: number) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#051D35";
    ctx.fillStyle = "#051D35";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4 * dpr;

    for (const stroke of strokesRef.current) {
      if (stroke.length === 0) continue;
      if (stroke.length === 1) {
        const x = stroke[0].nx * canvas.width;
        const y = stroke[0].ny * canvas.height;
        ctx.beginPath();
        ctx.arc(x, y, 1.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(stroke[0].nx * canvas.width, stroke[0].ny * canvas.height);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].nx * canvas.width, stroke[i].ny * canvas.height);
      }
      ctx.stroke();
    }
  };

  // Keep high-DPI HTML5 canvas resolution synced on mount and across any window/container resizes
  useEffect(() => {
    if (!session || session.status === "signed" || signedResult || step !== 2) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.max(1, Math.round(rect.width * dpr));
      const targetHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetWidth || canvas.height !== targetHeight || dprRef.current !== dpr) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        dprRef.current = dpr;
        redrawStoredStrokes(canvas, dpr);
      }
    };

    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObserver.observe(canvas);
    }
    window.addEventListener("resize", syncCanvasSize);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncCanvasSize);
    };
  }, [session, signedResult, step]);

  const handleFieldChange = (field: RequestedSignerField, value: string) => {
    setStep1ApiError(null);
    setFieldValues((prev) => {
      const next = { ...prev, [field.tokenKey]: value };
      if (field.fieldKey === "tara" && value !== "România") {
        const judetKey = `judet${field.signerIndex}`;
        if (judetKey in next) {
          next[judetKey] = "";
        }
      }
      return next;
    });
    setFieldErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      if (value.trim() && next[field.tokenKey]) {
        delete next[field.tokenKey];
        changed = true;
      }
      if (field.fieldKey === "tara" && value !== "România") {
        const judetKey = `judet${field.signerIndex}`;
        if (next[judetKey]) {
          delete next[judetKey];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const handleContinueFromStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;

    const taraKey = `tara${session.signerIndex}`;
    const hasTaraField = requestedFields.some((f) => f.tokenKey === taraKey);
    const selectedCountry = hasTaraField ? fieldValues[taraKey] || "" : "România";

    const nextErrors: Record<string, string> = {};
    let firstInvalidKey: string | null = null;

    for (const f of requestedFields) {
      // Skip fields explicitly configured as optional in the template editor
      if (f.required === false) {
        continue;
      }
      // County is optional/disabled when another country is selected
      if (f.fieldKey === "judet" && hasTaraField && selectedCountry !== "România") {
        continue;
      }
      if (!String(fieldValues[f.tokenKey] || "").trim()) {
        const isSelect =
          f.inputType === "select_doc_type" ||
          f.inputType === "select_country" ||
          f.inputType === "select_county";
        nextErrors[f.tokenKey] = isSelect
          ? `Selectează ${f.label.toLowerCase()} (câmp obligatoriu).`
          : `Completează câmpul „${f.label}” (obligatoriu).`;
        if (!firstInvalidKey) {
          firstInvalidKey = f.tokenKey;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setStep1ApiError(null);
      if (firstInvalidKey) {
        const el = fieldContainerRefs.current[firstInvalidKey];
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      return;
    }

    setFieldErrors({});
    setLoadingPreview(true);
    setStep1ApiError(null);
    try {
      const preview = await contractsService.previewPublicSigningPdf(token, fieldValues);
      setActivePdfBase64(preview.pdfBase64);
      strokesRef.current = [];
      setHasDrawnSignature(false);
      setStep(2);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setStep1ApiError(err?.message || "Eroare la actualizarea documentului.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
    const ny = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0;
    return {
      x: nx * canvas.width,
      y: ny * canvas.height,
      nx,
      ny,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.max(1, Math.round(rect.width * dpr));
      const targetHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        dprRef.current = dpr;
        redrawStoredStrokes(canvas, dpr);
      }
    }
    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = { x: pt.x, y: pt.y };
    strokesRef.current.push([{ nx: pt.nx, ny: pt.ny }]);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.2 * dprRef.current, 0, Math.PI * 2);
      ctx.fillStyle = "#051D35";
      ctx.fill();
    }
    setHasDrawnSignature(true);
    setSubmitError(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx || !lastPointRef.current) return;
    const pt = getCanvasPoint(e);
    const activeStroke = strokesRef.current[strokesRef.current.length - 1];
    if (activeStroke) {
      activeStroke.push({ nx: pt.nx, ny: pt.ny });
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = "#051D35";
    ctx.lineWidth = 2.4 * dprRef.current;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    lastPointRef.current = { x: pt.x, y: pt.y };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleClearSignature = () => {
    strokesRef.current = [];
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawnSignature(false);
  };

  const handleSubmitSignature = async () => {
    if (!acceptedTerms) {
      setSubmitError("Bifează acordul cu termenii contractului.");
      return;
    }
    if (!hasDrawnSignature || !canvasRef.current) {
      setSubmitError("Desenează semnătura în caseta de mai sus.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const signatureDataUrl = canvasRef.current.toDataURL("image/png");
      const res = await contractsService.submitPublicSignature(token, {
        acceptedTerms: true,
        signatureDataUrl,
        ...(hasStep1 ? { fieldValues } : {}),
      });
      setSignedResult(res);
      try {
        const pingPayload = {
          type: "contract-signed",
          contractCode: res.contractCode,
          contractStatus: res.contractStatus,
          at: Date.now(),
        };
        if (typeof BroadcastChannel !== "undefined") {
          const ch = new BroadcastChannel("brokr_contracts_status_sync");
          ch.postMessage(pingPayload);
          ch.close();
        }
        if (typeof localStorage !== "undefined") {
          localStorage.setItem("brokr_contract_signed_ping", JSON.stringify(pingPayload));
        }
      } catch {
        // Ignore cross-context storage restrictions
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setSubmitError(err?.message || "A apărut o eroare la salvarea semnăturii.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSignedPdf = () => {
    if (signedResult?.pdfBase64) {
      downloadPdfFromBase64(
        signedResult.pdfBase64,
        `${signedResult.contractCode}_${signedResult.templateName}_SEMNAT.pdf`
      );
      return;
    }
    if (session?.pdfBase64) {
      downloadPdfFromBase64(
        session.pdfBase64,
        `${session.contractCode}_${session.templateName}_SEMNAT.pdf`
      );
      return;
    }
    const a = document.createElement("a");
    a.href = `/api/public/contracts/sign/${encodeURIComponent(token)}/pdf`;
    a.download = `${session?.contractCode || "contract"}_SEMNAT.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const renderFieldInput = (field: RequestedSignerField, hasError: boolean) => {
    const val = fieldValues[field.tokenKey] ?? "";
    const taraKey = `tara${field.signerIndex}`;
    const hasTaraField = requestedFields.some((f) => f.tokenKey === taraKey);
    const isCountyDisabled =
      field.fieldKey === "judet" && hasTaraField && (fieldValues[taraKey] || "") !== "România";

    const selectCls = hasError ? SELECT_ERROR_CLASS : SELECT_NORMAL_CLASS;
    const inputCls = hasError ? INPUT_ERROR_CLASS : INPUT_NORMAL_CLASS;

    if (field.inputType === "select_doc_type") {
      return (
        <div className="relative">
          <select
            value={val}
            aria-invalid={hasError}
            onChange={(e) => handleFieldChange(field, e.target.value)}
            className={selectCls}
          >
            <option value="">Selectează...</option>
            {CONTACT_DOCUMENT_TYPE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <ChevronDown
            size={13}
            className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 ${
              hasError ? "text-red-400" : "text-gray-400"
            }`}
          />
        </div>
      );
    }

    if (field.inputType === "select_country") {
      return (
        <div className="relative">
          <select
            value={val}
            aria-invalid={hasError}
            onChange={(e) => handleFieldChange(field, e.target.value)}
            className={selectCls}
          >
            <option value="">Selectează...</option>
            {ALL_COUNTRIES_RO.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>
          <ChevronDown
            size={13}
            className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 ${
              hasError ? "text-red-400" : "text-gray-400"
            }`}
          />
        </div>
      );
    }

    if (field.inputType === "select_county") {
      return (
        <div className="relative">
          <select
            value={isCountyDisabled ? "" : val}
            disabled={isCountyDisabled}
            aria-invalid={hasError}
            onChange={(e) => handleFieldChange(field, e.target.value)}
            className={selectCls}
          >
            <option value="">Selectează...</option>
            {ROMANIAN_COUNTIES.map((county) => (
              <option key={county} value={county}>
                {county}
              </option>
            ))}
          </select>
          <ChevronDown
            size={13}
            className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 ${
              hasError ? "text-red-400" : "text-gray-400"
            }`}
          />
        </div>
      );
    }

    return (
      <input
        type={field.inputType}
        value={val}
        aria-invalid={hasError}
        onChange={(e) => handleFieldChange(field, e.target.value)}
        placeholder={field.placeholder || ""}
        className={inputCls}
      />
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-6 font-sans">
        <Loader2 size={24} className="animate-spin text-brand-gold mb-2.5" />
        <p className="text-[13px] sm:text-xs text-gray-500">Se încarcă documentul...</p>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl p-6 text-center shadow-xs space-y-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle size={18} />
          </div>
          <h1 className="font-title text-[16px] sm:text-[14px] font-semibold text-brand-navy">
            Link indisponibil
          </h1>
          <p className="text-[13px] sm:text-xs text-gray-500">
            {loadError || "Link-ul de semnare nu a fost găsit."}
          </p>
        </div>
      </div>
    );
  }

  const isCompleted = Boolean(signedResult) || session.status === "signed";
  const finalCode = signedResult?.contractCode || session.contractCode;
  const finalTitle = signedResult?.templateName || session.templateName;
  const finalDocType = session.documentType || "Contract";
  const finalSignedAt = signedResult?.signedAt || session.signedAt || "-";
  const finalShortHash = signedResult?.shortHash || session.shortHash || "-";
  const finalDocHash = signedResult?.documentHash || session.documentHash || "";
  const finalAgentPhone = signedResult?.agentPhone || session.agentPhone || "";
  const finalPdfBase64 = signedResult?.pdfBase64 || activePdfBase64 || session.pdfBase64;
  const agencyName = (session.agencyName || "").trim();
  const headerContractTitle = agencyName ? `${agencyName}: ${finalTitle}` : finalTitle;
  const activeSignGuide: "signature" | "terms" | "submit" | null =
    isCompleted || submitting
      ? null
      : !hasDrawnSignature
        ? "signature"
        : !acceptedTerms
          ? "terms"
          : "submit";

  const confirmWhatsAppMessage = `Am semnat contractul ${finalCode} - ${finalTitle}. Cod verificare: ${finalShortHash}`;
  const confirmWhatsAppUrl = buildWhatsAppUrl(finalAgentPhone, confirmWhatsAppMessage);

  return (
    <div className="min-h-screen w-full bg-gray-50 font-sans flex flex-col">
      {/* Top Header — centered, showing only Agency Name: Contract Name */}
      <header
        className={`h-[56px] sm:h-12 bg-white border-b border-gray-200 sticky top-0 z-30 shrink-0 transition-transform duration-200 ease-out will-change-transform ${
          isHeaderVisible ? "translate-y-0" : "-translate-y-full pointer-events-none"
        }`}
      >
        <div className="max-w-[1160px] h-full mx-auto px-4 sm:px-6 flex items-center justify-center">
          <h1
            className="font-title text-[16px] sm:text-[15px] font-semibold tracking-tight text-brand-navy leading-none truncate text-center"
            title={headerContractTitle}
          >
            {headerContractTitle}
          </h1>
        </div>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-12 space-y-4">
        {isCompleted ? (
          /* CONFIRMATION SCREEN */
          <div className="space-y-4">
            <div className={`${CARD_SHELL_CLASS} max-w-xl mx-auto`}>
              <div className={CARD_META_BAR_CLASS}>
                <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-900 leading-snug tabular-nums truncate">
                  #{finalCode}
                </span>
                <span className="font-title text-[14px] sm:text-[12px] font-normal px-2 py-0.5 leading-snug rounded border bg-emerald-50 text-emerald-800 border-emerald-200 shrink-0">
                  Semnat
                </span>
              </div>

              <div className="p-5 text-center space-y-4">
                <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={22} />
                </div>

                <div>
                  <h1 className="font-title text-[18px] sm:text-[16px] font-semibold text-brand-navy">
                    Contract semnat cu succes
                  </h1>
                  <p className="text-[14px] sm:text-[12px] text-gray-500 mt-1">{finalTitle}</p>
                </div>

                <div className="bg-gray-50/70 border border-gray-200 rounded-lg p-3.5 text-left space-y-2 text-[13px] sm:text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Contract</span>
                    <span className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy tabular-nums">
                      #{finalCode}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Semnatar</span>
                    <span className="font-medium text-gray-900">{session.signerName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Data semnării</span>
                    <span className="font-medium text-gray-900 tabular-nums">{finalSignedAt}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-gray-500">Cod verificare</span>
                    <span className="px-2 py-0.5 rounded bg-brand-gold/15 text-brand-navy border border-brand-gold/30 font-mono text-[13px] sm:text-[11px] font-semibold tabular-nums">
                      {finalShortHash}
                    </span>
                  </div>
                  {finalDocHash && (
                    <div className="pt-2 border-t border-gray-200">
                      <code className="block text-[12px] sm:text-[10px] text-gray-500 font-mono break-all">
                        SHA-256: {finalDocHash}
                      </code>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadSignedPdf}
                    className="h-[48px] sm:h-9 px-4 rounded-md bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download size={14} className="text-brand-gold" />
                    <span>Descarcă PDF</span>
                  </button>

                  <a
                    href={confirmWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-[48px] sm:h-9 px-4 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle size={14} />
                    <span>Confirmă pe WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>

            <div className={CARD_SHELL_CLASS}>
              <div className={CARD_META_BAR_CLASS}>
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                  <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                    Document semnat
                  </h2>
                </div>
                <span className="font-title text-[14px] sm:text-[12px] font-normal px-2 py-0.5 leading-snug rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0">
                  {finalDocType}
                </span>
              </div>
              <div className="p-4 sm:p-5 bg-gray-50/40">
                <ContractPdfPreview pdfBase64={finalPdfBase64} />
              </div>
            </div>
          </div>
        ) : step === 1 && hasStep1 ? (
          /* STEP 1: FILL REQUESTED PLACEHOLDER DATA — LeadCard container design */
          <form
            noValidate
            onSubmit={handleContinueFromStep1}
            className={`${CARD_SHELL_CLASS} max-w-2xl mx-auto`}
          >
            {/* Card Top Meta Bar (matches LeadCard) */}
            <div className={CARD_META_BAR_CLASS}>
              <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-900 leading-snug tabular-nums truncate">
                #{finalCode}
              </span>
              <span className="font-title text-[14px] sm:text-[12px] font-normal px-2 py-0.5 leading-snug rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0">
                {finalDocType}
              </span>
            </div>

            {/* Card Main Body */}
            <div className="p-4 sm:p-5 bg-white space-y-5">
              {/* Document Title & Subtitle (matches Lead Details section heading style) */}
              <div className="space-y-1">
                <h1 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy leading-snug">
                  {finalTitle}
                </h1>
                <p className="text-[14px] sm:text-[12px] text-gray-500 font-normal">
                  Completează datele de mai jos pentru a genera documentul spre semnare.
                </p>
              </div>

              <DashedDivider />

              {groupedRequestedFields.map((section, sIdx) => (
                <div key={section.group} className="space-y-3">
                  {sIdx > 0 && <DashedDivider />}
                  <div className={sIdx > 0 ? "pt-1" : ""}>
                    <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                      {section.group}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {section.fields.map((field) => {
                      const errorMsg = fieldErrors[field.tokenKey];
                      const taraKey = `tara${field.signerIndex}`;
                      const hasTaraField = requestedFields.some((f) => f.tokenKey === taraKey);
                      const isOptionalCounty =
                        field.fieldKey === "judet" &&
                        hasTaraField &&
                        (fieldValues[taraKey] || "") !== "România";
                      const isFieldOptional = field.required === false || isOptionalCounty;

                      return (
                        <div
                          key={field.tokenKey}
                          ref={(el) => {
                            fieldContainerRefs.current[field.tokenKey] = el;
                          }}
                        >
                          <label className={LABEL_CLASS}>
                            {field.label}
                            {!isFieldOptional ? (
                              <span className="text-red-500 ml-0.5">*</span>
                            ) : field.required === false ? (
                              <span className="text-gray-400 font-normal ml-1">(opțional)</span>
                            ) : null}
                          </label>
                          {renderFieldInput(field, Boolean(errorMsg))}
                          {errorMsg && (
                            <p
                              role="alert"
                              className="mt-1 text-[13px] sm:text-[11px] leading-snug text-red-600 flex items-start gap-1"
                            >
                              <AlertCircle size={12} className="shrink-0 mt-0.5" />
                              <span>{errorMsg}</span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {step1ApiError && (
                <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{step1ApiError}</span>
                </div>
              )}
            </div>

            {/* Card Footer Bar (matches LeadCard footer bar) */}
            <div className="px-4 py-3 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-3">
              <div className="text-[13px] sm:text-[11px] text-gray-500">
                {Object.keys(fieldErrors).length > 0 ? (
                  <span className="text-red-600 font-medium">
                    {Object.keys(fieldErrors).length === 1
                      ? "1 câmp obligatoriu necesită completare."
                      : `${Object.keys(fieldErrors).length} câmpuri obligatorii necesită completare.`}
                  </span>
                ) : (
                  <span>Câmpurile marcate cu * sunt obligatorii.</span>
                )}
              </div>

              <button
                type="submit"
                disabled={loadingPreview}
                className="h-[48px] sm:h-9 px-5 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
              >
                {loadingPreview ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-brand-gold" />
                    <span>Se generează...</span>
                  </>
                ) : (
                  <>
                    <span>Continuă</span>
                    <ArrowRight size={14} className="text-brand-gold" />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* STEP 2 (OR SINGLE-STEP WHEN ONLY SIGNATURE IS REQUESTED): PREVIEW BUTTON + SIGNATURE CARD */
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Contract Preview Button Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {hasStep1 ? (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="h-[48px] sm:h-9 px-3.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <ArrowLeft size={13} />
                  <span>Modifică datele</span>
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => setShowContractModal(true)}
                className={`${
                  hasStep1 ? "" : "w-full"
                } h-[48px] sm:h-9 px-4 rounded-md border border-gray-200 bg-white hover:border-brand-gold hover:bg-gray-50 text-brand-navy text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs`}
              >
                <Eye size={14} className="text-brand-gold" />
                <span>Vizualizează contractul</span>
              </button>
            </div>

            {/* Signature Card */}
            <div className={CARD_SHELL_CLASS}>
              <div className={CARD_META_BAR_CLASS}>
                <div className="flex items-center gap-2 min-w-0">
                  <PenTool size={13} className="text-brand-gold shrink-0" />
                  <h2 className="font-title text-[14px] sm:text-[12px] font-semibold text-brand-navy truncate">
                    Semnează în caseta de mai jos
                  </h2>
                </div>
              </div>

              <div className="p-4 sm:p-5 bg-white space-y-4">
                <div>
                  <div
                    className={`relative rounded-lg border-2 border-dashed border-gray-300 bg-white overflow-hidden focus-within:border-brand-gold transition-shadow ${
                      activeSignGuide === "signature" ? "sign-guide-pulse" : ""
                    }`}
                  >
                    <canvas
                      ref={canvasRef}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="w-full h-44 block touch-none cursor-crosshair"
                    />
                    {!hasDrawnSignature && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-[13px] sm:text-xs text-gray-300">Desenează semnătura</span>
                      </div>
                    )}
                    <div className="absolute bottom-3 left-5 right-5 border-b border-gray-200 pointer-events-none" />
                  </div>

                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={handleClearSignature}
                      className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={11} />
                      <span>Șterge</span>
                    </button>
                  </div>
                </div>

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-md bg-gray-50 border border-gray-200 cursor-pointer select-none transition-shadow ${
                    activeSignGuide === "terms" ? "sign-guide-pulse" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => {
                      setAcceptedTerms(e.target.checked);
                      setSubmitError(null);
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-brand-navy cursor-pointer shrink-0"
                  />
                  <span className="text-[13px] sm:text-xs text-gray-700 leading-snug">
                    Am citit și sunt de acord cu termenii contractului
                  </span>
                </label>

                {submitError && (
                  <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs flex items-start gap-2">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSubmitSignature}
                  disabled={submitting || !acceptedTerms || !hasDrawnSignature}
                  className={`w-full h-[48px] sm:h-9 rounded-md bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 text-white text-[13px] sm:text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    activeSignGuide === "submit" ? "sign-guide-pulse" : ""
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-brand-gold" />
                      <span>Se salvează...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} className="text-brand-gold" />
                      <span>Confirm și semnez</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Contract Preview Modal */}
      {showContractModal && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6 bg-brand-navy/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Previzualizare ${finalTitle}`}
        >
          <div
            className="absolute inset-0"
            onClick={() => setShowContractModal(false)}
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[90vh] bg-white rounded-xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-gray-50/80 border-b border-gray-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={14} className="text-brand-gold shrink-0" />
                <h2 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy truncate">
                  {finalTitle}
                </h2>
                <span className="font-title text-[14px] sm:text-[12px] font-normal text-gray-500 tabular-nums shrink-0">
                  #{finalCode}
                </span>
                <span className="hidden sm:inline-flex font-title text-[13px] sm:text-[11px] font-normal px-2 py-0.5 leading-snug rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0">
                  {finalDocType}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowContractModal(false)}
                className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                title="Închide previzualizarea"
                aria-label="Închide"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-gray-50/70 custom-scrollbar">
              <ContractPdfPreview
                pdfBase64={activePdfBase64 || session.pdfBase64}
                signatureFields={session.signatureFields}
                highlightSignerIndex={session.signerIndex}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
