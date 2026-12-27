import React from "react";
import { Globe, EyeOff, MapPin } from "lucide-react";
import {
  LOCATION_PUBLISH_MODE_OPTIONS,
  getLocationPublishModeLabel,
  normalizeLocationPublishMode,
  type LocationPublishMode,
} from "../../../utils/locationPrivacyUtils";
import type { PortalValidationIssue } from "../../../core/portals/typ_portal-provider";
import { AtmFieldValidationMessage } from "../../atoms/common/atm_field-validation-message";

export interface LocationPublishModeBoxProps {
  value?: LocationPublishMode;
  isEditing: boolean;
  disabled?: boolean;
  compact?: boolean;
  fieldId?: string;
  validationIssues?: PortalValidationIssue[];
  onChange: (next: LocationPublishMode) => void;
}

/**
 * Prominent 4-4 solid-gray dashed box placed to the right of the "Zonă" field
 * allowing agents to control how location & map pin are disclosed on external portals
 * and public shares: hidden ("none"), approximate (~260m radius, default), or exact.
 */
export const LocationPublishModeBox: React.FC<LocationPublishModeBoxProps> = React.memo(
  ({
    value,
    isEditing,
    disabled = false,
    compact = false,
    fieldId = "prop-field-locationPublishMode",
    validationIssues,
    onChange,
  }) => {
    const mode = normalizeLocationPublishMode(value);
    const labelText = getLocationPublishModeLabel(mode);

    const ModeIcon = mode === "none" ? EyeOff : mode === "exact" ? MapPin : Globe;
    const iconColorClass =
      mode === "none"
        ? "text-gray-500"
        : mode === "exact"
          ? "text-brand-gold"
          : "text-brand-navy";

    return (
      <div
        id={fieldId}
        className={`relative rounded-lg bg-gray-50/80 scroll-mt-28 transition-colors ${
          compact ? "px-2.5 py-2" : "px-3 py-2.5"
        }`}
      >
        {/* Crisp 4px-4px solid gray dashed border rendered via pixel-space SVG */}
        <div className="pointer-events-none absolute inset-[1px]" aria-hidden="true">
          <svg className="w-full h-full overflow-visible">
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              rx="7"
              ry="7"
              fill="none"
              stroke="#6B7280"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          </svg>
        </div>

        <label
          className={`flex items-center gap-1.5 font-semibold text-brand-navy select-none ${
            compact ? "text-[13px] sm:text-[11px] leading-4 mb-1" : "text-[14px] sm:text-[12px] leading-4 mb-1.5"
          }`}
        >
          <ModeIcon size={12} className={`shrink-0 ${iconColorClass}`} />
          <span className="truncate">Publicare localizare</span>
        </label>

        {isEditing ? (
          <select
            value={mode}
            disabled={disabled}
            onChange={(e) => onChange(normalizeLocationPublishMode(e.target.value))}
            className={`w-full px-2.5 text-[13px] sm:text-xs font-medium text-brand-navy bg-white border border-gray-300 rounded-md focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold cursor-pointer disabled:opacity-60 ${
              compact ? "h-8" : "h-[48px] sm:h-9"
            }`}
          >
            {LOCATION_PUBLISH_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : (
          <div className="min-h-[44px] sm:min-h-8 py-1.5 px-2.5 rounded-md bg-white border border-gray-200/90 text-[14px] sm:text-[12px] leading-[18px] font-medium text-brand-navy flex items-center">
            {labelText}
          </div>
        )}

        <AtmFieldValidationMessage issues={validationIssues} />
      </div>
    );
  }
);
LocationPublishModeBox.displayName = "LocationPublishModeBox";
