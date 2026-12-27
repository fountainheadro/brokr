import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, FileSignature, Loader2, Search, X } from "lucide-react";
import { getActiveCrmTenantId } from "../../../core/crm/svc_crm-client";
import { contractsService } from "../../../services/contractsService";
import type { GeneratedContract } from "../../../types/contracts";
import { normalizeRoText } from "../../../utils/olxFilterUtils";

export interface SelectedGeneratedContractItem {
  id: string;
  contractCode: string;
  templateName?: string;
  documentType?: string;
  status?: string;
}

const CONTRACT_CACHE_TTL_MS = 60_000;
const generatedContractsCache = new Map<
  string,
  { items: GeneratedContract[]; fetchedAt: number }
>();

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  Semnat: "Semnat",
  "Parțial semnat": "Parțial semnat",
  Trimis: "Trimis",
  Draft: "Ciornă",
};

function normalizeCode(raw?: string): string {
  return String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .toUpperCase();
}

function getContractKey(item: { id?: string; contractCode?: string }): string {
  const code = normalizeCode(item.contractCode);
  return code ? `code:${code}` : item.id ? `id:${item.id}` : "";
}

export interface MolGeneratedContractsPickerProps {
  label?: string;
  selected: SelectedGeneratedContractItem[];
  isEditing: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
  onChange: (next: SelectedGeneratedContractItem[]) => void;
  onContractClick?: (item: SelectedGeneratedContractItem) => void;
}

export const MolGeneratedContractsPicker: React.FC<MolGeneratedContractsPickerProps> = ({
  label = "Contracte generate",
  selected,
  isEditing,
  disabled = false,
  size = "md",
  onChange,
  onContractClick,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [contracts, setContracts] = useState<GeneratedContract[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCompact = size === "sm";
  const labelClass = isCompact
    ? "block text-[13px] sm:text-[11px] leading-4 font-semibold text-gray-700 mb-1 select-none"
    : "text-[14px] sm:text-[12px] leading-4 mb-1 font-semibold text-brand-navy block select-none";

  const tenantId = getActiveCrmTenantId() || "__default__";

  // Lazy bounded load when picker opens
  useEffect(() => {
    if (!isEditing || !isOpen) return;

    const cached = generatedContractsCache.get(tenantId);
    if (cached && Date.now() - cached.fetchedAt < CONTRACT_CACHE_TTL_MS) {
      setContracts(cached.items);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    contractsService
      .listGeneratedContracts()
      .then((items) => {
        if (cancelled) return;
        const safeItems = Array.isArray(items) ? items : [];
        generatedContractsCache.set(tenantId, { items: safeItems, fetchedAt: Date.now() });
        setContracts(safeItems);
      })
      .catch((err) => {
        console.warn("[MolGeneratedContractsPicker] Failed to load generated contracts:", err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEditing, isOpen, tenantId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const selectedKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of selected) {
      const k = getContractKey(item);
      if (k) set.add(k);
    }
    return set;
  }, [selected]);

  const filteredContracts = useMemo(() => {
    const q = normalizeRoText(searchQuery).replace(/^#+/, "").trim();
    if (!q) return contracts.slice(0, 30);

    return contracts
      .filter((c) => {
        const code = normalizeRoText(c.contractCode || "").replace(/^#+/, "");
        const template = normalizeRoText(c.templateName || "");
        const docType = normalizeRoText(c.documentType || "");
        const address = normalizeRoText(c.propertyAddress || "");
        const signers = (c.signers || [])
          .map((s) => normalizeRoText(s.fullName || ""))
          .join(" ");
        return (
          code.includes(q) ||
          template.includes(q) ||
          docType.includes(q) ||
          address.includes(q) ||
          signers.includes(q)
        );
      })
      .slice(0, 30);
  }, [contracts, searchQuery]);

  const toggleContract = (contract: GeneratedContract) => {
    if (disabled) return;
    const key = getContractKey(contract);
    if (!key) return;

    if (selectedKeySet.has(key)) {
      onChange(selected.filter((item) => getContractKey(item) !== key));
      return;
    }

    const nextItem: SelectedGeneratedContractItem = {
      id: contract.id || contract.contractCode,
      contractCode: normalizeCode(contract.contractCode) || contract.id || "",
      templateName: contract.templateName || "",
      documentType: contract.documentType || "",
      status: contract.status || "",
    };
    onChange([...selected, nextItem]);
    setSearchQuery("");
  };

  const removeSelected = (target: SelectedGeneratedContractItem) => {
    if (disabled) return;
    const key = getContractKey(target);
    onChange(selected.filter((item) => getContractKey(item) !== key));
  };

  if (!isEditing) {
    return (
      <div className="min-w-0 font-sans">
        <div className={labelClass}>{label}</div>
        <div className="min-h-[48px] sm:min-h-9 py-[5px] border border-transparent flex flex-wrap items-center gap-1.5">
          {selected.length === 0 ? (
            <span className="inline-flex items-center h-[26px] text-[14px] sm:text-[12px] text-gray-400 font-normal">
              -
            </span>
          ) : (
            selected.map((item) => {
              const code = normalizeCode(item.contractCode) || item.id;
              const statusLabel = item.status ? CONTRACT_STATUS_LABELS[item.status] || item.status : "";
              const tooltip = [code, item.templateName, statusLabel].filter(Boolean).join(" • ");
              const badgeContent = (
                <>
                  <FileSignature size={11} className="text-gray-400 shrink-0" />
                  <span>{code}</span>
                </>
              );

              return onContractClick ? (
                <button
                  key={getContractKey(item) || code}
                  type="button"
                  onClick={() => onContractClick(item)}
                  title={tooltip}
                  className="table-id-badge-interactive"
                >
                  {badgeContent}
                </button>
              ) : (
                <span
                  key={getContractKey(item) || code}
                  title={tooltip}
                  className="table-id-badge"
                >
                  {badgeContent}
                </span>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="min-w-0 relative font-sans">
      <label className={labelClass}>{label}</label>
      <div
        onClick={() => {
          if (disabled) return;
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        className={`${
          isCompact ? "min-h-8 p-1 bg-white" : "min-h-[48px] sm:min-h-9 p-[5px] bg-gray-50/90 hover:bg-gray-100/70"
        } h-auto border border-gray-200 rounded-md focus-within:bg-amber-50/35 focus-within:border-brand-gold flex flex-wrap gap-1 items-center transition-colors ${
          disabled ? "opacity-60 cursor-not-allowed" : "cursor-text"
        }`}
      >
        {selected.map((item) => {
          const code = normalizeCode(item.contractCode) || item.id;
          return (
            <span
              key={getContractKey(item) || code}
              title={item.templateName || code}
              className="inline-flex items-center gap-1 h-[24px] px-2 rounded border border-brand-gold/35 bg-brand-gold/10 text-brand-navy text-[13px] sm:text-[11px] font-medium leading-none tabular-nums"
            >
              <FileSignature size={11} className="text-brand-gold shrink-0" />
              <span>{code}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSelected(item);
                  }}
                  aria-label={`Elimină ${code}`}
                  className="text-gray-400 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </span>
          );
        })}

        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          disabled={disabled}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          placeholder={selected.length === 0 ? "Caută ID contract generat..." : "Adaugă ID..."}
          className="flex-1 min-w-[110px] h-6 px-1 text-[14px] sm:text-[12px] bg-transparent outline-none text-gray-800 placeholder:text-gray-400"
        />
      </div>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
          <div className="px-2.5 py-1.5 bg-gray-50/90 border-b border-gray-100 flex items-center justify-between text-[13px] sm:text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <Search size={11} className="text-brand-gold" />
              <span>Documente generate</span>
            </span>
            {isLoading && <Loader2 size={12} className="animate-spin text-brand-gold" />}
          </div>

          <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-gray-100">
            {isLoading && contracts.length === 0 ? (
              <div className="px-3 py-4 text-center text-[13px] sm:text-[11px] text-gray-500">
                Se încarcă contractele generate...
              </div>
            ) : filteredContracts.length === 0 ? (
              <div className="px-3 py-4 text-center text-[13px] sm:text-[11px] text-gray-500">
                {contracts.length === 0
                  ? "Nu există contracte generate în secțiunea Documente."
                  : "Niciun contract generat nu corespunde căutării."}
              </div>
            ) : (
              filteredContracts.map((contract) => {
                const key = getContractKey(contract);
                const isSelected = selectedKeySet.has(key);
                const code = normalizeCode(contract.contractCode) || contract.id || "-";
                const statusLabel =
                  CONTRACT_STATUS_LABELS[contract.status] || contract.status || "";
                const signerNames = (contract.signers || [])
                  .map((s) => s.fullName)
                  .filter(Boolean)
                  .join(", ");

                return (
                  <button
                    key={contract.id || code}
                    type="button"
                    onClick={() => toggleContract(contract)}
                    className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected ? "bg-brand-gold/10" : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-brand-navy/8 text-brand-navy text-[13px] sm:text-[11px] font-semibold tabular-nums">
                          <FileSignature size={10} className="text-brand-gold shrink-0" />
                          <span>{code}</span>
                        </span>
                        {statusLabel && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[12px] sm:text-[10px] font-medium ${
                              contract.status === "Semnat"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-amber-50 text-amber-700 border border-amber-200"
                            }`}
                          >
                            {statusLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[13px] sm:text-[11px] font-medium text-gray-800 truncate">
                        {contract.templateName || contract.documentType || "Document generat"}
                      </div>
                      {signerNames && (
                        <div className="text-[12px] sm:text-[10px] text-gray-500 truncate">{signerNames}</div>
                      )}
                    </div>

                    <div
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "bg-brand-navy border-brand-navy text-white"
                          : "border-gray-300 bg-white"
                      }`}
                    >
                      {isSelected && <Check size={11} />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
