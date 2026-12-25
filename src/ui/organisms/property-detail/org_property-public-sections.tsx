import React, { Suspense } from "react";
import {
  BadgePercent,
  Briefcase,
  Building2,
  Bus,
  Compass,
  FileText,
  Home,
  MapPin,
  UserCheck,
} from "lucide-react";
import type { Lead } from "../../../services/leadsService";
import {
  BUILDING_CATEGORY_OPTIONS,
  type PropertyCriteriaFormState,
} from "../../../core/crm/cfg_property-criteria";
import { DashedAccordionDivider, ReadOnlyEntityTags } from "../../../components/EntityTagPickers";
import { lazyWithRetry } from "../../../utils/lazyWithRetry";
import { sanitizePublicMapEditorOverlayData } from "../../../core/geo/typ_h3-grid";
import { normalizeLocationPublishMode } from "../../../utils/locationPrivacyUtils";
import type { PublicShareLocationPayload } from "./org_property-public-map";

const OrgPropertyPublicMap = lazyWithRetry(() =>
  import("./org_property-public-map").then((m) => ({ default: m.OrgPropertyPublicMap }))
);

export interface OrgPropertyPublicSectionsProps {
  lead: Lead;
  syncedCriteria: PropertyCriteriaFormState;
  isRent: boolean;
  imobilTitle: string;
  formattedPrice: string;
  publicIntroText: string;
  pretConditiiData?: Record<string, string>;
  alteInformatiiData?: Record<string, string>;
}

const PublicField: React.FC<{ label: string; value?: string | null }> = React.memo(
  ({ label, value }) => (
    <div className="min-w-0 font-sans">
      <div className="text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none">
        {label}
      </div>
      <div className="min-h-8 py-1 text-[12px] leading-5 font-normal text-gray-900 break-words">
        {value && value.trim() ? value.trim() : "-"}
      </div>
    </div>
  )
);
PublicField.displayName = "PublicField";

const PublicTags: React.FC<{ label: string; items: string[] }> = React.memo(
  ({ label, items }) => (
    <div className="min-w-0 font-sans">
      <div className="text-[12px] leading-4 mb-1 font-semibold text-brand-navy select-none">
        {label}
      </div>
      <div className="min-h-8 py-1 flex flex-wrap items-center gap-1.5">
        {items.length === 0 ? (
          <span className="text-[12px] text-gray-400 font-normal">-</span>
        ) : (
          items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center px-2 py-0.5 rounded border border-gray-200 bg-gray-100 text-gray-800 text-[11px] font-normal"
            >
              {item}
            </span>
          ))
        )}
      </div>
    </div>
  )
);
PublicTags.displayName = "PublicTags";

const formatMp = (val: string) => (val.trim() ? `${val.trim()} mp` : "-");

/**
 * Public shared read-only property detail sections.
 * STRICT PRIVACY: Excludes Proprietar, Chiriaș dorit, Situație acte, Cumpărător dorit, and private notes.
 */
export const OrgPropertyPublicSections: React.FC<OrgPropertyPublicSectionsProps> = React.memo(
  ({
    lead,
    syncedCriteria,
    isRent,
    imobilTitle,
    formattedPrice,
    publicIntroText,
    pretConditiiData,
    alteInformatiiData,
  }) => {
    const publicCategoryLabel =
      BUILDING_CATEGORY_OPTIONS.find((opt) => opt.value === syncedCriteria.buildingType)?.label ||
      syncedCriteria.buildingType;

    const publicOtherInfo = String(
      (lead as any)?.requirements ||
        alteInformatiiData?.["Observații"] ||
        alteInformatiiData?.["Alte informații"] ||
        ""
    ).trim();

    return (
      <>
        {/* 1. AGENT */}
        <div
          id="agent"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <UserCheck size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Agent</h2>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <ReadOnlyEntityTags
              label="ID și nume agent"
              items={
                syncedCriteria.selectedAgent &&
                (syncedCriteria.selectedAgent.name || syncedCriteria.selectedAgent.code)
                  ? [
                      {
                        key:
                          syncedCriteria.selectedAgent.id ||
                          syncedCriteria.selectedAgent.code ||
                          syncedCriteria.selectedAgent.name,
                        code: syncedCriteria.selectedAgent.code || undefined,
                        name:
                          syncedCriteria.selectedAgent.name || syncedCriteria.selectedAgent.code,
                      },
                    ]
                  : []
              }
            />
            <PublicField label="Rol" value={syncedCriteria.selectedAgent?.role} />
            <PublicField label="Telefon" value={syncedCriteria.selectedAgent?.phone} />
            <PublicField label="Email" value={syncedCriteria.selectedAgent?.email} />
          </div>
        </div>

        {/* 2 (VANZARI ONLY): INFORMAȚII INTERMEDIERE */}
        {!isRent && (
          <div
            id="intermediere"
            className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
          >
            <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
              <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
                <Briefcase size={16} />
              </div>
              <h2 className="font-title text-[12px] font-semibold text-brand-navy">Intermediere</h2>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
              <PublicField label="Tip intermediere" value={syncedCriteria.intermediereTip} />
              <PublicField
                label="Comision intermediere"
                value={syncedCriteria.intermediereComision}
              />
              <PublicField
                label="Contract reprezentare"
                value={syncedCriteria.intermediereContract}
              />
              <PublicField
                label="Observații intermediere"
                value={syncedCriteria.intermediereObservatii}
              />
            </div>
          </div>
        )}

        {/* 3. PREȚ ȘI CONDIȚII */}
        <div
          id="pret-conditii"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <BadgePercent size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">
              Preț și condiții
            </h2>
          </div>

          <div
            className={`p-5 grid grid-cols-1 ${isRent ? "sm:grid-cols-2" : "sm:grid-cols-2 md:grid-cols-3"} gap-[20px]`}
          >
            {isRent ? (
              <>
                <PublicField
                  label="Preț"
                  value={pretConditiiData?.["Preț"]?.trim() || formattedPrice}
                />
                <PublicField
                  label="Disponibilitate"
                  value={pretConditiiData?.["Disponibilitate"]?.trim()}
                />
                <PublicField label="Avans" value={pretConditiiData?.["Avans"]?.trim()} />
                <PublicField label="Garanție" value={pretConditiiData?.["Garanție"]?.trim()} />
                <PublicField
                  label="Durată minimă contract"
                  value={pretConditiiData?.["Durată minimă contract"]?.trim()}
                />
                <PublicField label="Comision" value={pretConditiiData?.["Comision"]?.trim()} />
              </>
            ) : (
              <>
                <PublicField
                  label="Preț"
                  value={pretConditiiData?.["Preț"]?.trim() || formattedPrice}
                />
                <PublicField label="TVA" value={pretConditiiData?.["TVA"]?.trim()} />
                <PublicField
                  label="Situație juridică"
                  value={pretConditiiData?.["Situație juridică"]?.trim()}
                />
                <PublicField
                  label="Disponibilitate"
                  value={pretConditiiData?.["Disponibilitate"]?.trim()}
                />
                <PublicField label="Comision" value={pretConditiiData?.["Comision"]?.trim()} />
              </>
            )}
          </div>
        </div>

        {/* 4. INTRODUCERE */}
        <div
          id="introducere"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <FileText size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Introducere</h2>
          </div>
          <div className="p-5">
            <div className="text-[12px] leading-relaxed font-normal text-gray-800 whitespace-pre-wrap break-words">
              {publicIntroText || "-"}
            </div>
          </div>
        </div>

        {/* 5. INFORMAȚII IMOBIL */}
        <div
          id="apartament"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <Home size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">{imobilTitle}</h2>
          </div>
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
              <PublicField label="Categorie" value={publicCategoryLabel} />
              <PublicField label="Compartimentare" value={syncedCriteria.compartimentare} />
              <PublicField label="Camere" value={syncedCriteria.selectedRooms.join(", ")} />
              <PublicField label="Băi" value={syncedCriteria.selectedBaths.join(", ")} />
              <PublicField label="Etaj" value={syncedCriteria.selectedFloors.join(", ")} />
              <PublicField label="Etaje bloc" value={syncedCriteria.totalFloors} />
              <PublicField label="Mobilare" value={syncedCriteria.mobilare} />
              <PublicField label="Utilare" value={syncedCriteria.utilare} />
              <PublicField label="Tip parcare" value={syncedCriteria.tipParcare} />
              <PublicField label="Locuri parcare" value={syncedCriteria.numarLocuriParcare} />
              <PublicField label="Oraș" value={syncedCriteria.propertyCity} />
              <PublicField label="Sector" value={syncedCriteria.sector} />
            </div>

            <PublicTags label="Zonă" items={syncedCriteria.zoneList} />

            <DashedAccordionDivider className="-mx-5 w-[calc(100%+2.5rem)]" />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px]">
              <PublicField label="Anul construcției" value={syncedCriteria.anulConstructiei} />
              <PublicField
                label="Anul ultimei renovări"
                value={syncedCriteria.anulUltimeiRenovari}
              />
              <PublicField
                label="Suprafață utilă (mp)"
                value={formatMp(syncedCriteria.suprafataUtila)}
              />
              <PublicField
                label="Suprafață construită (mp)"
                value={formatMp(syncedCriteria.suprafataConstruita)}
              />
              {syncedCriteria.buildingType === "Casa/Vila" && (
                <PublicField
                  label="Suprafață teren (mp)"
                  value={formatMp(syncedCriteria.suprafataTeren)}
                />
              )}
              <PublicField label="Sursă încălzire" value={syncedCriteria.sistemIncalzire} />
              <PublicField label="Metodă încălzire" value={syncedCriteria.metodaIncalzire} />
              <PublicField label="Sursă răcire" value={syncedCriteria.sursaRacire} />
              <PublicField label="Metodă răcire" value={syncedCriteria.metodaRacire} />
            </div>
          </div>
        </div>

        {/* 6. INFORMAȚII BLOC */}
        <div
          id="bloc"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <Building2 size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Bloc</h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
            <PublicField label="Lift" value={syncedCriteria.lift} />
            <PublicField
              label="Rampe persoane dizabilități"
              value={syncedCriteria.rampeDizabilitati}
            />
            <PublicField label="Acces" value={syncedCriteria.blocAcces} />
            <PublicTags label="Spații" items={syncedCriteria.blocSpatiiList} />
            <PublicTags label="Dotări" items={syncedCriteria.blocDotariList} />
            <PublicTags label="Servicii" items={syncedCriteria.blocServiciiList} />
          </div>
        </div>

        {/* 7. CARTIER */}
        <div
          id="imprejurimi"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <Compass size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Cartier</h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
            <PublicField label="Educație" value={syncedCriteria.imprejurimiEducatie} />
            <PublicField label="Comerț" value={syncedCriteria.imprejurimiComert} />
            <PublicField label="Benzinării" value={syncedCriteria.imprejurimiBenzinarii} />
            <PublicField label="Sănătate" value={syncedCriteria.imprejurimiSanatate} />
            <PublicField label="Relaxare" value={syncedCriteria.imprejurimiRelaxare} />
            <PublicField label="Divertisment" value={syncedCriteria.imprejurimiDivertisment} />
            <PublicField label="Obiective" value={syncedCriteria.imprejurimiObiective} />
          </div>
        </div>

        {/* 8. TRANSPORT */}
        <div
          id="transport"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <Bus size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Transport</h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-[20px]">
            <PublicTags label="Tramvaie" items={syncedCriteria.transportTramvaie} />
            <PublicTags label="Autobuze" items={syncedCriteria.transportAutobuze} />
            <PublicTags label="Troleibuze" items={syncedCriteria.transportTroleibuze} />
            <PublicTags label="Metrou" items={syncedCriteria.transportMetrou} />
          </div>
        </div>

        {/* 8.5. LOCALIZARE (după Transport: locație exactă, zonă aproximativă H3 sau doar cartier centrat + straturi Map Editor dacă au fost importate) */}
        {(() => {
          const rawPubLoc = (lead as any)?.publicLocation as PublicShareLocationPayload | undefined;
          const resolvedMode = normalizeLocationPublishMode(
            rawPubLoc?.mode ??
              (lead as any)?.locationPublishMode ??
              syncedCriteria.locationPublishMode
          );
          const effectivePubLoc: PublicShareLocationPayload = rawPubLoc
            ? { ...rawPubLoc, mode: resolvedMode }
            : { mode: resolvedMode };
          const mapEditorData = sanitizePublicMapEditorOverlayData(
            (lead.extractedData as any)?.mapEditorPublicData
          );
          const zoneLabel =
            syncedCriteria.zoneList.join(", ") ||
            syncedCriteria.zona ||
            lead.zone ||
            mapEditorData?.zoneName ||
            "";
          const cityLabel =
            syncedCriteria.propertyCity ||
            (lead as any)?.propertyCity ||
            (lead as any)?.city ||
            mapEditorData?.cityName ||
            "";
          const hasExplicitCoords =
            typeof effectivePubLoc.lat === "number" &&
            typeof effectivePubLoc.lng === "number" &&
            Number.isFinite(effectivePubLoc.lat) &&
            Number.isFinite(effectivePubLoc.lng) &&
            (effectivePubLoc.lat !== 0 || effectivePubLoc.lng !== 0);
          const canRenderMap =
            effectivePubLoc.mode === "none"
              ? hasExplicitCoords ||
                Boolean(mapEditorData?.neighborhoodCenter) ||
                Boolean(zoneLabel) ||
                Boolean(cityLabel)
              : hasExplicitCoords;
          if (!canRenderMap) return null;
          return (
            <div
              id="localizare-harta"
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
            >
              <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
                <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
                  <MapPin size={16} />
                </div>
                <h2 className="font-title text-[12px] font-semibold text-brand-navy">Localizare</h2>
              </div>
              <div className="p-5">
                <Suspense
                  fallback={
                    <div className="h-[310px] rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-center text-xs text-gray-500">
                      Se încarcă harta...
                    </div>
                  }
                >
                  <OrgPropertyPublicMap
                    publicLocation={effectivePubLoc}
                    zoneLabel={zoneLabel}
                    cityLabel={cityLabel}
                    mapEditorData={mapEditorData}
                  />
                </Suspense>
              </div>
            </div>
          );
        })()}

        {/* 9. ALTE INFORMAȚII (public-safe only — never private owner notes) */}
        <div
          id="alte-informatii"
          className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs scroll-mt-[6.5rem] font-sans"
        >
          <div className="px-5 py-4 bg-gray-50/80 border-b border-gray-200 flex items-center gap-3 select-none">
            <div className="w-8 h-8 rounded-lg bg-brand-navy/5 text-brand-navy flex items-center justify-center font-semibold">
              <FileText size={16} />
            </div>
            <h2 className="font-title text-[12px] font-semibold text-brand-navy">Alte informații</h2>
          </div>
          <div className="p-5">
            <div className="text-[12px] leading-relaxed font-normal text-gray-800 whitespace-pre-wrap break-words">
              {publicOtherInfo || "-"}
            </div>
          </div>
        </div>
      </>
    );
  }
);

OrgPropertyPublicSections.displayName = "OrgPropertyPublicSections";
