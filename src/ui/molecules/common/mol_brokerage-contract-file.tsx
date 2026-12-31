import React, { useRef, useState } from "react";
import { Download, FileText, Loader2, Upload, X } from "lucide-react";
import toast from "react-hot-toast";
import { getApiAuthHeaders } from "../../../lib/apiAuth";

const MAX_CONTRACT_FILE_MB = 25;
const ACCEPTED_CONTRACT_EXTENSIONS = ".pdf,.docx,.xlsx,.txt,.csv,.jpg,.jpeg,.png,.webp";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Nu s-a putut citi fișierul selectat."));
    reader.readAsDataURL(file);
  });
}

export interface IntermediereContractFileValue {
  fileUrl: string;
  fileKey: string;
  fileName: string;
}

export interface MolIntermediereContractFileProps {
  label?: string;
  value: IntermediereContractFileValue;
  isEditing: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
  onChange: (next: IntermediereContractFileValue) => void;
}

/**
 * Reusable molecule for uploading, downloading, and replacing brokerage/agency contract files
 * via tenant-isolated document storage endpoints.
 */
export const MolIntermediereContractFile: React.FC<MolIntermediereContractFileProps> = React.memo(
  ({
    label = "Fișier contract",
    value,
    isEditing,
    disabled = false,
    size = "md",
    onChange,
  }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isCompact = size === "sm";
    const labelClass = isCompact
      ? "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none"
      : "text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none";

    const hasFile = Boolean(value.fileName.trim() || value.fileUrl.trim() || value.fileKey.trim());
    const displayName =
      value.fileName.trim() ||
      (value.fileKey ? value.fileKey.split("/").pop() || "Contract atașat" : "Contract atașat");

    const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;

      setError(null);
      if (file.size > MAX_CONTRACT_FILE_MB * 1024 * 1024) {
        const msg = `Fișierul depășește limita maximă de ${MAX_CONTRACT_FILE_MB} MB.`;
        setError(msg);
        toast.error(msg);
        return;
      }

      setIsUploading(true);
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const headers = await getApiAuthHeaders({ "Content-Type": "application/json" });
        const res = await fetch("/api/storage/documents/upload", {
          method: "POST",
          headers,
          body: JSON.stringify({
            dataUrl,
            fileName: file.name,
            mimeType: file.type || undefined,
            documentId: "intermediere_contract",
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || json?.message || "Încărcarea fișierului a eșuat.");
        }

        const objectKey = String(json.data?.metadata?.objectKey || "").trim();
        const downloadUrl = String(
          json.data?.downloadUrl ||
            (objectKey ? `/api/storage/documents/download?key=${encodeURIComponent(objectKey)}` : "")
        ).trim();

        onChange({
          fileUrl: downloadUrl,
          fileKey: objectKey,
          fileName: file.name,
        });
        toast.success("Fișierul contractului a fost încărcat.");
      } catch (err: any) {
        const msg = err?.message || "Eroare la încărcarea fișierului.";
        setError(msg);
        toast.error(msg);
      } finally {
        setIsUploading(false);
      }
    };

    const handleDownload = async () => {
      const url =
        value.fileUrl.trim() ||
        (value.fileKey.trim()
          ? `/api/storage/documents/download?key=${encodeURIComponent(value.fileKey.trim())}`
          : "");
      if (!url || isDownloading) return;

      setIsDownloading(true);
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch(url, { headers, cache: "no-store" });
        if (!res.ok) {
          throw new Error("Fișierul nu a putut fi descărcat.");
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = blobUrl;
        anchor.download = displayName;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } catch (err: any) {
        toast.error(err?.message || "Eroare la descărcarea fișierului.");
      } finally {
        setIsDownloading(false);
      }
    };

    const handleClear = () => {
      setError(null);
      onChange({ fileUrl: "", fileKey: "", fileName: "" });
    };

    if (!isEditing) {
      return (
        <div className="min-w-0 font-sans">
          <div className={labelClass}>{label}</div>
          <div className="min-h-[48px] sm:min-h-9 py-[5px] border border-transparent flex items-center">
            {hasFile ? (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isDownloading}
                title={`Descarcă ${displayName}`}
                className="inline-flex items-center gap-1.5 max-w-full h-[26px] px-2.5 rounded border border-gray-200 bg-gray-50 hover:bg-brand-gold/10 hover:border-brand-gold/50 text-brand-navy text-[13px] sm:text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDownloading ? (
                  <Loader2 size={12} className="animate-spin text-brand-gold shrink-0" />
                ) : (
                  <FileText size={12} className="text-brand-gold shrink-0" />
                )}
                <span className="truncate">{displayName}</span>
                <Download size={11} className="text-gray-400 shrink-0" />
              </button>
            ) : (
              <span className="inline-flex items-center h-[26px] text-[14px] sm:text-[12px] text-gray-400 font-normal">
                -
              </span>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="min-w-0 font-sans">
        <label className={labelClass}>{label}</label>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_CONTRACT_EXTENSIONS}
          onChange={handleFilePicked}
          disabled={disabled || isUploading}
          className="hidden"
        />

        {hasFile ? (
          <div
            className={`w-full ${
              isCompact ? "h-8 px-2" : "min-h-[48px] sm:min-h-9 px-2.5 py-1"
            } rounded-md border border-gray-200 bg-gray-50/90 flex items-center justify-between gap-2`}
          >
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={isDownloading}
              title={`Descarcă ${displayName}`}
              className="flex items-center gap-1.5 min-w-0 text-left text-[14px] sm:text-[12px] text-brand-navy hover:text-brand-gold font-medium transition-colors cursor-pointer"
            >
              {isDownloading ? (
                <Loader2 size={13} className="animate-spin text-brand-gold shrink-0" />
              ) : (
                <FileText size={13} className="text-brand-gold shrink-0" />
              )}
              <span className="truncate">{displayName}</span>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={disabled || isUploading}
                onClick={() => inputRef.current?.click()}
                title="Schimbă fișierul"
                className="h-6 px-1.5 rounded border border-gray-200 bg-white hover:border-brand-gold text-[13px] sm:text-[11px] font-medium text-gray-600 hover:text-brand-navy transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
              >
                {isUploading ? (
                  <Loader2 size={11} className="animate-spin text-brand-gold" />
                ) : (
                  <Upload size={11} />
                )}
                <span>Schimbă</span>
              </button>
              <button
                type="button"
                disabled={disabled || isUploading}
                onClick={handleClear}
                title="Elimină fișierul"
                aria-label="Elimină fișierul"
                className="h-6 w-6 rounded hover:bg-rose-50 text-gray-400 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => inputRef.current?.click()}
            className={`w-full ${
              isCompact ? "h-8 px-2.5 text-[13px] sm:text-xs" : "h-[48px] sm:h-9 px-3 text-[14px] sm:text-[12px]"
            } rounded-md border border-dashed border-gray-300 bg-gray-50/80 hover:bg-amber-50/40 hover:border-brand-gold text-gray-600 hover:text-brand-navy flex items-center justify-center gap-2 font-medium transition-colors cursor-pointer disabled:opacity-60 select-none`}
          >
            {isUploading ? (
              <>
                <Loader2 size={13} className="animate-spin text-brand-gold shrink-0" />
                <span>Se încarcă...</span>
              </>
            ) : (
              <>
                <Upload size={13} className="text-brand-gold shrink-0" />
                <span className="truncate">Selectează fișier contract</span>
              </>
            )}
          </button>
        )}

        {error && <p className="text-[13px] sm:text-[11px] text-rose-600 mt-1">{error}</p>}
      </div>
    );
  }
);

MolIntermediereContractFile.displayName = "MolIntermediereContractFile";
export const MolBrokerageContractFile = MolIntermediereContractFile;
