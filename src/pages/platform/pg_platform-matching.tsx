import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Building2, KeyRound, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../core/auth/ctx_auth";
import type { MatchingScope } from "../../core/matching/typ_matching";
import { matchingConfigService } from "../../services/matchingConfigService";
import { isAbortError } from "../../lib/apiAuth";
import { useMatchingBuilderState } from "../../hooks/useMatchingBuilderState";
import { useMatchingBuilderDnd } from "../../hooks/useMatchingBuilderDnd";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";
import { MolPageSubmenuBar } from "../../ui/molecules/common/mol_page-submenu-bar";
import { MolSubmenuTabs, type SubmenuTabItem } from "../../ui/molecules/common/mol_submenu-tabs";
import { MolConfirmationDialog } from "../../ui/molecules/common/mol_confirmation-dialog";
import { MolMatchingDragGhost } from "../../ui/molecules/matching/mol_matching-drag-ghost";
import { OrgModalBase } from "../../ui/organisms/common/org_modal-base";
import { OrgMatchingBuilderToolbar } from "../../ui/organisms/matching/org_matching-builder-toolbar";
import { OrgMatchingBuilderBoard } from "../../ui/organisms/matching/org_matching-builder-board";

const MATCHING_SCOPE_TABS: ReadonlyArray<SubmenuTabItem<MatchingScope>> = [
  { id: "rent", label: "Închirieri", icon: <KeyRound size={13} /> },
  { id: "sale", label: "Vânzări", icon: <Building2 size={13} /> },
];

export const PgPlatformMatching: React.FC = () => {
  const { user } = useAuth();

  const {
    activeScope,
    setActiveScope,
    activeConfig,
    searchQuery,
    setSearchQuery,
    filterMode,
    setFilterMode,
    sectionRows,
    roundStats,
    summary,
    toggleAttributeEliminatory,
    moveAttributeToRound,
    replaceScopeConfig,
    hydrateAllScopeConfigs,
  } = useMatchingBuilderState("rent");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState<boolean>(false);

  const saveSuccessTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveSuccessTimerRef.current !== null) {
        window.clearTimeout(saveSuccessTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    const controller = new AbortController();
    let active = true;

    const loadConfigs = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const bundles = await matchingConfigService.fetchAllConfigs(controller.signal);
        if (!active) return;
        hydrateAllScopeConfigs(bundles);
      } catch (err: unknown) {
        if (!active || controller.signal.aborted || isAbortError(err)) return;
        const message =
          err instanceof Error
            ? err.message
            : "Nu am putut încărca configurațiile de Matching din server.";
        setLoadError(message);
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void loadConfigs();
    return () => {
      active = false;
      controller.abort();
    };
  }, [user?.uid, reloadTick, hydrateAllScopeConfigs]);

  const handleSelectScope = useCallback(
    (nextScope: MatchingScope) => {
      setSaveSuccess(false);
      setActiveScope(nextScope);
    },
    [setActiveScope]
  );

  const isInteractionLocked = isLoading || isSaving || isResetting || isResetConfirmOpen;

  const {
    activeDrag,
    draggingAttributeId,
    handleAttributePointerDragStart,
    getCellDropState,
  } = useMatchingBuilderDnd({
    activeScope,
    sectionRows,
    onMoveAttributeToRound: moveAttributeToRound,
    disabled: isInteractionLocked,
  });

  const scopeLabel = activeScope === "rent" ? "Închirieri" : "Vânzări";
  const otherScopeLabel = activeScope === "rent" ? "Vânzări" : "Închirieri";
  const isFiltered = searchQuery.trim().length > 0 || filterMode !== "all";

  const handleReload = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery("");
    setFilterMode("all");
  }, [setFilterMode, setSearchQuery]);

  const handleSave = useCallback(async () => {
    if (isLoading || isSaving || isResetting) return;
    const targetScope = activeScope;
    const targetLabel = targetScope === "rent" ? "Închirieri" : "Vânzări";

    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const bundle = await matchingConfigService.saveScopeConfig(
        targetScope,
        activeConfig.attributes
      );
      replaceScopeConfig(targetScope, bundle.config);
      setSaveSuccess(true);
      if (saveSuccessTimerRef.current !== null) {
        window.clearTimeout(saveSuccessTimerRef.current);
      }
      saveSuccessTimerRef.current = window.setTimeout(() => {
        setSaveSuccess(false);
      }, 3000);
      toast.success(`Configurația Matching pentru ${targetLabel} a fost salvată.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : `Eroare la salvarea configurației Matching (${targetLabel}).`;
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }, [activeConfig.attributes, activeScope, isLoading, isResetting, isSaving, replaceScopeConfig]);

  const handleRequestReset = useCallback(() => {
    if (isLoading || isSaving || isResetting) return;
    setIsResetConfirmOpen(true);
  }, [isLoading, isResetting, isSaving]);

  const handleCancelReset = useCallback(() => {
    if (isResetting) return;
    setIsResetConfirmOpen(false);
  }, [isResetting]);

  const handleConfirmReset = useCallback(async () => {
    if (isResetting) return;
    const targetScope = activeScope;
    const targetLabel = targetScope === "rent" ? "Închirieri" : "Vânzări";

    setIsResetting(true);
    setSaveSuccess(false);
    try {
      const bundle = await matchingConfigService.resetScopeConfig(targetScope);
      replaceScopeConfig(targetScope, bundle.config);
      setIsResetConfirmOpen(false);
      toast.success(
        `Configurația Matching pentru ${targetLabel} a fost resetată la valorile implicite.`
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : `Eroare la resetarea configurației Matching (${targetLabel}).`;
      toast.error(message);
    } finally {
      setIsResetting(false);
    }
  }, [activeScope, isResetting, replaceScopeConfig]);

  const subHeader = (
    <MolPageSubmenuBar
      surface="white"
      leftSlot={
        <MolSubmenuTabs<MatchingScope>
          tabs={MATCHING_SCOPE_TABS}
          activeId={activeScope}
          onSelect={handleSelectScope}
          className="flex items-center gap-1.5"
        />
      }
    />
  );

  return (
    <CmpPlatformLayout title="Matching" subHeader={subHeader}>
      <div className="h-[calc(100vh-148px)] min-h-[560px] flex flex-col gap-4">
        {loadError && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
              <p className="text-[13px] sm:text-xs font-medium text-rose-800 truncate">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={handleReload}
              className="h-[44px] sm:h-8 px-3 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-[13px] sm:text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw size={12} />
              <span>Reîncearcă</span>
            </button>
          </div>
        )}

        <OrgMatchingBuilderToolbar
          scope={activeScope}
          summary={summary}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filterMode={filterMode}
          onFilterModeChange={setFilterMode}
          onRequestReset={handleRequestReset}
          onSave={handleSave}
          isLoading={isLoading}
          isSaving={isSaving}
          isResetting={isResetting}
          saveSuccess={saveSuccess}
        />

        <OrgMatchingBuilderBoard
          scope={activeScope}
          sectionRows={sectionRows}
          roundStats={roundStats}
          isFiltered={isFiltered}
          onResetFilters={handleResetFilters}
          onToggleEliminatory={toggleAttributeEliminatory}
          onAttributePointerDragStart={handleAttributePointerDragStart}
          draggingAttributeId={draggingAttributeId}
          getCellDropState={getCellDropState}
          isLoading={isLoading}
          disabled={isLoading || isSaving || isResetting}
        />
      </div>

      <MolMatchingDragGhost activeDrag={activeDrag} />

      <OrgModalBase
        isOpen={isResetConfirmOpen}
        onClose={handleCancelReset}
        title={`Resetare configurație — ${scopeLabel}`}
        size="sm"
      >
        <MolConfirmationDialog
          title={`Resetezi configurarea Matching pentru ${scopeLabel}?`}
          description={`Toate atributele și bifele eliminatorii pentru ${scopeLabel} vor reveni la structura implicită de sistem (Runda 1 eliminatorii; Runda 2 Categorie, Camere și Mobilare eliminatorii; Rundele 3 și 4 preferențiale) și modificarea va fi salvată imediat. Configurația pentru ${otherScopeLabel} nu va fi afectată.`}
          confirmLabel={isResetting ? "Se resetează..." : `Resetează ${scopeLabel}`}
          cancelLabel="Anulează"
          isDestructive
          isLoading={isResetting}
          onConfirm={handleConfirmReset}
          onCancel={handleCancelReset}
        />
      </OrgModalBase>
    </CmpPlatformLayout>
  );
};
