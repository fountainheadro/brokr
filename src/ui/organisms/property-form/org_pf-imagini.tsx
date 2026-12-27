import React, { useCallback, useMemo, useState } from "react";
import { ArrowRightLeft, Download, Zap } from "lucide-react";
import { toast } from "react-hot-toast";
import type { CRMData } from "../../../services/geminiService";
import { ImageCard, PromoCard } from "../../../components/FormElements";
import { getCleanDisplayImageUrl } from "../../../utils/imageUtils";
import { computePromoCardData } from "../../../utils/propertyPromoDerivation";

export interface ImaginiSectionProps {
  data: CRMData["imagini"];
  onUpdate?: (path: string, val: any) => void;
  fullCRMData?: CRMData;
  propertyId?: string;
}

const CATEGORY_TITLES: Record<string, string> = {
  living: "Living",
  bucatarie: "Bucătărie",
  camera: "Dormitor / Cameră",
  baie: "Baie",
  alteSpatii: "Alte Spații / Inbox Fotografii",
};

const CATEGORIES_CONFIG: ReadonlyArray<{
  id: "living" | "bucatarie" | "camera" | "baie" | "alteSpatii";
  label: string;
  icon: string;
}> = [
  { id: "living", label: "Living", icon: "🛋️" },
  { id: "bucatarie", label: "Bucătărie", icon: "🍳" },
  { id: "camera", label: "Dormitor / Cameră", icon: "🛏️" },
  { id: "baie", label: "Baie", icon: "🚿" },
  { id: "alteSpatii", label: "Alte Spații / Inbox Fotografii", icon: "📁" },
];

export const ImaginiSection: React.FC<ImaginiSectionProps> = React.memo(
  ({ data, onUpdate, fullCRMData, propertyId }) => {
    const [generatedPromoUrl, setGeneratedPromoUrl] = useState<string>("");

    const promoData = useMemo(
      () => computePromoCardData(fullCRMData, data),
      [fullCRMData, data]
    );

    const safeData = (data || {}) as Record<string, { original: string }[]>;

    const downloadAllInCategory = useCallback(
      async (images: { original: string }[], category: string) => {
        for (let i = 0; i < images.length; i++) {
          try {
            const url = images[i].original;
            const response = await fetch(url);
            const blob = await response.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = blobUrl;
            a.download = `${category}-${i + 1}.png`;
            a.click();
            window.URL.revokeObjectURL(blobUrl);
            await new Promise((r) => setTimeout(r, 200));
          } catch (e) {
            console.error(e);
          }
        }
      },
      []
    );

    const handleMoveImage = useCallback(
      (imageUrl: string, fromCat: string, toCat: string) => {
        if (fromCat === toCat) return;
        const currentImagini: Record<string, { original: string }[]> = {
          living: [...(safeData.living || [])],
          bucatarie: [...(safeData.bucatarie || [])],
          camera: [...(safeData.camera || [])],
          baie: [...(safeData.baie || [])],
          alteSpatii: [...(safeData.alteSpatii || [])],
        };

        const fromArr = currentImagini[fromCat] || [];
        const idx = fromArr.findIndex((i) => i.original === imageUrl);
        if (idx === -1) return;

        const [item] = fromArr.splice(idx, 1);
        (currentImagini[toCat] ||= []).push(item);

        onUpdate?.("crmData.imagini", currentImagini);
        toast.success(`Imagine mutată în ${CATEGORY_TITLES[toCat] || toCat}`);
      },
      [safeData, onUpdate]
    );

    if (!data || typeof data !== "object") {
      return (
        <div className="p-16 border-2 border-dashed border-gray-100 rounded-3xl text-center flex flex-col items-center justify-center gap-4 bg-gray-50/30">
          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center text-gray-300">
            <Zap size={32} />
          </div>
          <div>
            <p className="text-[16px] sm:text-[14px] font-semibold text-gray-400 uppercase tracking-widest">
              Nicio imagine detectată
            </p>
            <p className="text-[14px] sm:text-[12px] text-gray-400 mt-1">
              Extracția nu a identificat imagini pentru această proprietate.
            </p>
          </div>
        </div>
      );
    }

    const triggerPromoDownload = () => {
      const a = document.createElement("a");
      a.href = generatedPromoUrl || promoData.firstImage;
      a.download = "promo-img.png";
      a.click();
    };

    return (
      <div className="space-y-4">
        <div className="bg-blue-50/60 border border-blue-200/80 rounded-lg p-3 flex items-center justify-between gap-4 text-[13px] sm:text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <ArrowRightLeft size={16} className="text-blue-600 shrink-0" />
            <span>
              Clasificare manuală: fotografiile extrase sunt în{" "}
              <strong>Alte Spații / Inbox Fotografii</strong>. Poți selecta slotul dorit (Living,
              Bucătărie, Dormitor, Baie) din bara de control a fiecărei fotografii.
            </span>
          </div>
        </div>

        {CATEGORIES_CONFIG.map((cat) => {
          const images = safeData[cat.id] || [];

          return (
            <div
              key={cat.id}
              className="p-4 bg-gray-50/50 rounded-xl border border-gray-200/80 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[16px] sm:text-base">{cat.icon}</span>
                  <h4 className="font-title text-[13px] sm:text-xs font-semibold text-gray-900 uppercase tracking-wider">
                    {cat.label}
                  </h4>
                  <span className="text-[13px] sm:text-[11px] font-sans px-2 py-1 rounded-full bg-white border border-gray-200 text-gray-600 font-normal">
                    {images.length} {images.length === 1 ? "poză" : "poze"}
                  </span>
                </div>

                {images.length > 0 && (
                  <button
                    onClick={() => downloadAllInCategory(images, cat.id)}
                    className="flex items-center gap-2 h-[44px] sm:h-8 text-[13px] sm:text-[11px] font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 px-3 rounded-md transition-colors shadow-2xs"
                  >
                    <Download size={13} />
                    DESCARCĂ TOT ({images.length})
                  </button>
                )}
              </div>

              {images.length === 0 ? (
                <div className="py-5 px-4 border border-dashed border-gray-300 rounded-lg text-center bg-white/60">
                  <p className="text-[13px] sm:text-xs font-medium text-gray-500">Slot gol: {cat.label}</p>
                  <p className="text-[13px] sm:text-[11px] text-gray-400 mt-1">
                    Folosește selectorul „Slot” de pe o fotografie din alte secțiuni pentru a o muta
                    aici.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {images.map((imageData: { original: string }, idx: number) => (
                    <ImageCard
                      key={idx}
                      imageData={imageData}
                      category={cat.id}
                      onMoveCategory={(targetCat) =>
                        handleMoveImage(imageData.original, cat.id, targetCat)
                      }
                      onClick={() => {
                        const proxied = getCleanDisplayImageUrl(imageData.original);
                        window.open(proxied, "_blank", "noopener,noreferrer");
                      }}
                      noHoverEffect
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {promoData.firstImage && (
          <div className="border-t border-[--color-border] pt-8 mt-8">
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-title text-[16px] sm:text-[14px] font-semibold text-[--color-text-main] uppercase tracking-wider flex items-center gap-2">
                PROMO LANDING CARD
              </h4>
              <button
                onClick={triggerPromoDownload}
                className="flex items-center gap-2 h-[48px] sm:h-10 text-[14px] sm:text-[12px] font-semibold text-[--color-text-main] border border-[--color-border] hover:bg-gray-50 px-5 rounded-full transition-colors shadow-none"
              >
                <Download size={14} />
                DESCARCĂ IMAGINE PROMO
              </button>
            </div>

            <div className="w-full">
              <PromoCard
                bgImage={promoData.firstImage}
                avantaje={promoData.resolvedAdv}
                dotari={promoData.resolvedDot}
                locatie={promoData.resolvedLoc}
                phone={promoData.promoPhone}
                propertyId={propertyId}
                titleText={promoData.dynamicTitle}
                onGenerated={setGeneratedPromoUrl}
                onClick={triggerPromoDownload}
              />
            </div>
          </div>
        )}
      </div>
    );
  }
);

ImaginiSection.displayName = "ImaginiSection";
