import React from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { getThumbnailImageUrl } from "../../../utils/imageUtils";
import { ProtectedPublicImage } from "../../../components/ProtectedPublicImage";

export interface OrgPropertyPhotoLightboxProps {
  isOpen: boolean;
  images: string[];
  selectedIndex: number;
  displayTitle: string;
  isPublicShared: boolean;
  onClose: () => void;
  onSelectIndex: React.Dispatch<React.SetStateAction<number>>;
  onRefreshPublicProperty?: () => void;
}

export const OrgPropertyPhotoLightbox: React.FC<OrgPropertyPhotoLightboxProps> = React.memo(
  ({
    isOpen,
    images,
    selectedIndex,
    displayTitle,
    isPublicShared,
    onClose,
    onSelectIndex,
    onRefreshPublicProperty,
  }) => {
    if (!isOpen || images.length === 0) return null;

    const safeIndex = Math.min(selectedIndex, images.length - 1);

    return (
      <div className="fixed inset-0 z-[350] bg-black/95 backdrop-blur-md flex flex-col">
        <div className="h-[64px] sm:h-14 px-6 flex items-center justify-between text-white border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-[12px] sm:text-xs font-semibold bg-white/10 px-2 py-1 rounded tabular-nums">
              {safeIndex + 1} / {images.length}
            </span>
            <span className="text-[12px] sm:text-xs text-gray-300 hidden sm:inline truncate max-w-md">
              {displayTitle}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            title="Închide galeria (Esc)"
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex-1 min-h-0 relative flex items-center justify-center p-4">
          {isPublicShared ? (
            <div className="w-full h-full max-w-[90vw] max-h-full">
              <ProtectedPublicImage
                src={getThumbnailImageUrl(images[safeIndex] || images[0], 1280)}
                alt={`${displayTitle} - ${safeIndex + 1}`}
                fit="contain"
                priority="high"
                theme="dark"
                onAuthExpired={onRefreshPublicProperty}
                className="rounded shadow-2xl"
              />
            </div>
          ) : (
            <img
              src={getThumbnailImageUrl(images[safeIndex] || images[0], 1600)}
              alt={`${displayTitle} - ${safeIndex + 1}`}
              decoding="async"
              className="max-h-full max-w-[90vw] object-contain rounded shadow-2xl transition-all"
              referrerPolicy="no-referrer"
            />
          )}

          {images.length > 1 && (
            <button
              type="button"
              onClick={() =>
                onSelectIndex((prev) => (prev <= 0 ? images.length - 1 : prev - 1))
              }
              className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
              title="Fotografia anterioară"
            >
              <ChevronLeft size={24} />
            </button>
          )}

          {images.length > 1 && (
            <button
              type="button"
              onClick={() =>
                onSelectIndex((prev) => (prev >= images.length - 1 ? 0 : prev + 1))
              }
              className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm cursor-pointer"
              title="Următoarea fotografie"
            >
              <ChevronRight size={24} />
            </button>
          )}
        </div>

        <div className="h-20 bg-black/60 border-t border-white/10 px-4 flex items-center justify-start sm:justify-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {images.map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectIndex(idx)}
              className={`relative block w-14 h-12 rounded overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                safeIndex === idx
                  ? "border-brand-gold scale-105"
                  : "border-transparent opacity-50 hover:opacity-100"
              }`}
            >
              {isPublicShared ? (
                <ProtectedPublicImage
                  src={getThumbnailImageUrl(img, 160)}
                  alt={`thumb-${idx}`}
                  fit="cover"
                  lazy={true}
                  theme="dark"
                  onAuthExpired={onRefreshPublicProperty}
                />
              ) : (
                <img
                  src={getThumbnailImageUrl(img, 140)}
                  alt={`thumb-${idx}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }
);

OrgPropertyPhotoLightbox.displayName = "OrgPropertyPhotoLightbox";
