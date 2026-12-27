import React, { useRef } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import {
  clampRefImageWidth,
  MAX_REF_IMAGE_WIDTH_METERS,
  MIN_REF_IMAGE_WIDTH_METERS,
  normalizeRotationDeg,
  REFERENCE_IMAGE_OPACITY_STEPS,
  type GeoReferenceImageState,
} from "../../../core/geo/utl_leaflet-reference-image-overlay";

export interface GeoReferenceImageAlignFeedback {
  status: "success" | "error";
  message: string;
  landmarks?: string[];
}

interface MolGeoReferenceImagePanelProps {
  imageState: GeoReferenceImageState | null;
  isAiAligning: boolean;
  aiAlignFeedback: GeoReferenceImageAlignFeedback | null;
  onUploadFile: (file: File) => void;
  onPatch: (patch: Partial<GeoReferenceImageState>) => void;
  onAutoAlignAi: () => void;
  onRemove: () => void;
  onClose: () => void;
}

function formatWidthMeters(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * Floating control panel for positioning, resizing, rotating, adjusting opacity,
 * locking, and AI-aligning a reference map overlay between OpenStreetMap tiles
 * and the H3 Resolution 10 honeycomb cells.
 */
export const MolGeoReferenceImagePanel: React.FC<MolGeoReferenceImagePanelProps> = React.memo(
  ({
    imageState,
    isAiAligning,
    aiAlignFeedback,
    onUploadFile,
    onPatch,
    onAutoAlignAi,
    onRemove,
    onClose,
  }) => {
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onUploadFile(file);
      }
      e.target.value = "";
    };

    return (
      <div className="w-72 sm:w-80 bg-white/98 backdrop-blur-xs border border-gray-200 rounded-xl shadow-lg p-3 space-y-2.5 text-[13px] sm:text-xs">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-gray-100">
          <div className="font-semibold text-brand-navy">Imagine referință (între hartă și celule)</div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-700 rounded cursor-pointer"
            title="Închide panoul"
            aria-label="Închide panoul imagine referință"
          >
            <X size={13} />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {!imageState ? (
          <div className="space-y-2">
            <p className="text-[13px] sm:text-[11px] text-gray-500 leading-snug">
              Încarcă o hartă de cartiere sau plan (PNG/JPG/WebP). O poți poziționa, redimensiona și roti direct peste hartă, sub celulele H3 Res 10.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-[44px] sm:h-8 px-3 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ImagePlus size={13} />
              <span>Încarcă imagine</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* File header + replace/visibility/remove */}
            <div className="flex items-center justify-between gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-2 py-1.5">
              <span className="text-[13px] sm:text-[11px] font-medium text-gray-700 truncate" title={imageState.fileName}>
                {imageState.fileName}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onPatch({ visible: !imageState.visible })}
                  title={imageState.visible ? "Ascunde temporar imaginea" : "Afișează imaginea"}
                  aria-label={imageState.visible ? "Ascunde temporar imaginea" : "Afișează imaginea"}
                  className="p-1 rounded text-gray-600 hover:bg-gray-200 cursor-pointer"
                >
                  {imageState.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Înlocuiește imaginea"
                  aria-label="Înlocuiește imaginea"
                  className="p-1 rounded text-gray-600 hover:bg-gray-200 cursor-pointer"
                >
                  <ImagePlus size={13} />
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  title="Elimină imaginea"
                  aria-label="Elimină imaginea"
                  className="p-1 rounded text-gray-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* AI Auto-Align over OpenStreetMap */}
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={isAiAligning}
                onClick={onAutoAlignAi}
                title="Folosește AI pentru a potrivi automat poziția, dimensiunea și rotația cu drumurile, lacurile și formele OpenStreetMap"
                className="w-full h-[44px] sm:h-8 px-3 rounded-lg bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white text-[13px] sm:text-[11px] font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              >
                {isAiAligning ? (
                  <>
                    <Loader2 size={13} className="animate-spin text-brand-gold" />
                    <span>Se aliniază cu AI pe OSM...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={13} className="text-brand-gold" />
                    <span>Auto-aliniază cu AI (OSM)</span>
                  </>
                )}
              </button>

              {aiAlignFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-lg border px-2 py-1.5 text-[12px] sm:text-[10px] leading-snug space-y-0.5 ${
                    aiAlignFeedback.status === "success"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  <div className="flex items-start gap-1.5 font-medium">
                    {aiAlignFeedback.status === "success" ? (
                      <CheckCircle2 size={12} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle size={12} className="text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span>{aiAlignFeedback.message}</span>
                  </div>
                  {aiAlignFeedback.landmarks && aiAlignFeedback.landmarks.length > 0 && (
                    <div className="text-[12px] sm:text-[10px] text-emerald-800/85 pl-4 truncate" title={aiAlignFeedback.landmarks.join(", ")}>
                      Repere: {aiAlignFeedback.landmarks.join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Lock / Unlock + Opacity dropdown (10% steps) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onPatch({ locked: !imageState.locked })}
                className={`h-[44px] sm:h-8 px-2.5 rounded-lg text-[13px] sm:text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                  imageState.locked
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                }`}
              >
                {imageState.locked ? <Lock size={12} /> : <Unlock size={12} />}
                <span>{imageState.locked ? "Blocată" : "Blochează"}</span>
              </button>

              <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2 h-[44px] sm:h-8">
                <span className="text-[12px] sm:text-[10px] font-semibold text-gray-500 shrink-0">Opacitate</span>
                <select
                  value={imageState.opacityPct}
                  onChange={(e) => onPatch({ opacityPct: Number(e.target.value) })}
                  className="flex-1 bg-transparent text-[13px] sm:text-[11px] font-semibold text-brand-navy focus:outline-none cursor-pointer"
                >
                  {REFERENCE_IMAGE_OPACITY_STEPS.map((pct) => (
                    <option key={pct} value={pct}>
                      {pct}%
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Size / Dimension */}
            <div className={`space-y-1 ${imageState.locked ? "opacity-50 pointer-events-none" : ""}`}>
              <div className="flex items-center justify-between text-[13px] sm:text-[11px]">
                <span className="font-semibold text-gray-700">Dimensiune (lățime)</span>
                <span className="font-mono text-[12px] sm:text-[10px] text-brand-navy font-semibold">
                  {formatWidthMeters(imageState.widthMeters)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onPatch({ widthMeters: clampRefImageWidth(imageState.widthMeters * 0.95) })}
                  className="h-6 w-6 rounded border border-gray-300 flex items-center justify-center text-gray-700 hover:bg-gray-100 cursor-pointer shrink-0"
                  title="Micșorează -5%"
                >
                  <Minus size={11} />
                </button>
                <input
                  type="range"
                  min={MIN_REF_IMAGE_WIDTH_METERS}
                  max={MAX_REF_IMAGE_WIDTH_METERS}
                  step={50}
                  value={imageState.widthMeters}
                  onChange={(e) => onPatch({ widthMeters: clampRefImageWidth(Number(e.target.value)) })}
                  className="flex-1 accent-brand-navy cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onPatch({ widthMeters: clampRefImageWidth(imageState.widthMeters * 1.05) })}
                  className="h-6 w-6 rounded border border-gray-300 flex items-center justify-center text-gray-700 hover:bg-gray-100 cursor-pointer shrink-0"
                  title="Mărește +5%"
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>

            {/* Rotation */}
            <div className={`space-y-1 ${imageState.locked ? "opacity-50 pointer-events-none" : ""}`}>
              <div className="flex items-center justify-between text-[13px] sm:text-[11px]">
                <span className="font-semibold text-gray-700">Rotație</span>
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[12px] sm:text-[10px] text-brand-navy font-semibold">
                    {imageState.rotationDeg}°
                  </span>
                  <button
                    type="button"
                    onClick={() => onPatch({ rotationDeg: 0 })}
                    className="p-0.5 text-gray-500 hover:text-brand-navy cursor-pointer"
                    title="Resetează rotația la 0°"
                  >
                    <RotateCcw size={11} />
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onPatch({ rotationDeg: normalizeRotationDeg(imageState.rotationDeg - 1) })}
                  className="h-6 px-1.5 rounded border border-gray-300 text-[12px] sm:text-[10px] font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer shrink-0"
                >
                  -1°
                </button>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={0.5}
                  value={imageState.rotationDeg}
                  onChange={(e) => onPatch({ rotationDeg: normalizeRotationDeg(Number(e.target.value)) })}
                  className="flex-1 accent-brand-navy cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onPatch({ rotationDeg: normalizeRotationDeg(imageState.rotationDeg + 1) })}
                  className="h-6 px-1.5 rounded border border-gray-300 text-[12px] sm:text-[10px] font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer shrink-0"
                >
                  +1°
                </button>
              </div>
            </div>

            <p className="text-[12px] sm:text-[10px] text-gray-500 leading-snug pt-0.5">
              {imageState.locked
                ? "Imaginea este blocată geografic sub celulele H3 Res 10. Poți picta cartiere și ajusta opacitatea oricând."
                : "Trage imaginea direct pe hartă pentru mutare, colțurile pentru redimensionare sau punctul auriu de sus pentru rotație."}
            </p>
          </div>
        )}
      </div>
    );
  }
);

MolGeoReferenceImagePanel.displayName = "MolGeoReferenceImagePanel";
