import React, { useState } from "react";
import {
  Briefcase,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Eye,
  Phone,
  RotateCcw,
  Send,
  User,
  XCircle,
} from "lucide-react";
import {
  MATCHING_ROUNDS,
  type MatchingAttributeEvaluation,
  type MatchingRound,
  type MatchingWorkflowStatus,
  type MatchingWorkspaceMatchItem,
} from "../../../core/matching/typ_matching";
import {
  formatMatchingScorePercent,
  getMatchingScoreBand,
} from "../../../core/matching/cfg_matching-score-colors";
import {
  buildTelHref,
  buildWhatsAppBusinessHref,
} from "../../../utils/leadPresentationUtils";
import { AtmButton } from "../../atoms/common/atm_button";

export interface MatchingContactClickPayload {
  contactId?: string;
  name?: string;
  phone?: string;
  recordId: string;
  recordCode?: string;
  role: "cerere" | "property";
}

export interface MolMatchingResultCardProps {
  match: MatchingWorkspaceMatchItem;
  isUpdating: boolean;
  onChangeStatus: (match: MatchingWorkspaceMatchItem, nextStatus: MatchingWorkflowStatus) => void;
  onInspectEvaluation: (match: MatchingWorkspaceMatchItem) => void;
  onOpenRecord?: (recordId: string) => void;
  onOpenContact?: (payload: MatchingContactClickPayload) => void;
  onOpenAgent?: (agentName: string, fallbackRecordId?: string, agentId?: string) => void;
}

const WhatsAppMiniIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    <path d="M9.75 8.5h2.6a1.75 1.75 0 0 1 0 3.5h-2.6V8.5z" />
    <path d="M9.75 12h3a1.75 1.75 0 0 1 0 3.5h-3V12z" />
  </svg>
);

function formatScore(score: number | null): string {
  return formatMatchingScorePercent(score);
}

function getScoreToneClass(score: number | null): string {
  return getMatchingScoreBand(score).textClass;
}

function getScoreBadgeClass(score: number | null): string {
  return getMatchingScoreBand(score).badgeClass;
}

function getScoreBarClass(score: number | null): string {
  return getMatchingScoreBand(score).barClass;
}

function isSafeImageSrc(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  return /^https?:\/\//i.test(trimmed);
}

function cleanCallablePhone(raw?: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "nespecificat" || lower === "n/a" || lower === "-") return "";
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9 ? trimmed : "";
}

function cleanDisplayLabel(label: string): string {
  return String(label || "")
    .replace(/\s*\(mp\)\s*$/i, "")
    .trim();
}

function formatNumberWithUnit(
  num: number,
  attrId: string,
  useThousandsSeparator: boolean
): string {
  const base = useThousandsSeparator ? num.toLocaleString("ro-RO") : String(num);
  if (attrId.endsWith("_pret_maxim")) return `${base} €`;
  if (attrId.endsWith("_suprafata_utila") || attrId.endsWith("_suprafata_construita")) {
    return `${base} mp`;
  }
  if (attrId.endsWith("_durata_minima")) {
    return `${base} ${num === 1 ? "lună" : "luni"}`;
  }
  if ((attrId.endsWith("_avans") || attrId.endsWith("_garantie")) && num >= 50) {
    return `${base} €`;
  }
  return base;
}

function formatMatchedAttributeValue(
  attr: MatchingAttributeEvaluation,
  side: "cerere" | "property"
): string {
  const value = side === "cerere" ? attr.cerereValue : attr.propertyValue;
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Da" : "Nu";

  const attrId = attr.attributeId || "";
  const isYear = attrId.endsWith("_an_constructie");
  const useThousands = !isYear;

  if (typeof value === "number") {
    const formatted = formatNumberWithUnit(value, attrId, useThousands);
    if (side === "cerere") {
      if (attrId.endsWith("_pret_maxim") || attrId.endsWith("_etaje_bloc")) {
        return `max. ${formatted}`;
      }
      if (attrId.endsWith("_locuri_parcare") && value > 0) {
        return `min. ${formatted}`;
      }
    }
    return formatted;
  }

  if (typeof value === "string") return value;

  if (Array.isArray(value)) {
    const clean = value.map((item) => String(item).trim()).filter(Boolean);
    return clean.length > 0 ? clean.join(", ") : "—";
  }

  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    if ("min" in rec || "max" in rec) {
      const minVal = typeof rec.min === "number" ? rec.min : null;
      const maxVal = typeof rec.max === "number" ? rec.max : null;
      if (minVal !== null && maxVal !== null) {
        const minBase = useThousands ? minVal.toLocaleString("ro-RO") : String(minVal);
        const maxFormatted = formatNumberWithUnit(maxVal, attrId, useThousands);
        return `${minBase} – ${maxFormatted}`;
      }
      if (minVal !== null) {
        return `min. ${formatNumberWithUnit(minVal, attrId, useThousands)}`;
      }
      if (maxVal !== null) {
        return `max. ${formatNumberWithUnit(maxVal, attrId, useThousands)}`;
      }
      return "—";
    }
    if ("accepted" in rec || "excluded" in rec) {
      const accepted = Array.isArray(rec.accepted) ? rec.accepted.filter(Boolean) : [];
      const excluded = Array.isArray(rec.excluded) ? rec.excluded.filter(Boolean) : [];
      const parts: string[] = [];
      if (accepted.length > 0) parts.push(`Acceptă: ${accepted.join(", ")}`);
      if (excluded.length > 0) parts.push(`Exclude: ${excluded.join(", ")}`);
      return parts.length > 0 ? parts.join(" · ") : "—";
    }
  }

  return String(value);
}

/**
 * CRM-native 3-column symmetric result card for an eligible Matching pair (Cerere ↔ % ↔ Proprietate).
 * Mirrors Cereri/Proprietăți LeadCard spacing, typography (10px/11px/12px), and footer structure,
 * keeping the exact same 3-column layout across desktop and mobile while adapting to viewport width.
 */
export const MolMatchingResultCard: React.FC<MolMatchingResultCardProps> = React.memo(
  ({
    match,
    isUpdating,
    onChangeStatus,
    onInspectEvaluation,
    onOpenRecord,
    onOpenContact,
    onOpenAgent,
  }) => {
    const [imageError, setImageError] = useState(false);
    const { property, cerere, evaluation, workflowStatus } = match;

    const hasThumb = Boolean(
      property.coverThumbUrl && isSafeImageSrc(property.coverThumbUrl) && !imageError
    );

    const cerereCodeClean = (cerere.code || "").replace(/^#+/, "");
    const propertyCodeClean = (property.code || "").replace(/^#+/, "");

    const cererePhone = cleanCallablePhone(cerere.clientPhone);
    const cerereTelHref = cererePhone ? buildTelHref(cererePhone) : "";
    const cerereWaHref = cererePhone ? buildWhatsAppBusinessHref(cererePhone) : "";

    const propPhone = cleanCallablePhone(property.ownerPhone);
    const propTelHref = propPhone ? buildTelHref(propPhone) : "";
    const propWaHref = propPhone ? buildWhatsAppBusinessHref(propPhone) : "";

    const overallPctClamped =
      evaluation.overallScore !== null && Number.isFinite(evaluation.overallScore)
        ? Math.max(0, Math.min(100, evaluation.overallScore))
        : 0;

    const activeRounds: MatchingRound[] = [];
    const emptyRounds: MatchingRound[] = [];
    for (const round of MATCHING_ROUNDS) {
      const roundEval = evaluation.rounds[round];
      if (roundEval && roundEval.filledCount > 0) {
        activeRounds.push(round);
      } else {
        emptyRounds.push(round);
      }
    }

    const cerereContactLabel =
      cerere.clientName && cerere.clientName !== "Client nespecificat" ? cerere.clientName : "";
    const propertyOwnerLabel =
      property.ownerName && property.ownerName !== "Proprietar" && property.ownerName !== "Nespecificat"
        ? property.ownerName
        : property.ownerName === "Proprietar"
          ? "Proprietar"
          : "";

    const colGridClass =
      "grid grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_128px_minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_152px_minmax(0,1fr)]";

    return (
      <article className="bg-white rounded-xl border border-gray-200 hover:border-[#BE9662]/50 hover:shadow-md hover:-translate-y-[1px] transition-all duration-150 overflow-hidden shadow-xs">
        {/* Top Meta Bar (same compact padding & badge grammar as Cereri/Property LeadCard) */}
        <div className={`${colGridClass} items-stretch bg-gray-50/70 border-b border-gray-100`}>
          {/* Left Meta: type badge on outer left, Cerere ID next to center spine (symmetric with Property) */}
          <div className="px-2.5 sm:px-4 py-2 flex items-center justify-end sm:justify-between gap-1.5 min-w-0">
            <span className="table-id-badge shrink-0 hidden sm:inline-flex">Cerere</span>
            <button
              type="button"
              onClick={() => onOpenRecord?.(cerere.id)}
              disabled={!onOpenRecord}
              className="table-id-badge-interactive cursor-pointer disabled:cursor-default min-w-0"
              title="Deschide fișa cererii"
            >
              <ClipboardList size={11} className="text-gray-400 shrink-0" />
              <span className="truncate">{cerereCodeClean || "Cerere"}</span>
            </button>
          </div>

          {/* Middle Meta: Spine header */}
          <div className="flex items-center justify-center px-1.5 sm:px-2 py-2 border-x border-gray-100 bg-gray-50/90">
            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-500 truncate">
              Potrivire
            </span>
          </div>

          {/* Right Meta: Property ID + badge */}
          <div className="px-2.5 sm:px-4 py-2 flex items-center justify-between gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpenRecord?.(property.id)}
              disabled={!onOpenRecord}
              className="table-id-badge-interactive cursor-pointer disabled:cursor-default min-w-0"
              title="Deschide fișa proprietății"
            >
              <Building2 size={11} className="text-gray-400 shrink-0" />
              <span className="truncate">{propertyCodeClean || "Proprietate"}</span>
            </button>
            <span className="table-id-badge shrink-0 hidden sm:inline-flex">Proprietate</span>
          </div>
        </div>

        {/* Identity Row: Cerere Details | General Percentage Spine | Property Details */}
        <div className={`${colGridClass} grid-rows-[auto_auto_auto] bg-white`}>
          {/* Left Row 1: Cerere Title (right-aligned for symmetry with Property side) */}
          <div className="col-start-1 row-start-1 px-2.5 sm:px-4 pt-3 pb-1.5 min-w-0 flex items-start justify-end">
            <button
              type="button"
              onClick={() => onOpenRecord?.(cerere.id)}
              disabled={!onOpenRecord}
              className="block w-full font-title text-[12px] font-semibold text-gray-900 hover:text-[#051D35] transition-colors leading-snug text-right cursor-pointer disabled:cursor-default"
              title={cerere.title}
            >
              <span className="line-clamp-2 overflow-hidden text-ellipsis break-words">
                {cerere.title}
              </span>
            </button>
          </div>

          {/* Left Row 2: Contact name (right-aligned, text first + icon second, opens Contact details) */}
          <div className="col-start-1 row-start-2 px-2.5 sm:px-4 pb-1.5 min-w-0 flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                if (onOpenContact && (cerereContactLabel || cerere.clientPhone || cerere.contactId)) {
                  onOpenContact({
                    contactId: cerere.contactId,
                    name: cerereContactLabel || cerere.clientName,
                    phone: cerere.clientPhone,
                    recordId: cerere.id,
                    recordCode: cerere.code,
                    role: "cerere",
                  });
                } else {
                  onOpenRecord?.(cerere.id);
                }
              }}
              disabled={!onOpenContact && !onOpenRecord}
              title={cerereContactLabel ? `Contact: ${cerereContactLabel}` : "Contact"}
              className="flex items-center justify-end gap-1.5 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-right cursor-pointer disabled:cursor-default leading-snug w-fit"
            >
              <span className={`truncate ${cerereContactLabel ? "" : "text-gray-400"}`}>
                {cerereContactLabel || "-"}
              </span>
              <User size={11} className="text-[#BE9662] shrink-0" />
            </button>
          </div>

          {/* Left Row 3: Agent name (right-aligned, text first + icon second, hoverable & clickable like Contact) */}
          <div className="col-start-1 row-start-3 px-2.5 sm:px-4 pb-3 min-w-0 flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                if ((cerere.agentName || cerere.agentId) && onOpenAgent) {
                  onOpenAgent(cerere.agentName || "", cerere.id, cerere.agentId);
                } else {
                  onOpenRecord?.(cerere.id);
                }
              }}
              disabled={!onOpenRecord && !((cerere.agentName || cerere.agentId) && onOpenAgent)}
              className="flex items-center justify-end gap-1.5 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-right cursor-pointer disabled:cursor-default leading-snug w-fit"
              title={cerere.agentName ? `Agent: ${cerere.agentName}` : "Agent"}
            >
              <span className={`truncate ${cerere.agentName ? "" : "text-gray-400"}`}>
                {cerere.agentName || "-"}
              </span>
              <Briefcase size={11} className="text-[#BE9662] shrink-0" />
            </button>
          </div>

          {/* Middle: General Matching Percentage Spine (spans all 3 identity rows) */}
          <div className="col-start-2 row-start-1 row-span-3 px-1.5 sm:px-2.5 py-3 flex flex-col items-center justify-center gap-1.5 border-x border-gray-100 bg-gray-50/40 text-center min-w-0">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11.5px] font-semibold tracking-tight tabular-nums leading-snug ${getScoreBadgeClass(
                evaluation.overallScore
              )}`}
            >
              {formatScore(evaluation.overallScore)}
            </span>
            <div
              className="w-10 sm:w-14 h-1 rounded-full bg-gray-200 overflow-hidden"
              aria-hidden="true"
            >
              <div
                className={`h-full rounded-full transition-all ${getScoreBarClass(
                  evaluation.overallScore
                )}`}
                style={{ width: `${overallPctClamped}%` }}
              />
            </div>
            <span className="text-[10px] text-gray-500 tabular-nums leading-tight truncate max-w-full">
              {evaluation.totalMatchedAttributes}/{evaluation.totalFilledAttributes} atr.
            </span>
          </div>

          {/* Right: Property Identity (subgrid aligns Title, Owner, and Agent row-for-row with Cerere) */}
          <div className="col-start-3 row-start-1 row-span-3 grid grid-rows-subgrid grid-cols-[minmax(0,1fr)_auto] gap-x-2 sm:gap-x-3 px-2.5 sm:px-4 min-w-0">
            {/* Right Row 1: Property Title */}
            <div className="col-start-1 row-start-1 pt-3 pb-1.5 min-w-0 flex items-start">
              <button
                type="button"
                onClick={() => onOpenRecord?.(property.id)}
                disabled={!onOpenRecord}
                className="block w-full font-title text-[12px] font-semibold text-gray-900 hover:text-[#051D35] transition-colors leading-snug text-left cursor-pointer disabled:cursor-default"
                title={property.title}
              >
                <span className="line-clamp-2 overflow-hidden text-ellipsis break-words">
                  {property.title}
                </span>
              </button>
            </div>

            {/* Right Row 2: Owner / Contact name (opens Contact details) */}
            <div className="col-start-1 row-start-2 pb-1.5 min-w-0 flex items-center">
              <button
                type="button"
                onClick={() => {
                  if (
                    onOpenContact &&
                    (propertyOwnerLabel || property.ownerPhone || property.contactId)
                  ) {
                    onOpenContact({
                      contactId: property.contactId,
                      name: propertyOwnerLabel || property.ownerName,
                      phone: property.ownerPhone,
                      recordId: property.id,
                      recordCode: property.code,
                      role: "property",
                    });
                  } else {
                    onOpenRecord?.(property.id);
                  }
                }}
                disabled={!onOpenContact && !onOpenRecord}
                title={propertyOwnerLabel ? `Proprietar: ${propertyOwnerLabel}` : "Proprietar"}
                className="flex items-center gap-1.5 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer disabled:cursor-default leading-snug w-fit"
              >
                <User size={11} className="text-[#BE9662] shrink-0" />
                <span className={`truncate ${propertyOwnerLabel ? "" : "text-gray-400"}`}>
                  {propertyOwnerLabel || "-"}
                </span>
              </button>
            </div>

            {/* Right Row 3: Agent name (hoverable & clickable like Owner / Contact) */}
            <div className="col-start-1 row-start-3 pb-3 min-w-0 flex items-center">
              <button
                type="button"
                onClick={() => {
                  if ((property.agentName || property.agentId) && onOpenAgent) {
                    onOpenAgent(property.agentName || "", property.id, property.agentId);
                  } else {
                    onOpenRecord?.(property.id);
                  }
                }}
                disabled={!onOpenRecord && !((property.agentName || property.agentId) && onOpenAgent)}
                className="flex items-center gap-1.5 text-[11px] text-gray-700 hover:text-[#051D35] hover:underline font-normal min-w-0 max-w-full text-left cursor-pointer disabled:cursor-default leading-snug w-fit"
                title={property.agentName ? `Agent: ${property.agentName}` : "Agent"}
              >
                <Briefcase size={11} className="text-[#BE9662] shrink-0" />
                <span className={`truncate ${property.agentName ? "" : "text-gray-400"}`}>
                  {property.agentName || "-"}
                </span>
              </button>
            </div>

            {/* Right Thumbnail (spans Title + Owner + Agent rows cleanly) */}
            <div className="col-start-2 row-start-1 row-span-3 py-3 flex items-stretch">
              <button
                type="button"
                onClick={() => onOpenRecord?.(property.id)}
                disabled={!onOpenRecord}
                className="w-12 sm:w-20 md:w-24 min-h-[56px] relative rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center shadow-2xs cursor-pointer disabled:cursor-default focus:outline-none focus:ring-2 focus:ring-[#BE9662]/40"
                title="Deschide fișa proprietății"
              >
                {hasThumb ? (
                  <img
                    src={property.coverThumbUrl}
                    alt={property.title || property.code}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <Building2 size={16} className="text-[#BE9662]" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* 4px Dashed Divider (signature LeadCard separator) */}
        <div
          className="h-px w-full bg-[repeating-linear-gradient(to_right,#e5e7eb_0px,#e5e7eb_4px,transparent_4px,transparent_8px)]"
          aria-hidden="true"
        />

        {/* Round-by-Round Comparison Table (shared center labels, 1 matched pair per row, inline mismatch hint) */}
        <div className="divide-y divide-gray-200/80">
          {activeRounds.map((round) => {
            const roundEval = evaluation.rounds[round];
            const matchedAttrs = (roundEval?.attributeDetails || []).filter(
              (attr) => attr.outcome === "matched"
            );
            const mismatchedAttrs = (roundEval?.attributeDetails || []).filter(
              (attr) => attr.outcome === "mismatched"
            );
            const roundScore = roundEval?.score ?? null;
            const mismatchedTooltip = mismatchedAttrs
              .map(
                (attr) =>
                  `${cleanDisplayLabel(attr.attributeLabel)}: ${formatMatchedAttributeValue(
                    attr,
                    "cerere"
                  )} vs ${formatMatchedAttributeValue(attr, "property")}`
              )
              .join(" • ");

            return (
              <div key={round}>
                {/* Slim Round Header Band */}
                <div
                  className="px-2.5 sm:px-4 py-1 bg-gray-50/70 border-b border-gray-100 flex items-center justify-center gap-1.5 text-[10px] leading-tight"
                  title={`Runda ${round}: ${roundEval.matchedCount}/${roundEval.filledCount} atribute potrivite`}
                >
                  <span className="font-semibold uppercase tracking-wide text-gray-500">
                    Runda {round}
                  </span>
                  <span className="text-gray-300" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${getScoreToneClass(
                      roundScore
                    )}`}
                  >
                    {formatScore(roundScore)}
                  </span>
                  <span className="text-gray-400 tabular-nums">
                    ({roundEval.matchedCount}/{roundEval.filledCount})
                  </span>
                </div>

                {/* Matched Attribute Rows: Cerere Value | Shared Attribute Label | Property Value */}
                {matchedAttrs.length > 0 ? (
                  <div className="divide-y divide-gray-100/80">
                    {matchedAttrs.map((attr) => {
                      const label = cleanDisplayLabel(attr.attributeLabel);
                      const cerereVal = formatMatchedAttributeValue(attr, "cerere");
                      const propertyVal = formatMatchedAttributeValue(attr, "property");
                      return (
                        <div
                          key={attr.attributeId}
                          className={`${colGridClass} items-center hover:bg-gray-50/80 transition-colors`}
                        >
                          <div
                            title={`${label}: ${cerereVal}`}
                            className="px-2.5 sm:px-4 py-1.5 text-[11px] leading-snug font-medium text-[#051D35] tabular-nums text-right truncate min-w-0"
                          >
                            {cerereVal}
                          </div>

                          <div
                            title={label}
                            className="px-1.5 sm:px-2 py-1.5 border-x border-gray-100 bg-gray-50/40 text-center text-[10px] font-medium text-gray-500 leading-snug truncate min-w-0"
                          >
                            {label}
                          </div>

                          <div
                            title={`${label}: ${propertyVal}`}
                            className="px-2.5 sm:px-4 py-1.5 text-[11px] leading-snug font-medium text-[#051D35] tabular-nums text-left truncate min-w-0"
                          >
                            {propertyVal}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  mismatchedAttrs.length === 0 && (
                    <div className="px-2.5 sm:px-4 py-1.5 text-[11px] leading-snug text-gray-400 italic text-center">
                      —
                    </div>
                  )
                )}

                {/* Inline Mismatch Summary (answers why round score < 100% without opening modal) */}
                {mismatchedAttrs.length > 0 && (
                  <div
                    className="px-2.5 sm:px-4 py-1 bg-amber-50/40 border-t border-amber-100/80 flex items-center justify-center gap-1 text-[10px] text-amber-800/90 leading-snug min-w-0"
                    title={mismatchedTooltip}
                  >
                    <span className="font-medium shrink-0">
                      Nepotrivite ({mismatchedAttrs.length}):
                    </span>
                    <span className="truncate">
                      {mismatchedAttrs
                        .map((attr) => cleanDisplayLabel(attr.attributeLabel))
                        .join(", ")}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {emptyRounds.length > 0 && (
            <div className="px-2.5 sm:px-4 py-1.5 bg-gray-50/30 text-[10px] text-gray-400 text-center leading-tight">
              {emptyRounds.length === 1
                ? `Runda ${emptyRounds[0]}: fără criterii completate în cerere`
                : `Rundele ${emptyRounds.join(", ")}: fără criterii completate în cerere`}
            </div>
          )}
        </div>

        {/* Workflow Action Buttons inside card body (regular form button size) */}
        <div className="px-2.5 sm:px-4 py-3 bg-white border-t border-gray-100 flex flex-wrap items-center justify-center gap-2 select-none">
          <AtmButton
            type="button"
            variant="secondary"
            size="md"
            onClick={() => onInspectEvaluation(match)}
            leftIcon={<Eye size={14} />}
            title="Vezi detaliile complete ale evaluării pe runde și atribute"
            aria-label="Detalii evaluare"
          >
            Detalii
          </AtmButton>

          {workflowStatus !== "Propuse" && (
            <AtmButton
              type="button"
              variant="primary"
              size="md"
              disabled={isUpdating}
              onClick={() => onChangeStatus(match, "Propuse")}
              leftIcon={<Send size={13} />}
              title="Marchează potrivirea ca Propuse"
            >
              Propune
            </AtmButton>
          )}

          {workflowStatus !== "Vizionare" && (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onChangeStatus(match, "Vizionare")}
              className="h-8 px-3.5 rounded-md border border-emerald-200 bg-emerald-50/80 text-emerald-800 text-xs font-semibold hover:bg-emerald-100/80 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-200"
              title="Programează vizionare"
              aria-label="Vizionare"
            >
              <CalendarCheck size={14} className="shrink-0" />
              <span>Vizionare</span>
            </button>
          )}

          {workflowStatus !== "Respinse" ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onChangeStatus(match, "Respinse")}
              className="h-8 px-3.5 rounded-md border border-gray-200 bg-white text-gray-600 text-xs font-semibold hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50/80 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-2xs focus:outline-none focus:ring-2 focus:ring-rose-200"
              title="Mută la Respinse"
              aria-label="Respinge"
            >
              <XCircle size={14} className="shrink-0" />
              <span>Respinge</span>
            </button>
          ) : (
            <AtmButton
              type="button"
              variant="secondary"
              size="md"
              disabled={isUpdating}
              onClick={() => onChangeStatus(match, "Noi")}
              leftIcon={<RotateCcw size={13} />}
              title="Readuce potrivirea în tab-ul Noi"
            >
              La Noi
            </AtmButton>
          )}

          {workflowStatus === "Propuse" && (
            <span className="sr-only">
              <CheckCircle2 size={12} /> Status curent: Propuse
            </span>
          )}
        </div>

        {/* Separate Footer Bar (Left Cerere Quick Actions & Right Property Quick Actions) */}
        <div className="px-2.5 sm:px-4 py-2 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-2 text-[11px] select-none">
          {/* Left: Cerere Contact Quick Actions */}
          <div className="flex items-center gap-0.5 sm:gap-1">
            {cerereTelHref ? (
              <a
                href={cerereTelHref}
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`Apelează contact cerere (${cererePhone})`}
                aria-label={`Apelează contact cerere (${cererePhone})`}
              >
                <Phone size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr de telefon contact"
                aria-label="Fără număr de telefon contact"
              >
                <Phone size={13} />
              </button>
            )}

            {cerereWaHref ? (
              <a
                href={cerereWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`WhatsApp contact cerere (${cererePhone})`}
                aria-label={`WhatsApp contact cerere (${cererePhone})`}
              >
                <WhatsAppMiniIcon size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr WhatsApp contact"
                aria-label="Fără număr WhatsApp contact"
              >
                <WhatsAppMiniIcon size={13} />
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenRecord?.(cerere.id)}
              disabled={!onOpenRecord}
              className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Deschide fișa cererii"
              aria-label="Deschide fișa cererii"
            >
              <ExternalLink size={13} />
            </button>
          </div>

          {/* Right: Property Owner Quick Actions */}
          <div className="flex items-center justify-end gap-0.5 sm:gap-1">
            {propTelHref ? (
              <a
                href={propTelHref}
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`Apelează proprietar (${propPhone})`}
                aria-label={`Apelează proprietar (${propPhone})`}
              >
                <Phone size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr de telefon proprietar"
                aria-label="Fără număr de telefon proprietar"
              >
                <Phone size={13} />
              </button>
            )}

            {propWaHref ? (
              <a
                href={propWaHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 transition-colors cursor-pointer"
                title={`WhatsApp proprietar (${propPhone})`}
                aria-label={`WhatsApp proprietar (${propPhone})`}
              >
                <WhatsAppMiniIcon size={13} />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="h-6 w-6 rounded-md flex items-center justify-center text-gray-300 cursor-not-allowed"
                title="Fără număr WhatsApp proprietar"
                aria-label="Fără număr WhatsApp proprietar"
              >
                <WhatsAppMiniIcon size={13} />
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenRecord?.(property.id)}
              disabled={!onOpenRecord}
              className="h-6 w-6 rounded-md flex items-center justify-center text-gray-600 hover:text-[#051D35] hover:bg-gray-200/60 disabled:text-gray-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Deschide fișa proprietății"
              aria-label="Deschide fișa proprietății"
            >
              <ExternalLink size={13} />
            </button>
          </div>
        </div>
      </article>
    );
  }
);

MolMatchingResultCard.displayName = "MolMatchingResultCard";
