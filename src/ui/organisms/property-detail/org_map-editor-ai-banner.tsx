import React, { useEffect, useMemo, useState } from "react";
import { Loader2, MapPin, Sparkles, X } from "lucide-react";
import toast from "react-hot-toast";
import type { Lead } from "../../../services/leadsService";
import type { Contact } from "../../../services/contactsService";
import type { StaffMember } from "../../../services/staffService";
import type { PropertyCriteriaFormState } from "../../../core/crm/cfg_property-criteria";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { automationSettingsService } from "../../../services/automationSettingsService";
import {
  autofillPropertyFromMapEditor,
  extractPropertyAddressParts,
  hasStreetAndNumberAddress,
  lookupPropertySeismicMatch,
} from "../../../utils/mapEditorPropertyAutofill";
import type { GeoSeismicBuildingItem } from "../../../core/geo/typ_h3-grid";
import { formatHeightRegimeDisplay } from "../../../core/geo/utl_height-regime";

export interface OrgMapEditorAiBannerProps {
  lead: Lead;
  syncedCriteria: PropertyCriteriaFormState;
  contacts?: Contact[];
  staffMembers?: StaffMember[];
  allProperties?: Lead[];
  onUpdateLead?: (updatedData: Partial<Lead>) => void;
  onCompleted?: () => void;
}

const DISMISS_KEY_PREFIX = "brokr_map_editor_ai_banner_dismissed_";

function readDismissed(propertyId?: string): boolean {
  if (!propertyId || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`${DISMISS_KEY_PREFIX}${propertyId}`) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(propertyId?: string): void {
  if (!propertyId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${DISMISS_KEY_PREFIX}${propertyId}`, "1");
  } catch {
    // ignore storage errors
  }
}

/**
 * Displays an opt-in AI autofill banner on property detail pages when the agency has
 * `mod_ai_assistant` enabled, the Características AI option active, and a street+number address.
 */
export const OrgMapEditorAiBanner: React.FC<OrgMapEditorAiBannerProps> = React.memo(
  ({
    lead,
    syncedCriteria,
    contacts = [],
    staffMembers = [],
    allProperties = [],
    onUpdateLead,
    onCompleted,
  }) => {
    const { tenant, hasModule } = useTenantContext();
    const hasAiAssistantModule = hasModule("mod_ai_assistant");

    const [isCaracteristiciAiEnabled, setIsCaracteristiciAiEnabled] = useState<boolean>(() =>
      automationSettingsService.getCachedAiAssistConfig(tenant?.id).caracteristici
    );
    const [isDismissed, setIsDismissed] = useState<boolean>(() => readDismissed(lead?.id));
    const [isFilling, setIsFilling] = useState<boolean>(false);
    const [matchedBuilding, setMatchedBuilding] = useState<GeoSeismicBuildingItem | null>(null);

    useEffect(() => {
      setIsDismissed(readDismissed(lead?.id));
    }, [lead?.id]);

    useEffect(() => {
      if (!hasAiAssistantModule) {
        setIsCaracteristiciAiEnabled(false);
        return;
      }
      let active = true;
      setIsCaracteristiciAiEnabled(
        automationSettingsService.getCachedAiAssistConfig(tenant?.id).caracteristici
      );
      automationSettingsService
        .fetchAiAssistConfig(tenant?.id)
        .then((record) => {
          if (!active || !record?.aiAssistConfig) return;
          setIsCaracteristiciAiEnabled(Boolean(record.aiAssistConfig.caracteristici));
        })
        .catch(() => {
          // Keep cached value on transient error
        });
      return () => {
        active = false;
      };
    }, [hasAiAssistantModule, tenant?.id]);

    const hasValidAddress = useMemo(
      () => hasStreetAndNumberAddress(lead, syncedCriteria),
      [lead, syncedCriteria]
    );

    const addressParts = useMemo(
      () => extractPropertyAddressParts(lead, syncedCriteria),
      [lead, syncedCriteria]
    );

    const addressLabel = useMemo(() => {
      return [
        addressParts.strada,
        addressParts.numar ? `nr. ${addressParts.numar}` : "",
        addressParts.bloc ? `bl. ${addressParts.bloc}` : "",
        addressParts.city,
      ]
        .filter(Boolean)
        .join(", ");
    }, [addressParts]);

    useEffect(() => {
      if (!hasAiAssistantModule || !isCaracteristiciAiEnabled || !hasValidAddress || isDismissed) {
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
      hasAiAssistantModule,
      isCaracteristiciAiEnabled,
      hasValidAddress,
      isDismissed,
      lead,
      syncedCriteria,
      addressParts.strada,
      addressParts.numar,
      addressParts.bloc,
      addressParts.sector,
      addressParts.city,
    ]);

    const buildingPreviewSummary = useMemo(() => {
      if (!matchedBuilding) return "";
      const items: string[] = [];
      if (matchedBuilding.heightRegime) {
        items.push(
          `Regim înălțime: ${formatHeightRegimeDisplay(matchedBuilding.heightRegime) || matchedBuilding.heightRegime}`
        );
      }
      if (matchedBuilding.yearBuilt) {
        items.push(`An construcție: ${matchedBuilding.yearBuilt}`);
      }
      if (matchedBuilding.category && matchedBuilding.category !== "Necategorizat") {
        items.push(`Clasă risc seismic: ${matchedBuilding.category}`);
      }
      if (matchedBuilding.bloc) {
        items.push(`Bloc: ${matchedBuilding.bloc}`);
      }
      if (matchedBuilding.apartments) {
        items.push(`${matchedBuilding.apartments} ap.`);
      }
      return items.join(" · ");
    }, [matchedBuilding]);

    if (!hasAiAssistantModule || !isCaracteristiciAiEnabled || !hasValidAddress || isDismissed) {
      return null;
    }

    const handleDismiss = () => {
      writeDismissed(lead?.id);
      setIsDismissed(true);
    };

    const handleAutofill = async () => {
      if (isFilling) return;
      setIsFilling(true);
      try {
        const result = await autofillPropertyFromMapEditor({
          lead,
          contacts,
          staffMembers,
          properties: allProperties,
          tenantId: tenant?.id,
        });
        onUpdateLead?.(result.mergedPatch);
        onCompleted?.();

        const summary =
          result.filledCategories.length > 0
            ? `Date completate din Map Editor: ${result.filledCategories.join(", ")}.`
            : "Datele de localizare din Map Editor au fost actualizate.";
        toast.success(summary);

        if (result.pinWarning) {
          toast(result.pinWarning, { icon: "⚠️" });
        }

        writeDismissed(lead?.id);
        setIsDismissed(true);
      } catch (err: any) {
        toast.error(
          err?.message || "Nu s-au putut completa datele din baza de date Map Editor."
        );
      } finally {
        setIsFilling(false);
      }
    };

    return (
      <div
        role="region"
        aria-label="Asistență AI — Completare date din Map Editor"
        className="relative rounded-xl border border-[#BE9662]/45 bg-gradient-to-br from-[#051D35]/[0.04] via-white to-[#BE9662]/[0.09] shadow-xs p-4 sm:p-5"
      >
        <button
          type="button"
          onClick={handleDismiss}
          disabled={isFilling}
          aria-label="Închide bannerul"
          title="Închide"
          className="absolute top-3 right-3 w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-lg text-gray-400 hover:text-brand-navy hover:bg-gray-100/90 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
        >
          <X size={15} />
        </button>

        <div className="flex items-start gap-3.5 pr-8">
          <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0 shadow-xs mt-0.5">
            <Sparkles size={17} />
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                Completează automat caracteristicile de localizare din Map Editor
              </h3>
              {addressLabel && (
                <p className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] font-medium text-[#8A6736] mt-0.5">
                  <MapPin size={11} className="shrink-0" />
                  <span>Adresă detectată: {addressLabel}</span>
                </p>
              )}
            </div>

            <p className="text-[13px] sm:text-xs text-gray-700 leading-relaxed">
              Pe baza adresei proprietății (stradă și număr), poți popula automat toate datele
              geografice configurate în <strong>Map Editor</strong>:
            </p>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:text-[11px] text-gray-600">
              <li>
                <strong className="text-brand-navy">Administrativ:</strong> Oraș, Sector, Cartier,
                Zonă / Micro-zonă și coordonate pin
              </li>
              <li>
                <strong className="text-brand-navy">Transport public:</strong> Metrou, Tramvaie,
                Troleibuze, Autobuze, Tren și Aeroport
              </li>
              <li>
                <strong className="text-brand-navy">Împrejurimi &amp; POI:</strong> Educație, Comerț,
                Relaxare, Sport, Sănătate, Divertisment, Benzinării, Obiective și Lăcașuri de cult
              </li>
              <li>
                <strong className="text-brand-navy">Profil urban &amp; Priveliște:</strong> Apă /
                Lac, Parc și caracteristici ale zonei
              </li>
              {buildingPreviewSummary && (
                <li className="sm:col-span-2 rounded-lg bg-[#BE9662]/10 border border-[#BE9662]/30 px-2.5 py-1.5 text-gray-800">
                  <strong className="text-brand-navy">
                    Date clădire detectate (Regim înălțime &amp; Risc seismic):
                  </strong>{" "}
                  <span>{buildingPreviewSummary}</span>
                </li>
              )}
            </ul>

            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleAutofill()}
                disabled={isFilling}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-brand-navy hover:bg-[#0b2b4d] text-white text-[13px] sm:text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isFilling ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-brand-gold" />
                    <span>Se completează din Map Editor...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} className="text-brand-gold" />
                    <span>Completează cu AI</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

OrgMapEditorAiBanner.displayName = "OrgMapEditorAiBanner";
