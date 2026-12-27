import React, { useRef, useState } from "react";
import { ImagePlus, Loader2, Plus, Trash2, Upload, AlertCircle } from "lucide-react";

export interface MolBrandLogoUploaderProps {
  title: string;
  subtitle: string;
  logoUrl?: string;
  isUploading: boolean;
  isRemoving?: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onRemove?: () => Promise<void>;
}

const ALLOWED_IMAGE_MIME = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
  "image/jpg",
  "image/gif",
]);
const MAX_LOGO_BYTES = 10 * 1024 * 1024; // 10 MB

export const MolBrandLogoUploader: React.FC<MolBrandLogoUploaderProps> = ({
  title,
  subtitle,
  logoUrl,
  isUploading,
  isRemoving = false,
  onUploadFile,
  onRemove,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isBusy = isUploading || isRemoving;

  const isExternalFileDrag = (e: React.DragEvent): boolean => {
    const types = Array.from(e.dataTransfer?.types || []);
    return types.includes("Files");
  };

  const processSelectedFile = async (file: File | undefined | null) => {
    setLocalError(null);
    if (!file) return;

    const mime = (file.type || "").toLowerCase();
    const extAllowed = /\.(png|webp|jpe?g|gif)$/i.test(file.name || "");
    if ((!mime || !ALLOWED_IMAGE_MIME.has(mime)) && !extAllowed) {
      setLocalError("Format nesuportat. Încărcați un fișier PNG, WebP, JPG sau GIF.");
      return;
    }
    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      setLocalError("Dimensiunea fișierului trebuie să fie de maxim 10 MB.");
      return;
    }

    try {
      await onUploadFile(file);
    } catch (err: any) {
      setLocalError(err?.message || "Încărcarea imaginii a eșuat.");
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    await processSelectedFile(file);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
    if (!isDraggingFile) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    if (isBusy) return;
    const file = e.dataTransfer?.files?.[0];
    await processSelectedFile(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="font-semibold text-brand-navy text-[13px] sm:text-xs block">{title}</span>
          <span className="text-[13px] sm:text-[11px] text-gray-500 block leading-snug">{subtitle}</span>
        </div>
        {logoUrl && !isBusy && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="h-[40px] sm:h-7 px-2.5 rounded-md border border-gray-200 bg-white hover:bg-gray-50 text-[13px] sm:text-[11px] font-medium text-brand-navy flex items-center gap-1 transition-colors cursor-pointer"
              title={`Înlocuiește ${title}`}
            >
              <Upload size={11} className="text-brand-gold" />
              <span>Înlocuiește</span>
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={async () => {
                  setLocalError(null);
                  try {
                    await onRemove();
                  } catch (err: any) {
                    setLocalError(err?.message || "Ștergerea logo-ului a eșuat.");
                  }
                }}
                className="h-[40px] sm:h-7 w-[40px] sm:w-7 rounded-md border border-gray-200 bg-white hover:bg-red-50 hover:border-red-200 text-gray-500 hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                title={`Șterge ${title}`}
                aria-label={`Șterge ${title}`}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg,image/gif"
        onChange={handleFileInputChange}
        className="hidden"
      />

      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative rounded-lg border-2 border-dashed transition-all overflow-hidden min-h-[144px] flex flex-col items-center justify-center p-4 ${
          isDraggingFile
            ? "border-brand-gold bg-brand-gold/10"
            : logoUrl
              ? "border-gray-200 bg-transparency-grid"
              : "border-gray-200 bg-gray-50/70 hover:border-brand-gold/60 hover:bg-gray-50"
        }`}
      >
        {isBusy ? (
          <div className="flex flex-col items-center gap-2 py-4 text-[13px] sm:text-xs text-gray-600">
            <Loader2 size={20} className="animate-spin text-brand-gold" />
            <span>{isRemoving ? "Se elimină logo-ul..." : "Se încarcă și se păstrează transparența..."}</span>
          </div>
        ) : logoUrl ? (
          <div className="w-full h-28 flex items-center justify-center relative">
            <img
              src={logoUrl}
              alt={title}
              className="max-h-24 max-w-full object-contain select-none"
              draggable={false}
              referrerPolicy="no-referrer"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-brand-gold shadow-2xs">
              <ImagePlus size={18} />
            </div>
            <div className="space-y-0.5">
              <p className="text-[13px] sm:text-xs font-medium text-brand-navy">
                Trageți imaginea aici (Drag & Drop)
              </p>
              <p className="text-[13px] sm:text-[11px] text-gray-500">
                PNG / WebP cu transparență sau semi-transparență • max. 10 MB
              </p>
            </div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="h-[44px] sm:h-8 px-3 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md text-[13px] sm:text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Plus size={13} className="text-brand-gold" />
              <span>Adaugă logo</span>
            </button>
          </div>
        )}

        {isDraggingFile && (
          <div className="absolute inset-0 bg-brand-navy/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-white pointer-events-none">
            <Upload size={20} className="text-brand-gold" />
            <span className="text-[13px] sm:text-xs font-semibold">Eliberați fișierul pentru încărcare</span>
          </div>
        )}
      </div>

      {localError && (
        <div className="flex items-center gap-1.5 text-[13px] sm:text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
          <AlertCircle size={12} className="shrink-0" />
          <span>{localError}</span>
        </div>
      )}
    </div>
  );
};
