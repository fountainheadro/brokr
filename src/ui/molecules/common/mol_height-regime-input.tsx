import React, { useMemo } from "react";
import {
  DEFAULT_HEIGHT_REGIME_PARTS,
  formatHeightRegime,
  parseHeightRegime,
  type HeightRegimeParts,
} from "../../../core/geo/utl_height-regime";

export interface MolHeightRegimeInputProps {
  value: string;
  onChange: (formattedValue: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

const SUBSOL_OPTIONS = Array.from({ length: 10 }, (_, i) => i); // 0..9
const ETAJE_OPTIONS = Array.from({ length: 26 }, (_, i) => i); // 0..25
const RETRASE_OPTIONS = Array.from({ length: 10 }, (_, i) => i); // 0..9

/**
 * Structured Romanian building height-regime editor producing canonical `S4+D+P+10E+2Er+2M` strings:
 * - S: small numeric selector (0–9, default 0)
 * - D: checkbox (Demisol)
 * - P: checkbox (Parter — always checked & disabled)
 * - E: numeric selector (0–25, default 0)
 * - Er: numeric selector (0–9, default 0, Etaje retrase)
 * - M: checkbox (Mansardă)
 */
export const MolHeightRegimeInput: React.FC<MolHeightRegimeInputProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  const parts: HeightRegimeParts = useMemo(() => {
    const parsed = parseHeightRegime(value);
    return parsed || DEFAULT_HEIGHT_REGIME_PARTS;
  }, [value]);

  const previewText = useMemo(() => {
    if (!String(value || "").trim()) return "P";
    return formatHeightRegime(parts);
  }, [value, parts]);

  const updateParts = (patch: Partial<HeightRegimeParts>) => {
    const next: HeightRegimeParts = {
      ...parts,
      ...patch,
      parter: true,
    };
    if (!next.mansarda) {
      delete next.mansardaCount;
    }
    onChange(formatHeightRegime(next));
  };

  const selectClass = compact
    ? "h-7 px-1 rounded border border-gray-300 bg-white text-[12px] sm:text-[11px] font-medium text-gray-800 focus:outline-none focus:border-brand-navy disabled:bg-gray-100 disabled:text-gray-400 cursor-pointer"
    : "h-8 px-1.5 rounded-md border border-gray-300 bg-white text-[12px] sm:text-[11px] font-medium text-gray-800 focus:outline-none focus:border-brand-navy disabled:bg-gray-100 disabled:text-gray-400 cursor-pointer";

  const chipClass = compact
    ? "inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50/80 text-[12px] sm:text-[11px] text-gray-700"
    : "inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-gray-200 bg-gray-50/80 text-[12px] sm:text-[11px] text-gray-700";

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* S (Subsol 0-9) */}
        <label className={chipClass} title="Subsol (0–9)">
          <span className="font-semibold text-gray-600">S</span>
          <select
            aria-label="Subsol (S)"
            value={parts.subsol}
            disabled={disabled}
            onChange={(e) => updateParts({ subsol: Number(e.target.value) })}
            className={selectClass}
          >
            {SUBSOL_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        {/* D (Demisol checkbox) */}
        <label
          className={`${chipClass} select-none ${disabled ? "opacity-60" : "cursor-pointer"}`}
          title="Demisol (D)"
        >
          <input
            type="checkbox"
            checked={parts.demisol}
            disabled={disabled}
            onChange={(e) => updateParts({ demisol: e.target.checked })}
            className="w-3.5 h-3.5 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
          />
          <span className="font-semibold text-gray-700">D</span>
        </label>

        {/* P (Parter checkbox - always selected and disabled) */}
        <label
          className={`${chipClass} select-none bg-gray-100/90 text-gray-500 cursor-not-allowed`}
          title="Parter (P) — inclus implicit"
        >
          <input
            type="checkbox"
            checked={true}
            disabled={true}
            readOnly
            className="w-3.5 h-3.5 rounded border-gray-300 text-brand-navy opacity-70 cursor-not-allowed"
          />
          <span className="font-semibold text-gray-500">P</span>
        </label>

        {/* E (Etaje 0-25) */}
        <label className={chipClass} title="Etaje (0–25)">
          <span className="font-semibold text-gray-600">E</span>
          <select
            aria-label="Etaje (E)"
            value={parts.etaje}
            disabled={disabled}
            onChange={(e) => updateParts({ etaje: Number(e.target.value) })}
            className={selectClass}
          >
            {ETAJE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        {/* Er (Etaje retrase 0-9) */}
        <label className={chipClass} title="Etaje retrase (0–9)">
          <span className="font-semibold text-gray-600">Er</span>
          <select
            aria-label="Etaje retrase (Er)"
            value={parts.etajeRetrase}
            disabled={disabled}
            onChange={(e) => updateParts({ etajeRetrase: Number(e.target.value) })}
            className={selectClass}
          >
            {RETRASE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        {/* M (Mansarda checkbox) */}
        <label
          className={`${chipClass} select-none ${disabled ? "opacity-60" : "cursor-pointer"}`}
          title="Mansardă (M)"
        >
          <input
            type="checkbox"
            checked={parts.mansarda}
            disabled={disabled}
            onChange={(e) =>
              updateParts({
                mansarda: e.target.checked,
                mansardaCount: e.target.checked ? (parts.mansardaCount ?? 1) : undefined,
              })
            }
            className="w-3.5 h-3.5 rounded border-gray-300 text-brand-navy focus:ring-brand-navy"
          />
          <span className="font-semibold text-gray-700">M</span>
        </label>

        {/* Canonical preview */}
        <span className="inline-flex items-center px-2 py-0.5 rounded bg-brand-navy/5 border border-brand-navy/15 text-[11px] font-semibold text-brand-navy tabular-nums">
          {previewText}
        </span>
      </div>
    </div>
  );
};
