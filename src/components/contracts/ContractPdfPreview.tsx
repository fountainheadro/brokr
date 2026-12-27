import React, { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { Loader2, Move, Trash2, PenTool, FileWarning } from "lucide-react";
import {
  SIGNER_SLOT_COLORS,
  type ContractSignatureField,
  type SignerSlotIndex,
} from "../../types/contracts";

// Bundle worker via Vite URL resolution (zero external CDN dependency)
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export interface ContractPdfPreviewProps {
  pdfBase64: string | null;
  loading?: boolean;
  /** Optional interactive editor mode (Agency Admin template configuration) */
  editable?: boolean;
  signatureFields?: ContractSignatureField[];
  activeSignerSlot?: SignerSlotIndex;
  activeSignerLabel?: string;
  selectedFieldId?: string | null;
  onSelectField?: (fieldId: string | null) => void;
  onChangeFields?: (next: ContractSignatureField[]) => void;
  /** Optional highlight mode for Public Signing Page */
  highlightSignerIndex?: SignerSlotIndex | null;
  /** Show interactive overlay boxes even when not editable */
  showOverlayMarkers?: boolean;
  /** Restrict max width of pages */
  maxPageWidthClass?: string;
  /** Fit each page to 100% of available container height (used by TemplatePreviewDrawer) */
  fitPageHeight?: boolean;
  /** Measured inner dimensions of the scroll container when fitPageHeight is enabled */
  availableSize?: { width: number; height: number } | null;
  /** Callback reporting rendered PDF page count and widest page aspect ratio (width / height) */
  onPagesMetadata?: (meta: { pageCount: number; maxAspectRatio: number }) => void;
}

interface RenderedPageImage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

type DragAction =
  | {
      mode: "move";
      fieldId: string;
      pageEl: HTMLDivElement;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      widthPct: number;
      heightPct: number;
    }
  | {
      mode: "resize";
      fieldId: string;
      pageEl: HTMLDivElement;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
      xPct: number;
      yPct: number;
    };

export const ContractPdfPreview: React.FC<ContractPdfPreviewProps> = ({
  pdfBase64,
  loading = false,
  editable = false,
  signatureFields = [],
  activeSignerSlot = 1,
  activeSignerLabel,
  selectedFieldId = null,
  onSelectField,
  onChangeFields,
  highlightSignerIndex = null,
  showOverlayMarkers = false,
  maxPageWidthClass = "max-w-[760px]",
  fitPageHeight = false,
  availableSize = null,
  onPagesMetadata,
}) => {
  const [pages, setPages] = useState<RenderedPageImage[]>([]);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const dragRef = useRef<DragAction | null>(null);
  const fieldsRef = useRef<ContractSignatureField[]>(signatureFields);
  fieldsRef.current = signatureFields;
  const onPagesMetadataRef = useRef(onPagesMetadata);
  onPagesMetadataRef.current = onPagesMetadata;

  useEffect(() => {
    let cancelled = false;
    if (!pdfBase64) {
      setPages([]);
      setRenderError(null);
      return;
    }

    const renderAllPages = async () => {
      setRendering(true);
      setRenderError(null);
      try {
        const binary = atob(pdfBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }

        const loadingTask = pdfjsLib.getDocument({ data: bytes });
        const pdf = await loadingTask.promise;
        const rendered: RenderedPageImage[] = [];

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdf.getPage(pageNum);
          const scale = fitPageHeight ? 2 : 1.65;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext("2d");
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
            rendered.push({
              pageNumber: pageNum,
              dataUrl: canvas.toDataURL("image/png"),
              width: viewport.width,
              height: viewport.height,
            });
          }
        }

        if (!cancelled) {
          setPages(rendered);
          if (rendered.length > 0) {
            const maxAspectRatio = Math.max(
              ...rendered.map((p) => (p.height > 0 ? p.width / p.height : 595.28 / 841.89))
            );
            onPagesMetadataRef.current?.({
              pageCount: rendered.length,
              maxAspectRatio,
            });
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error("[ContractPdfPreview] PDF render failed:", err);
          setRenderError("Nu s-au putut randa paginile PDF.");
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    renderAllPages();
    return () => {
      cancelled = true;
    };
  }, [pdfBase64, fitPageHeight]);

  // Global mouse/touch drag & resize handlers for signature boxes
  useEffect(() => {
    if (!editable || !onChangeFields) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const rect = drag.pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = (e.clientX - drag.startClientX) / rect.width;
      const dyPct = (e.clientY - drag.startClientY) / rect.height;

      const updated = fieldsRef.current.map((f) => {
        if (f.id !== drag.fieldId) return f;
        if (drag.mode === "move") {
          const nextX = Math.max(0.01, Math.min(0.99 - drag.widthPct, drag.origX + dxPct));
          const nextY = Math.max(0.01, Math.min(0.99 - drag.heightPct, drag.origY + dyPct));
          return {
            ...f,
            xPct: Number(nextX.toFixed(4)),
            yPct: Number(nextY.toFixed(4)),
          };
        } else {
          const nextW = Math.max(0.12, Math.min(0.98 - drag.xPct, drag.origW + dxPct));
          const nextH = Math.max(0.045, Math.min(0.98 - drag.yPct, drag.origH + dyPct));
          return {
            ...f,
            widthPct: Number(nextW.toFixed(4)),
            heightPct: Number(nextH.toFixed(4)),
          };
        }
      });
      onChangeFields(updated);
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [editable, onChangeFields]);

  const handlePageClick = (
    e: React.MouseEvent<HTMLDivElement>,
    pageNumber: number
  ) => {
    if (!editable || !onChangeFields) return;
    // Ignore clicks originating inside an existing signature box
    if ((e.target as HTMLElement).closest("[data-sig-box='true']")) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const defaultW = 0.28;
    const defaultH = 0.085;
    const clickXPct = (e.clientX - rect.left) / rect.width;
    const clickYPct = (e.clientY - rect.top) / rect.height;

    const xPct = Math.max(0.02, Math.min(0.98 - defaultW, clickXPct - defaultW / 2));
    const yPct = Math.max(0.02, Math.min(0.98 - defaultH, clickYPct - defaultH / 2));

    const newField: ContractSignatureField = {
      id: `sig-${activeSignerSlot}-${Date.now()}`,
      signerIndex: activeSignerSlot,
      label: activeSignerLabel?.trim() || `Semnatar ${activeSignerSlot}`,
      pageNumber,
      xPct: Number(xPct.toFixed(4)),
      yPct: Number(yPct.toFixed(4)),
      widthPct: defaultW,
      heightPct: defaultH,
    };

    onChangeFields([...signatureFields, newField]);
    onSelectField?.(newField.id);
  };

  if (loading || rendering) {
    return (
      <div
        className={`flex flex-col items-center justify-center text-gray-500 gap-2.5 ${
          fitPageHeight ? "h-full min-h-[240px] px-4" : "py-16"
        }`}
      >
        <Loader2 size={24} className="animate-spin text-brand-gold" />
        <span className="text-[12px] sm:text-xs font-medium text-center">
          Se randează paginile documentului PDF...
        </span>
      </div>
    );
  }

  if (renderError) {
    return (
      <div
        className={`flex flex-col items-center justify-center text-center px-4 ${
          fitPageHeight ? "h-full min-h-[240px]" : "py-14"
        }`}
      >
        <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center mb-2">
          <FileWarning size={18} />
        </div>
        <p className="text-[12px] sm:text-xs text-gray-600">{renderError}</p>
      </div>
    );
  }

  if (pages.length === 0) {
    return (
      <div
        className={`flex flex-col items-center justify-center text-center px-4 text-gray-400 ${
          fitPageHeight ? "h-full min-h-[240px]" : "py-16"
        }`}
      >
        <p className="text-[12px] sm:text-xs">Nu există pagini disponibile pentru previzualizare.</p>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center w-full select-none ${
        fitPageHeight ? "gap-3" : "gap-5"
      }`}
    >
      {pages.map((page) => {
        const pageFields = signatureFields.filter((f) => f.pageNumber === page.pageNumber);

        let fittedStyle: React.CSSProperties;
        if (fitPageHeight && availableSize && availableSize.height > 0 && availableSize.width > 0) {
          const scale = Math.min(
            availableSize.height / page.height,
            availableSize.width / page.width
          );
          fittedStyle = {
            width: `${Math.floor(page.width * scale)}px`,
            height: `${Math.floor(page.height * scale)}px`,
          };
        } else {
          fittedStyle = { aspectRatio: `${page.width} / ${page.height}` };
        }

        return (
          <div
            key={page.pageNumber}
            className={fitPageHeight ? "shrink-0 flex justify-center w-full" : `w-full ${maxPageWidthClass}`}
          >
            {!fitPageHeight && (
              <div className="flex items-center justify-between mb-1.5 px-1">
                <span className="text-[12px] sm:text-[11px] font-medium text-gray-500">
                  Pagina {page.pageNumber} din {pages.length}
                </span>
                {editable && (
                  <span className="text-[12px] sm:text-[11px] text-[#8B6B3F]">
                    Click oriunde pe pagină pentru a plasa caseta pentru Semnatar {activeSignerSlot}
                  </span>
                )}
              </div>
            )}

            <div
              onClick={(e) => handlePageClick(e, page.pageNumber)}
              className={`relative bg-white overflow-hidden ${
                fitPageHeight
                  ? "shrink-0 shadow-xs ring-1 ring-inset ring-gray-200/80"
                  : "w-full rounded-lg border border-gray-200 shadow-sm"
              } ${editable ? "cursor-crosshair" : ""}`}
              style={fittedStyle}
            >
              <img
                src={page.dataUrl}
                alt={`Pagina ${page.pageNumber}`}
                draggable={false}
                className="w-full h-full object-contain block pointer-events-none"
              />

              {fitPageHeight && pages.length > 1 && (
                <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded bg-brand-navy/75 text-white text-[11px] sm:text-[10px] font-medium tabular-nums backdrop-blur-xs">
                  {page.pageNumber} / {pages.length}
                </span>
              )}

              {(editable || showOverlayMarkers || highlightSignerIndex !== null) &&
                pageFields.map((field) => {
                  const palette = SIGNER_SLOT_COLORS[field.signerIndex] || SIGNER_SLOT_COLORS[1];
                  const isSelected = editable && selectedFieldId === field.id;
                  const isHighlighted = highlightSignerIndex === field.signerIndex;

                  return (
                    <div
                      key={field.id}
                      data-sig-box="true"
                      onPointerDown={(e) => {
                        if (!editable) return;
                        if ((e.target as HTMLElement).closest("[data-sig-control='true']")) return;
                        e.stopPropagation();
                        onSelectField?.(field.id);
                        const pageEl = (e.currentTarget.parentElement as HTMLDivElement) || null;
                        if (!pageEl) return;
                        dragRef.current = {
                          mode: "move",
                          fieldId: field.id,
                          pageEl,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: field.xPct,
                          origY: field.yPct,
                          widthPct: field.widthPct,
                          heightPct: field.heightPct,
                        };
                      }}
                      style={{
                        left: `${field.xPct * 100}%`,
                        top: `${field.yPct * 100}%`,
                        width: `${field.widthPct * 100}%`,
                        height: `${field.heightPct * 100}%`,
                      }}
                      className={`absolute rounded-md border-2 transition-shadow flex flex-col justify-between p-1.5 ${
                        isHighlighted
                          ? "border-brand-gold bg-brand-gold/15 ring-4 ring-brand-gold/25 shadow-md"
                          : `${palette.border} ${palette.bg} border-dashed`
                      } ${isSelected ? "ring-2 ring-brand-gold shadow-md z-20" : "z-10"} ${
                        editable ? "cursor-move" : "pointer-events-none"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] sm:text-[10px] font-semibold truncate ${
                            isHighlighted ? "bg-brand-navy text-white" : palette.badge
                          }`}
                        >
                          {editable && <Move size={9} className="shrink-0 opacity-80" />}
                          {isHighlighted && <PenTool size={9} className="shrink-0 text-brand-gold" />}
                          <span className="truncate">
                            S{field.signerIndex}: {field.label}
                          </span>
                        </span>

                        {editable && onChangeFields && (
                          <button
                            type="button"
                            data-sig-control="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeFields(signatureFields.filter((item) => item.id !== field.id));
                              if (selectedFieldId === field.id) onSelectField?.(null);
                            }}
                            title="Șterge câmp semnătură"
                            className="p-0.5 rounded bg-white/90 text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>

                      <div className="flex items-end justify-between">
                        <span
                          className={`text-[10px] sm:text-[9px] font-medium leading-none ${
                            isHighlighted ? "text-brand-navy font-semibold" : palette.text
                          }`}
                        >
                          {isHighlighted ? "Zona dvs. de semnătură" : "Semnătură electronică"}
                        </span>

                        {editable && (
                          <div
                            data-sig-control="true"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectField?.(field.id);
                              const pageEl =
                                (e.currentTarget.parentElement?.parentElement?.parentElement as HTMLDivElement) ||
                                null;
                              if (!pageEl) return;
                              dragRef.current = {
                                mode: "resize",
                                fieldId: field.id,
                                pageEl,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                origW: field.widthPct,
                                origH: field.heightPct,
                                xPct: field.xPct,
                                yPct: field.yPct,
                              };
                            }}
                            title="Redimensionează caseta"
                            className="w-3.5 h-3.5 rounded-sm bg-brand-navy border border-white cursor-nwse-resize shrink-0 flex items-center justify-center"
                          >
                            <span className="w-1.5 h-1.5 border-r border-b border-brand-gold" />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
