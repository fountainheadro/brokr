import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { Lead } from "../../../services/leadsService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import type { GeoSeismicBuildingItem, GeoSeismicRiskCategory } from "../../../core/geo/typ_h3-grid";
import { formatHeightRegimeDisplay } from "../../../core/geo/utl_height-regime";
import {
  extractPropertyAddressParts,
  hasStreetAndNumberAddress,
  lookupPropertySeismicMatch,
} from "../../../utils/mapEditorPropertyAutofill";

export interface OrgPropertySeismicRiskBannerProps {
  lead: Lead;
  syncedCriteria: PropertyCriteriaFormState;
}

type SupportedSeismicBannerClass = "RsI" | "RsII" | "RsIII" | "RsIV";

interface SeismicBannerCopyConfig {
  title: string;
  paragraphs: string[];
  containerClass: string;
  iconBoxClass: string;
  titleClass: string;
  bodyClass: string;
  metaDividerClass: string;
  metaTextClass: string;
  icon: "danger" | "warning" | "safe";
}

const SEISMIC_BANNER_CONFIG: Record<SupportedSeismicBannerClass, SeismicBannerCopyConfig> = {
  RsI: {
    title: "Clasa de risc seismic RsI",
    paragraphs: [
      "În această categorie intră clădirile cu o vulnerabilitate ridicată, susceptibile de prăbușire totală sau parțială în cazul producerii cutremurului de proiectare.",
      "Acestea sunt imobilele asociate, în limbajul curent, cu „bulina roșie”. Totuși, lipsa unui însemn vizibil pe fațadă nu demonstrează că imobilul nu este încadrat în RsI. Situația trebuie verificată în lista oficială și în raportul de expertiză tehnică.",
      "În cazul clădirilor încadrate în RsI, legea interzice, printre altele, închirierea sau darea în folosință gratuită a locuințelor. Sunt interzise și activitățile care presupun aglomerări de persoane în spațiile respective.",
    ],
    containerClass: "bg-rose-50 border-rose-200 text-rose-900",
    iconBoxClass: "bg-rose-100 text-rose-700 border border-rose-200",
    titleClass: "text-rose-900",
    bodyClass: "text-rose-800",
    metaDividerClass: "border-rose-200/80",
    metaTextClass: "text-rose-800/90",
    icon: "danger",
  },
  RsII: {
    title: "Clasa de risc seismic RsII",
    paragraphs: [
      "În RsII sunt încadrate clădirile care pot suferi avarii structurale majore în urma unui cutremur puternic, avarii care pot pune în pericol siguranța utilizatorilor. Prăbușirea totală sau parțială este însă considerată puțin probabilă.",
      "RsII nu trebuie interpretată drept o categorie lipsită de pericol. Clădirea poate rămâne în picioare, dar poate suferi degradări serioase.",
    ],
    containerClass: "bg-orange-50 border-orange-200 text-orange-900",
    iconBoxClass: "bg-orange-100 text-orange-700 border border-orange-200",
    titleClass: "text-orange-900",
    bodyClass: "text-orange-800",
    metaDividerClass: "border-orange-200/80",
    metaTextClass: "text-orange-800/90",
    icon: "warning",
  },
  RsIII: {
    title: "Clasa de risc seismic RsIII",
    paragraphs: [
      "Clasa RsIII cuprinde clădirile care pot suferi degradări structurale moderate în timpul unui cutremur, ce pot pune în pericol siguranța utilizatorilor.",
      "Riscul este mai redus decât în cazul primelor două clase, însă această încadrare nu înseamnă că imobilul nu va fi afectat sau că nu sunt necesare lucrări. Concluziile și recomandările concrete trebuie citite în expertiza tehnică.",
    ],
    containerClass: "bg-amber-50 border-amber-300 text-amber-900",
    iconBoxClass: "bg-amber-100 text-amber-700 border border-amber-300",
    titleClass: "text-amber-900",
    bodyClass: "text-amber-800",
    metaDividerClass: "border-amber-300/70",
    metaTextClass: "text-amber-800/90",
    icon: "warning",
  },
  RsIV: {
    title: "Clasa de risc seismic RsIV",
    paragraphs: [
      "În RsIV sunt incluse clădirile al căror răspuns seismic estimat este similar celui așteptat pentru construcțiile proiectate potrivit normelor tehnice aflate în vigoare.",
      "Este cea mai favorabilă dintre cele patru încadrări, dar nici aceasta nu reprezintă o garanție că imobilul nu va suferi nicio avarie în cazul unui cutremur major.",
    ],
    containerClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
    iconBoxClass: "bg-emerald-100 text-emerald-700 border border-emerald-200",
    titleClass: "text-emerald-900",
    bodyClass: "text-emerald-800",
    metaDividerClass: "border-emerald-200/80",
    metaTextClass: "text-emerald-800/90",
    icon: "safe",
  },
};

function isSupportedBannerClass(
  cat?: GeoSeismicRiskCategory | string | null
): cat is SupportedSeismicBannerClass {
  return cat === "RsI" || cat === "RsII" || cat === "RsIII" || cat === "RsIV";
}

/**
 * Displays the color-coded official Seismic Risk Class banner (RsI red, RsII orange,
 * RsIII darker yellow/amber, RsIV green) at the top of property details right under
 * the Map Editor autofill banner whenever the property address matches the city's
 * imported `Risc seismic` database.
 */
export const OrgPropertySeismicRiskBanner: React.FC<OrgPropertySeismicRiskBannerProps> = React.memo(
  ({ lead, syncedCriteria }) => {
    const [matchedBuilding, setMatchedBuilding] = useState<GeoSeismicBuildingItem | null>(null);

    const hasValidAddress = useMemo(
      () => hasStreetAndNumberAddress(lead, syncedCriteria),
      [lead, syncedCriteria]
    );

    const addressParts = useMemo(
      () => extractPropertyAddressParts(lead, syncedCriteria),
      [lead, syncedCriteria]
    );

    useEffect(() => {
      if (!hasValidAddress) {
        setMatchedBuilding(null);
        return;
      }
      let active = true;
      lookupPropertySeismicMatch(lead, syncedCriteria)
        .then((hit) => {
          if (active) setMatchedBuilding(hit);
        })
        .catch(() => {
          if (active) setMatchedBuilding(null);
        });
      return () => {
        active = false;
      };
    }, [
      hasValidAddress,
      lead,
      syncedCriteria,
      addressParts.strada,
      addressParts.numar,
      addressParts.bloc,
      addressParts.sector,
      addressParts.city,
    ]);

    const effectiveMatch = useMemo(() => {
      if (matchedBuilding) return matchedBuilding;
      const saved = (lead?.extractedData as any)?.seismicRiskMatch;
      if (hasValidAddress && saved && isSupportedBannerClass(saved.category)) {
        return saved as GeoSeismicBuildingItem;
      }
      return null;
    }, [matchedBuilding, lead?.extractedData, hasValidAddress]);

    if (!effectiveMatch || !isSupportedBannerClass(effectiveMatch.category)) {
      return null;
    }

    const cfg = SEISMIC_BANNER_CONFIG[effectiveMatch.category];
    const formattedHeight = effectiveMatch.heightRegime
      ? formatHeightRegimeDisplay(effectiveMatch.heightRegime) || effectiveMatch.heightRegime
      : "";

    const metaBits = [
      effectiveMatch.address ? `Imobil identificat: ${effectiveMatch.address}` : "",
      effectiveMatch.sector || "",
      formattedHeight ? `Regim înălțime: ${formattedHeight}` : "",
      effectiveMatch.yearBuilt ? `An construcție: ${effectiveMatch.yearBuilt}` : "",
      effectiveMatch.apartments ? `Apartamente: ${effectiveMatch.apartments}` : "",
      effectiveMatch.expertiseYear ? `An expertiză: ${effectiveMatch.expertiseYear}` : "",
      effectiveMatch.technicalExpertName
        ? `Expert tehnic: ${effectiveMatch.technicalExpertName}`
        : "",
      effectiveMatch.previousCategories
        ? `Încadrări anterioare: ${effectiveMatch.previousCategories}`
        : "",
    ].filter(Boolean);

    return (
      <div
        role="alert"
        aria-label={cfg.title}
        className={`rounded-xl border shadow-xs p-4 sm:p-5 ${cfg.containerClass}`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-[40px] sm:w-9 h-[40px] sm:h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${cfg.iconBoxClass}`}
          >
            {cfg.icon === "danger" ? (
              <ShieldAlert size={18} />
            ) : cfg.icon === "safe" ? (
              <CheckCircle2 size={18} />
            ) : (
              <AlertTriangle size={18} />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <h3 className={`font-title text-[15px] sm:text-[13px] font-semibold ${cfg.titleClass}`}>
              {cfg.title}
            </h3>

            <div className={`space-y-1.5 text-[13px] sm:text-xs leading-relaxed ${cfg.bodyClass}`}>
              {cfg.paragraphs.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>

            {metaBits.length > 0 && (
              <div
                className={`pt-2 mt-2 border-t text-[12px] sm:text-[11px] leading-snug ${cfg.metaDividerClass} ${cfg.metaTextClass}`}
              >
                {metaBits.join(" · ")}
              </div>
            )}

            {effectiveMatch.notes && (
              <p className={`text-[12px] sm:text-[11px] italic ${cfg.metaTextClass}`}>
                Observații: {effectiveMatch.notes}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }
);

OrgPropertySeismicRiskBanner.displayName = "OrgPropertySeismicRiskBanner";
