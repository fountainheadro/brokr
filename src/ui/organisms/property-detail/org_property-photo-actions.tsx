import React from "react";
import { Loader2, Sparkles, Wand2 } from "lucide-react";

export interface OrgPropertyPhotoActionsProps {
  imagesCount: number;
  isEditingPhotos: boolean;
  isRegeneratingImages: boolean;
  isEnhancingImages: boolean;
  onRegenerateImages: () => void;
  onEnhanceImages: () => void;
}

export const OrgPropertyPhotoActions: React.FC<OrgPropertyPhotoActionsProps> = React.memo(
  ({
    imagesCount,
    isEditingPhotos,
    isRegeneratingImages,
    isEnhancingImages,
    onRegenerateImages,
    onEnhanceImages,
  }) => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-2xs font-sans flex flex-col justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
            <Wand2 size={16} className="text-[#BE9662]" />
          </div>
          <div>
            <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
              Curățare Watermark Fotografii
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Reprocesează toate cele {imagesCount}{" "}
              {imagesCount === 1 ? "fotografie" : "fotografii"} ale proprietății prin inpainting
              pentru a ascunde watermark-urile.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRegenerateImages}
          disabled={
            isRegeneratingImages || isEnhancingImages || isEditingPhotos || imagesCount === 0
          }
          className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
        >
          {isRegeneratingImages ? (
            <>
              <Loader2 size={14} className="animate-spin text-[#BE9662]" />
              <span>Se regenerează imaginile...</span>
            </>
          ) : (
            <>
              <Wand2 size={14} className="text-[#BE9662]" />
              <span>Regenerează imagini (ascunde watermark)</span>
            </>
          )}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 shadow-2xs font-sans flex flex-col justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#051D35]/5 text-[#051D35] flex items-center justify-center shrink-0">
            <Sparkles size={16} className="text-[#BE9662]" />
          </div>
          <div>
            <h3 className="font-title text-[12px] font-semibold text-[#051D35]">
              Îmbunătățire Calitate Fotografii
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Analizează toate cele {imagesCount}{" "}
              {imagesCount === 1 ? "fotografie" : "fotografii"} ca un singur set și aplică corecții
              personalizate (expunere, balans de alb, recuperare umbre, reducere zgomot și
              claritate) pentru un aspect uniform, fără a modifica geometria camerelor.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onEnhanceImages}
          disabled={
            isEnhancingImages || isRegeneratingImages || isEditingPhotos || imagesCount === 0
          }
          className="h-9 px-4 rounded-lg bg-[#051D35] hover:bg-[#0a2b4a] text-white text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
        >
          {isEnhancingImages ? (
            <>
              <Loader2 size={14} className="animate-spin text-[#BE9662]" />
              <span>Se îmbunătățesc fotografiile...</span>
            </>
          ) : (
            <>
              <Sparkles size={14} className="text-[#BE9662]" />
              <span>Îmbunătățește toate fotografiile (Preset Pro)</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
);

OrgPropertyPhotoActions.displayName = "OrgPropertyPhotoActions";
