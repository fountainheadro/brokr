import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileText,
  Globe,
  Loader2,
  Lock,
  MapPin,
  Search,
  Square,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import {
  SEISMIC_RISK_CATEGORY_META,
  type CityH3SeismicRiskDoc,
  type GeoSeismicBuildingItem,
  type GeoSeismicRiskCategory,
} from "../../../../core/geo/typ_h3-grid";
import type {
  PendingSeismicImportState,
  SeismicGeocodeProgress,
  SeismicImportRequest,
} from "../../../../hooks/useGeoGridStudio";
import {
  AtmButton,
  AtmInputText,
  AtmSelect,
  AtmSubmenuTab,
  type AtmSelectOption,
} from "../../../atoms/common";
import { MolFormField } from "../../../molecules/common/mol_form-field";

export interface OrgGeoSeismicRiskPanelProps {
  seismicRisk: CityH3SeismicRiskDoc;
  activeSeismicId: string | null;
  visibleSeismicCategories: Record<GeoSeismicRiskCategory, boolean>;
  isImportingSeismic: boolean;
  isGeocodingSeismic?: boolean;
  seismicGeocodeProgress?: SeismicGeocodeProgress | null;
  pendingSeismicImport: PendingSeismicImportState | null;
  statusMessage?: string | null;
  errorMessage?: string | null;
  onSelectSeismic: (id: string) => void;
  onSelectCategoryFilter: (cat: "all" | GeoSeismicRiskCategory) => void;
  onParseSource: (payload: SeismicImportRequest) => void;
  onApplyPendingImport: (options?: { removeMissing?: boolean }) => void;
  onCancelPendingImport: () => void;
  onGeocodeMissingSeismic?: (options?: { forceRetry?: boolean }) => void;
  onStopSeismicGeocoding?: () => void;
  onToggleLock: (id: string) => void;
  onUpdateCategory: (id: string, category: GeoSeismicRiskCategory) => void;
  onDeleteItem: (id: string) => void;
}

type ImportTabMode = "url" | "file" | "text";

const MAX_CLIENT_UPLOAD_BYTES = 14 * 1024 * 1024;

const CATEGORY_META_BY_ID: Record<
  GeoSeismicRiskCategory,
  (typeof SEISMIC_RISK_CATEGORY_META)[number]
> = Object.fromEntries(SEISMIC_RISK_CATEGORY_META.map((m) => [m.id, m])) as Record<
  GeoSeismicRiskCategory,
  (typeof SEISMIC_RISK_CATEGORY_META)[number]
>;

export const OrgGeoSeismicRiskPanel: React.FC<OrgGeoSeismicRiskPanelProps> = React.memo(
  ({
    seismicRisk,
    activeSeismicId,
    visibleSeismicCategories,
    isImportingSeismic,
    isGeocodingSeismic = false,
    seismicGeocodeProgress = null,
    pendingSeismicImport,
    statusMessage,
    errorMessage,
    onSelectSeismic,
    onSelectCategoryFilter,
    onParseSource,
    onApplyPendingImport,
    onCancelPendingImport,
    onGeocodeMissingSeismic,
    onStopSeismicGeocoding,
    onToggleLock,
    onUpdateCategory,
    onDeleteItem,
  }) => {
    const [importTab, setImportTab] = useState<ImportTabMode>("url");
    const [urlInput, setUrlInput] = useState<string>(seismicRisk.lastSourceUrl || "");
    const [pasteText, setPasteText] = useState<string>("");
    const [selectedFile, setSelectedFile] = useState<{
      name: string;
      size: number;
      mimeType: string;
      base64: string;
    } | null>(null);
    const [fileReadError, setFileReadError] = useState<string | null>(null);
    const [removeMissingChecked, setRemoveMissingChecked] = useState<boolean>(false);
    const [showDiffDetails, setShowDiffDetails] = useState<boolean>(true);
    const [searchText, setSearchText] = useState<string>("");

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const items = seismicRisk.items;
    const geocodedCount = useMemo(
      () =>
        items.filter(
          (i) =>
            typeof i.lat === "number" &&
            typeof i.lng === "number" &&
            Number.isFinite(i.lat) &&
            Number.isFinite(i.lng)
        ).length,
      [items]
    );
    const missingCoordsCount = Math.max(0, items.length - geocodedCount);

    const countsByCat = useMemo(() => {
      const counts: Record<string, number> = {};
      for (const item of items) {
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
      return counts;
    }, [items]);

    const enabledCategoryIds = useMemo(
      () => SEISMIC_RISK_CATEGORY_META.filter((m) => visibleSeismicCategories[m.id]).map((m) => m.id),
      [visibleSeismicCategories]
    );
    const activeSelectValue =
      enabledCategoryIds.length === SEISMIC_RISK_CATEGORY_META.length
        ? "all"
        : enabledCategoryIds.length === 1
          ? enabledCategoryIds[0]
          : "custom";

    const filterSelectOptions = useMemo<AtmSelectOption[]>(() => {
      return [
        { value: "all", label: `Toate (${items.length})` },
        ...(activeSelectValue === "custom"
          ? [{ value: "custom", label: `Selectate (${enabledCategoryIds.length})` }]
          : []),
        ...SEISMIC_RISK_CATEGORY_META.map((m) => ({
          value: m.id,
          label: `${m.shortLabel} (${countsByCat[m.id] || 0})`,
        })),
      ];
    }, [items.length, activeSelectValue, enabledCategoryIds.length, countsByCat]);

    const categorySelectOptions = useMemo<AtmSelectOption[]>(
      () => SEISMIC_RISK_CATEGORY_META.map((m) => ({ value: m.id, label: m.label })),
      []
    );

    const filteredItems = useMemo(() => {
      const q = searchText.trim().toLowerCase();
      const matched = items
        .filter((it) => Boolean(visibleSeismicCategories[it.category]))
        .filter(
          (it) =>
            !q ||
            it.address.toLowerCase().includes(q) ||
            it.category.toLowerCase().includes(q) ||
            (it.sector || "").toLowerCase().includes(q) ||
            (it.yearBuilt || "").includes(q) ||
            (it.notes || "").toLowerCase().includes(q)
        );
      return matched.slice(0, 100);
    }, [items, visibleSeismicCategories, searchText]);

    const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
      setFileReadError(null);
      const file = e.target.files?.[0];
      if (!file) {
        setSelectedFile(null);
        return;
      }
      if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
        setSelectedFile(null);
        setFileReadError("Fișierul depășește limita de 14 MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const base64 = result.includes(",") ? result.slice(result.indexOf(",") + 1) : result;
        setSelectedFile({
          name: file.name,
          size: file.size,
          mimeType: file.type || "application/octet-stream",
          base64,
        });
      };
      reader.onerror = () => {
        setSelectedFile(null);
        setFileReadError("Nu s-a putut citi fișierul selectat.");
      };
      reader.readAsDataURL(file);
    };

    const handleSubmitUrl = (e: React.FormEvent) => {
      e.preventDefault();
      if (!urlInput.trim()) return;
      setRemoveMissingChecked(false);
      onParseSource({ mode: "url", url: urlInput.trim() });
    };

    const handleSubmitFile = (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedFile) return;
      setRemoveMissingChecked(false);
      onParseSource({
        mode: "file",
        fileName: selectedFile.name,
        mimeType: selectedFile.mimeType,
        fileBase64: selectedFile.base64,
      });
    };

    const handleSubmitText = (e: React.FormEvent) => {
      e.preventDefault();
      if (!pasteText.trim()) return;
      setRemoveMissingChecked(false);
      onParseSource({ mode: "text", text: pasteText });
    };

    const formatBytes = (bytes: number) => {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    const pendingDiff = pendingSeismicImport?.diff;
    const hasChangesToApply = Boolean(
      pendingDiff &&
        (pendingDiff.added.length > 0 ||
          pendingDiff.updated.length > 0 ||
          (removeMissingChecked && pendingDiff.removed.length > 0))
    );

    return (
      <>
        {/* Category breakdown quick-filter pills */}
        <div className="flex flex-wrap gap-1 pb-2 border-b border-gray-100">
          <AtmSubmenuTab
            label="Toate"
            count={items.length}
            active={activeSelectValue === "all"}
            onClick={() => onSelectCategoryFilter("all")}
          />
          {SEISMIC_RISK_CATEGORY_META.map((cat) => (
            <AtmSubmenuTab
              key={cat.id}
              label={cat.shortLabel}
              count={countsByCat[cat.id] || 0}
              active={activeSelectValue === cat.id}
              onClick={() => onSelectCategoryFilter(cat.id)}
            />
          ))}
        </div>

        {/* 3-Method Import Card */}
        <div className="p-3 rounded-xl bg-gray-50/80 border border-gray-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] sm:text-xs font-semibold text-brand-navy">
              Import & Actualizare Risc seismic
            </div>
            <span className="text-[11px] sm:text-[10px] text-gray-500">
              {items.length === 0 ? "Import inițial" : "Actualizare cu diferențe"}
            </span>
          </div>

          {/* Method Switcher (1: URL, 2: Upload File, 3: Paste Text) */}
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-gray-200/70">
            <button
              type="button"
              onClick={() => setImportTab("url")}
              className={`h-7 px-1.5 rounded-md text-[12px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                importTab === "url"
                  ? "bg-white text-brand-navy shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Globe size={11} />
              <span className="truncate">URL</span>
            </button>
            <button
              type="button"
              onClick={() => setImportTab("file")}
              className={`h-7 px-1.5 rounded-md text-[12px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                importTab === "file"
                  ? "bg-white text-brand-navy shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Upload size={11} />
              <span className="truncate">Fișier</span>
            </button>
            <button
              type="button"
              onClick={() => setImportTab("text")}
              className={`h-7 px-1.5 rounded-md text-[12px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                importTab === "text"
                  ? "bg-white text-brand-navy shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <ClipboardPaste size={11} />
              <span className="truncate">Text</span>
            </button>
          </div>

          {/* Method 1: External URL (Web Page or PDF) */}
          {importTab === "url" && (
            <form onSubmit={handleSubmitUrl} className="space-y-2">
              <MolFormField label="URL pagină web sau PDF extern">
                <AtmInputText
                  sizeVariant="sm"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onClear={() => setUrlInput("")}
                  placeholder="https://amccrs-pmb.ro/... sau link direct .pdf"
                />
              </MolFormField>
              <div className="text-[11px] sm:text-[10px] text-gray-500 leading-snug">
                Extrage automat tabele din pagini web sau documente PDF publice și compară cu datele
                salvate.
              </div>
              <AtmButton
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isImportingSeismic}
                disabled={!urlInput.trim()}
                leftIcon={<Globe size={12} />}
                className="w-full"
              >
                {isImportingSeismic ? "Se descarcă și procesează..." : "Importă din URL"}
              </AtmButton>
            </form>
          )}

          {/* Method 2: Upload File */}
          {importTab === "file" && (
            <form onSubmit={handleSubmitFile} className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.tsv,.txt,.html,.htm,.json"
                onChange={handleFilePicked}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full p-3 rounded-lg border border-dashed border-gray-300 bg-white hover:border-brand-navy/50 hover:bg-gray-50/80 transition-colors flex flex-col items-center justify-center gap-1 text-center cursor-pointer"
              >
                <FileText size={16} className="text-brand-navy" />
                <span className="text-[12px] sm:text-[11px] font-semibold text-gray-800">
                  {selectedFile ? selectedFile.name : "Alege fișier PDF, CSV, TSV, TXT, HTML sau JSON"}
                </span>
                <span className="text-[11px] sm:text-[10px] text-gray-500">
                  {selectedFile
                    ? `Dimensiune: ${formatBytes(selectedFile.size)} · Click pentru a înlocui`
                    : "Max. 14 MB"}
                </span>
              </button>
              {fileReadError && (
                <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {fileReadError}
                </div>
              )}
              <AtmButton
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isImportingSeismic}
                disabled={!selectedFile}
                leftIcon={<Upload size={12} />}
                className="w-full"
              >
                {isImportingSeismic ? "Se procesează fișierul..." : "Procesează fișier"}
              </AtmButton>
            </form>
          )}

          {/* Method 3: Paste Raw Text / Table */}
          {importTab === "text" && (
            <form onSubmit={handleSubmitText} className="space-y-2">
              <MolFormField label="Lipește text, tabel sau listă de adrese">
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={5}
                  placeholder={
                    "Ex:\nStr. Blănari Nr. 14\tSector 3\tRsI\t1935\tP+4E\nCalea Victoriei Nr. 95\tSector 1\tRsII\t1940\tS+P+7E"
                  }
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-[12px] sm:text-[11px] text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-gold/40 focus:border-brand-navy resize-y"
                />
              </MolFormField>
              <AtmButton
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isImportingSeismic}
                disabled={!pasteText.trim()}
                leftIcon={<ClipboardPaste size={12} />}
                className="w-full"
              >
                {isImportingSeismic ? "Se analizează textul..." : "Procesează text"}
              </AtmButton>
            </form>
          )}

          {seismicRisk.lastImportSummary && !pendingSeismicImport && (
            <div className="pt-1 border-t border-gray-200/80 text-[11px] sm:text-[10px] text-gray-500 leading-snug">
              Ultimul import: {seismicRisk.lastImportSummary}
            </div>
          )}
        </div>

        {/* Discovered PDF Links Helper (when an official HTML page links directly to PDF lists) */}
        {pendingSeismicImport?.discoveredPdfUrls &&
          pendingSeismicImport.discoveredPdfUrls.length > 0 &&
          pendingDiff?.totalParsed === 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
              <div className="text-[12px] sm:text-[11px] font-semibold text-amber-900">
                Fișiere PDF detectate pe pagină:
              </div>
              <div className="space-y-1">
                {pendingSeismicImport.discoveredPdfUrls.map((pdf) => (
                  <button
                    key={pdf.url}
                    type="button"
                    disabled={isImportingSeismic}
                    onClick={() => {
                      setUrlInput(pdf.url);
                      setImportTab("url");
                      onParseSource({ mode: "url", url: pdf.url });
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-white border border-amber-200 hover:border-amber-400 text-[11px] text-brand-navy font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText size={12} className="text-amber-700 shrink-0" />
                    <span className="truncate">{pdf.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Inline Status / Error Feedback */}
        {errorMessage && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[12px] sm:text-[11px] leading-snug">
            {errorMessage}
          </div>
        )}
        {statusMessage && !errorMessage && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] sm:text-[11px] leading-snug">
            {statusMessage}
          </div>
        )}

        {/* Diff Preview & Confirmation Box */}
        {pendingSeismicImport && pendingDiff && pendingDiff.totalParsed > 0 && (
          <div className="p-3 rounded-xl border-2 border-brand-gold bg-brand-gold/5 space-y-2.5 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] sm:text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                  <AlertTriangle size={13} className="text-brand-gold shrink-0" />
                  <span>
                    {pendingDiff.isInitialImport
                      ? "Previzualizare import inițial"
                      : "Diferențe detectate la actualizare"}
                  </span>
                </div>
                <div className="text-[11px] sm:text-[10px] text-gray-500 truncate mt-0.5">
                  Sursă: {pendingSeismicImport.sourceLabel}
                  {typeof pendingSeismicImport.pagesParsed === "number"
                    ? ` · ${pendingSeismicImport.pagesParsed} pag. PDF`
                    : ""}
                </div>
              </div>
              <AtmButton
                type="button"
                variant="icon"
                size="sm"
                onClick={onCancelPendingImport}
                title="Anulează importul"
              >
                <X size={13} />
              </AtmButton>
            </div>

            {/* Diff Summary Counters */}
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="px-2 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-center justify-between">
                <span>Adăugate</span>
                <span className="tabular-nums">+{pendingDiff.added.length}</span>
              </div>
              <div className="px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold flex items-center justify-between">
                <span>Modificate</span>
                <span className="tabular-nums">~{pendingDiff.updated.length}</span>
              </div>
              <div className="px-2 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 font-medium flex items-center justify-between">
                <span>Neschimbate</span>
                <span className="tabular-nums">{pendingDiff.unchangedCount}</span>
              </div>
              <div className="px-2 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 font-medium flex items-center justify-between">
                <span>Absente din sursă</span>
                <span className="tabular-nums">-{pendingDiff.removed.length}</span>
              </div>
            </div>

            {pendingDiff.lockedSkipped.length > 0 && (
              <div className="text-[11px] sm:text-[10px] text-amber-800 bg-amber-50/70 border border-amber-200 rounded-lg px-2 py-1">
                {pendingDiff.lockedSkipped.length} imobile protejate manual (blocate) nu vor fi
                suprascrise.
              </div>
            )}

            {/* Expandable Details */}
            {(pendingDiff.updated.length > 0 || pendingDiff.added.length > 0) && (
              <div className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDiffDetails((v) => !v)}
                  className="w-full px-2.5 py-1.5 bg-gray-50 flex items-center justify-between text-[11px] font-semibold text-gray-700 cursor-pointer"
                >
                  <span>
                    Detalii modificări ({pendingDiff.updated.length} actualizări ·{" "}
                    {pendingDiff.added.length} noi)
                  </span>
                  {showDiffDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {showDiffDetails && (
                  <div className="max-h-44 overflow-y-auto divide-y divide-gray-100 text-[11px]">
                    {pendingDiff.updated.slice(0, 30).map((entry) => (
                      <div key={entry.existing.id} className="px-2.5 py-1.5 space-y-0.5">
                        <div className="font-semibold text-brand-navy truncate">
                          ~ {entry.next.address}
                          {entry.next.sector ? ` (${entry.next.sector})` : ""}
                        </div>
                        {entry.changes.map((ch) => (
                          <div key={ch.field} className="text-[10px] text-amber-800">
                            {ch.label}: <span className="line-through opacity-75">{ch.before}</span>{" "}
                            → <strong>{ch.after}</strong>
                          </div>
                        ))}
                      </div>
                    ))}
                    {pendingDiff.added.slice(0, 25).map((item) => (
                      <div
                        key={item.id}
                        className="px-2.5 py-1 flex items-center justify-between gap-2"
                      >
                        <span className="text-emerald-900 truncate">
                          + {item.address}
                          {item.sector ? ` · ${item.sector}` : ""}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                          {item.category}
                        </span>
                      </div>
                    ))}
                    {pendingDiff.added.length > 25 && (
                      <div className="px-2.5 py-1 text-[10px] text-gray-400 text-center">
                        ...și încă {pendingDiff.added.length - 25} imobile noi
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Opt-in removal of buildings missing from the new source */}
            {!pendingDiff.isInitialImport && pendingDiff.removed.length > 0 && (
              <label className="flex items-start gap-2 text-[11px] text-gray-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={removeMissingChecked}
                  onChange={(e) => setRemoveMissingChecked(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300"
                />
                <span>
                  Elimină și cele <strong>{pendingDiff.removed.length}</strong> imobile absente din
                  noua sursă (altfel rămân păstrate)
                </span>
              </label>
            )}

            <div className="flex items-center gap-1.5 pt-0.5">
              <AtmButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!hasChangesToApply}
                leftIcon={<Check size={12} />}
                onClick={() => onApplyPendingImport({ removeMissing: removeMissingChecked })}
                className="flex-1"
              >
                {hasChangesToApply
                  ? "Aplică în stratul Risc seismic"
                  : "Nicio diferență de aplicat"}
              </AtmButton>
              <AtmButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={onCancelPendingImport}
              >
                Anulează
              </AtmButton>
            </div>
          </div>
        )}

        {/* Search & Filter */}
        <div className="grid grid-cols-12 gap-1.5 items-center">
          <div className="col-span-7">
            <AtmInputText
              sizeVariant="sm"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onClear={() => setSearchText("")}
              leftIcon={<Search size={12} />}
              placeholder="Caută adresă / sector / an..."
            />
          </div>
          <div className="col-span-5">
            <AtmSelect
              sizeVariant="sm"
              value={activeSelectValue}
              onChange={(e) => {
                if (e.target.value !== "custom") {
                  onSelectCategoryFilter(e.target.value as "all" | GeoSeismicRiskCategory);
                }
              }}
              options={filterSelectOptions}
            />
          </div>
        </div>

        {/* Map Geocoding Progress / Trigger Bar */}
        {items.length > 0 && (isGeocodingSeismic || missingCoordsCount > 0) && (
          <div className="p-2.5 rounded-xl border border-gray-200 bg-white space-y-2">
            {isGeocodingSeismic && seismicGeocodeProgress ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-brand-navy flex items-center gap-1.5 min-w-0">
                    <Loader2 size={12} className="animate-spin text-brand-gold shrink-0" />
                    <span className="truncate">
                      Se localizează pe hartă: {seismicGeocodeProgress.processed} /{" "}
                      {seismicGeocodeProgress.total}
                    </span>
                  </span>
                  {onStopSeismicGeocoding && (
                    <button
                      type="button"
                      onClick={onStopSeismicGeocoding}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-semibold shrink-0 cursor-pointer"
                    >
                      <Square size={9} />
                      Oprește
                    </button>
                  )}
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full bg-brand-navy transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (seismicGeocodeProgress.processed /
                            Math.max(1, seismicGeocodeProgress.total)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[10px] text-gray-500 flex items-center justify-between">
                  <span>{geocodedCount} puncte pe hartă</span>
                  <span>+{seismicGeocodeProgress.resolved} găsite acum</span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] text-gray-600 leading-snug min-w-0">
                  <span className="font-semibold text-brand-navy">{missingCoordsCount}</span>{" "}
                  imobile fără coordonate pe hartă
                </div>
                {onGeocodeMissingSeismic && (
                  <AtmButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<MapPin size={11} />}
                    onClick={() => onGeocodeMissingSeismic({ forceRetry: true })}
                    className="shrink-0"
                  >
                    Localizează pe hartă
                  </AtmButton>
                )}
              </div>
            )}
          </div>
        )}

        {/* Stored Seismic Buildings List */}
        <div className="space-y-1.5">
          <div className="text-[13px] sm:text-[11px] font-semibold text-gray-700 flex items-center justify-between gap-2">
            <span>Imobile cu risc seismic ({items.length})</span>
            {items.length > 0 && (
              <span className="text-[11px] sm:text-[10px] font-normal text-gray-500 tabular-nums">
                {geocodedCount} / {items.length} pe hartă
              </span>
            )}
          </div>

          {filteredItems.length === 0 ? (
            <div className="text-[13px] sm:text-[11px] text-gray-500 p-4 rounded-xl border border-dashed border-gray-300 bg-gray-50/40 text-center">
              {items.length === 0
                ? "Niciun imobil adăugat încă în stratul Risc seismic. Importă din URL (pagină web / PDF), încarcă un fișier sau lipește text mai sus."
                : "Niciun imobil nu corespunde filtrului selectat."}
            </div>
          ) : (
            filteredItems.map((item: GeoSeismicBuildingItem) => {
              const meta = CATEGORY_META_BY_ID[item.category] || CATEGORY_META_BY_ID.Necategorizat;
              const isSelected = activeSeismicId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectSeismic(item.id)}
                  className={`p-2 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? "border-brand-navy bg-brand-navy/5 ring-1 ring-brand-navy/25 shadow-2xs"
                      : "border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${meta.badgeBgClass} ${meta.badgeTextClass} ${meta.badgeBorderClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                        <span className="font-semibold text-brand-navy text-[12px] sm:text-[11px] truncate">
                          {item.address}
                        </span>
                      </div>
                      <div className="text-[11px] sm:text-[10px] text-gray-500 truncate mt-0.5 flex items-center gap-1.5">
                        {typeof item.lat === "number" &&
                          typeof item.lng === "number" &&
                          Number.isFinite(item.lat) &&
                          Number.isFinite(item.lng) && (
                            <span
                              className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold shrink-0"
                              title={`Coordonate: ${item.lat}, ${item.lng}`}
                            >
                              <MapPin size={9} />
                              Pin
                            </span>
                          )}
                        <span className="truncate">
                          {[
                            item.bloc ? `Bl. ${item.bloc}` : "",
                            item.corp ? `Corp ${item.corp}` : "",
                            item.sector,
                            item.yearBuilt ? `An ${item.yearBuilt}` : "",
                            item.heightRegime,
                            item.apartments ? `${item.apartments} ap.` : "",
                            item.expertiseYear ? `Exp. ${item.expertiseYear}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Fără detalii suplimentare"}
                        </span>
                      </div>
                      {(item.technicalExpertName || item.previousCategories || item.notes) && (
                        <div className="text-[10px] text-gray-400 truncate mt-0.5">
                          {[
                            item.technicalExpertName ? `Expert: ${item.technicalExpertName}` : "",
                            item.previousCategories ? `Anterior: ${item.previousCategories}` : "",
                            item.notes,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <AtmButton
                        type="button"
                        variant="icon"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLock(item.id);
                        }}
                        title={
                          item.manualLocked
                            ? "Protejat la suprascriere la re-import"
                            : "Blochează împotriva suprascrierii automate"
                        }
                        className={item.manualLocked ? "!text-amber-600 !bg-amber-50" : ""}
                      >
                        {item.manualLocked ? <Lock size={12} /> : <Unlock size={12} />}
                      </AtmButton>
                      <AtmButton
                        type="button"
                        variant="icon"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteItem(item.id);
                        }}
                        title="Șterge imobil"
                        className="hover:!text-rose-600"
                      >
                        <Trash2 size={12} />
                      </AtmButton>
                    </div>
                  </div>

                  {isSelected && (
                    <div
                      className="pt-1.5 border-t border-gray-100 flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[10px] text-gray-500">Clasă risc:</span>
                      <div className="w-44">
                        <AtmSelect
                          sizeVariant="sm"
                          value={item.category}
                          onChange={(e) =>
                            onUpdateCategory(item.id, e.target.value as GeoSeismicRiskCategory)
                          }
                          options={categorySelectOptions}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {items.length > 100 && (
            <div className="text-[11px] sm:text-[10px] text-gray-400 text-center py-1">
              Se afișează primele 100 rezultate. Folosește căutarea sau filtrul pe clasă de risc.
            </div>
          )}
        </div>
      </>
    );
  }
);

OrgGeoSeismicRiskPanel.displayName = "OrgGeoSeismicRiskPanel";
