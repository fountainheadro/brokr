import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import {
  PHOTO_ENHANCEMENT_CATEGORIES,
  PhotoEnhancementCategoryDef,
  PhotoEnhancementCategoryId,
  PhotoEnhancementConfig,
  PhotoEnhancementToggleDef,
  PhotoEnhancementToggleId,
  buildDynamicPhotoEnhancementPrompt,
  countEnabledPhotoToggles,
} from "../../core/automation/typ_photo-automation";

export interface CmpPhotoAutomationEditorProps {
  config: PhotoEnhancementConfig;
  onChangeConfig: (next: PhotoEnhancementConfig) => void;
  isDirty: boolean;
  isLoading: boolean;
  isSaving: boolean;
  saveSuccess: boolean;
  error: string | null;
  onSave: (e: React.FormEvent) => void;
  onReset: () => void;
}

interface ToggleSwitchProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (next: boolean) => void;
  size?: "sm" | "md";
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  indeterminate = false,
  disabled = false,
  ariaLabel,
  onChange,
  size = "md",
}) => {
  const isSm = size === "sm";
  const trackClasses = isSm ? "w-8 h-4.5" : "w-10 h-5.5";
  const thumbClasses = isSm ? "w-3.5 h-3.5" : "w-4 h-4";
  const translateClass = checked
    ? isSm
      ? "translate-x-[15px]"
      : "translate-x-[20px]"
    : indeterminate
      ? isSm
        ? "translate-x-[8px]"
        : "translate-x-[10px]"
      : "translate-x-[2px]";

  const bgClass = checked
    ? "bg-brand-navy border-brand-navy"
    : indeterminate
      ? "bg-brand-gold border-brand-gold"
      : "bg-slate-200 border-slate-300";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative inline-flex items-center shrink-0 rounded-full border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${trackClasses} ${bgClass}`}
    >
      <span
        className={`inline-block rounded-full bg-white shadow-xs transition-transform ${thumbClasses} ${translateClass}`}
      />
    </button>
  );
};

function groupItemsBySubGroup(
  items: readonly PhotoEnhancementToggleDef[]
): Array<{ subGroup: string | null; items: PhotoEnhancementToggleDef[] }> {
  const groups: Array<{ subGroup: string | null; items: PhotoEnhancementToggleDef[] }> = [];
  const map = new Map<string, PhotoEnhancementToggleDef[]>();

  for (const item of items) {
    const key = item.subGroup || "__default__";
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
      groups.push({ subGroup: item.subGroup || null, items: list });
    }
    list.push(item);
  }
  return groups;
}

export const CmpPhotoAutomationEditor: React.FC<CmpPhotoAutomationEditorProps> = ({
  config,
  onChangeConfig,
  isDirty,
  isLoading,
  isSaving,
  saveSuccess,
  error,
  onSave,
  onReset,
}) => {
  const [expandedCategories, setExpandedCategories] = useState<
    Record<PhotoEnhancementCategoryId, boolean>
  >({
    technical_quality: true,
    lighting_color: true,
    decluttering: true,
    surface_retouching: true,
    structural_aesthetic: false,
  });
  const [showPromptPreview, setShowPromptPreview] = useState<boolean>(false);

  const globalCounts = useMemo(() => countEnabledPhotoToggles(config), [config]);
  const promptPreview = useMemo(() => buildDynamicPhotoEnhancementPrompt(config), [config]);

  const handleToggleItem = (id: PhotoEnhancementToggleId, nextVal: boolean) => {
    onChangeConfig({
      ...config,
      toggles: {
        ...config.toggles,
        [id]: nextVal,
      },
    });
  };

  const handleToggleCategory = (cat: PhotoEnhancementCategoryDef, nextVal: boolean) => {
    const updatedToggles = { ...config.toggles };
    for (const item of cat.items) {
      updatedToggles[item.id] = nextVal;
    }
    onChangeConfig({
      ...config,
      toggles: updatedToggles,
    });
  };

  const handleToggleSubGroup = (items: readonly PhotoEnhancementToggleDef[], nextVal: boolean) => {
    const updatedToggles = { ...config.toggles };
    for (const item of items) {
      updatedToggles[item.id] = nextVal;
    }
    onChangeConfig({
      ...config,
      toggles: updatedToggles,
    });
  };

  const toggleCategoryExpanded = (catId: PhotoEnhancementCategoryId) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const setAllExpanded = (expanded: boolean) => {
    setExpandedCategories({
      technical_quality: expanded,
      lighting_color: expanded,
      decluttering: expanded,
      surface_retouching: expanded,
      structural_aesthetic: expanded,
    });
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-10 flex items-center justify-center gap-3 text-[14px] sm:text-sm text-gray-500">
        <Loader2 size={18} className="animate-spin text-brand-gold" />
        <span>Se încarcă setările AI pentru fotografii...</span>
      </div>
    );
  }

  return (
    <form onSubmit={onSave} className="space-y-4 font-sans pb-8">
      {/* Top Header & Actions Card */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0">
              <Camera size={19} />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="font-title text-[17px] sm:text-[15px] font-semibold text-brand-navy">
                  Setări Îmbunătățire AI Fotografii
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-brand-navy/5 border border-brand-navy/15 text-brand-navy text-[13px] sm:text-[11px] font-semibold tabular-nums">
                  {globalCounts.enabled} / {globalCounts.total} active
                </span>
                {isDirty && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[13px] sm:text-[11px] font-medium">
                    Modificări nesalvate
                  </span>
                )}
              </div>
              <p className="text-[13px] sm:text-xs text-gray-500 mt-1 max-w-2xl leading-relaxed">
                Configurează exact regulile de retușare, iluminare și curățare de obiecte aplicate
                de AI atunci când echipa îmbunătățește fotografiile din{" "}
                <span className="font-medium text-gray-700">Detalii Proprietate → Fotografii</span>.
                Setările sunt partajate la nivel de agenție.
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAllExpanded(true)}
              className="h-[44px] sm:h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium transition-colors cursor-pointer"
            >
              Extinde tot
            </button>
            <button
              type="button"
              onClick={() => setAllExpanded(false)}
              className="h-[44px] sm:h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-[13px] sm:text-[11px] font-medium transition-colors cursor-pointer"
            >
              Restrânge tot
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={isSaving}
              className="h-[48px] sm:h-9 px-3 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-[13px] sm:text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw size={13} />
              <span>Resetează</span>
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 size={14} className="animate-spin text-brand-gold" />
                  <span>Se salvează...</span>
                </>
              ) : (
                <>
                  <Save size={14} className="text-brand-gold" />
                  <span>Salvează modificările</span>
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[13px] sm:text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saveSuccess && !error && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] sm:text-xs flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>
              Presetul AI pentru fotografii a fost salvat la nivel de agenție și este activ imediat.
            </span>
          </div>
        )}
      </div>

      {/* Category Cards A -> E */}
      <div className="space-y-3">
        {PHOTO_ENHANCEMENT_CATEGORIES.map((category) => {
          const counts = countEnabledPhotoToggles(config, category.id);
          const allOn = counts.enabled === counts.total && counts.total > 0;
          const partialOn = counts.enabled > 0 && counts.enabled < counts.total;
          const isExpanded = Boolean(expandedCategories[category.id]);
          const groupedItems = groupItemsBySubGroup(category.items);
          const isStructuralWarning = category.id === "structural_aesthetic";

          return (
            <div
              key={category.id}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs"
            >
              {/* Collapsible Chapter Header with Master Toggle */}
              <div
                onClick={() => toggleCategoryExpanded(category.id)}
                className="px-5 py-3.5 bg-gray-50/70 hover:bg-gray-50 border-b border-gray-100 flex items-center justify-between gap-4 cursor-pointer select-none transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 text-gray-400 shrink-0">
                    {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </div>
                  <div
                    className={`w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md text-[13px] sm:text-xs font-bold flex items-center justify-center shrink-0 ${
                      allOn || partialOn
                        ? "bg-brand-navy text-brand-gold"
                        : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {category.code}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <h3 className="font-title text-[15px] sm:text-[13px] font-semibold text-brand-navy">
                        {category.title}
                      </h3>
                      <span className="text-[13px] sm:text-[11px] text-gray-400 font-normal">
                        {category.subtitle}
                      </span>
                      {isStructuralWarning && counts.enabled > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[12px] sm:text-[10px] font-medium">
                          Modifică mobilierul / finisajele
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] sm:text-[11px] text-gray-500 mt-0.5 leading-snug">
                      {category.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[13px] sm:text-[11px] font-medium text-gray-500 tabular-nums hidden sm:inline">
                    {counts.enabled} / {counts.total}
                  </span>
                  <ToggleSwitch
                    checked={allOn}
                    indeterminate={partialOn}
                    disabled={isSaving}
                    ariaLabel={`Activează sau dezactivează toate opțiunile din ${category.title}`}
                    onChange={(nextVal) => handleToggleCategory(category, nextVal)}
                  />
                </div>
              </div>

              {/* Sub-Items Body */}
              {isExpanded && (
                <div className="divide-y divide-gray-100">
                  {groupedItems.map((group) => {
                    const groupEnabledCount = group.items.filter(
                      (item) => config.toggles[item.id]
                    ).length;
                    const groupAllOn =
                      groupEnabledCount === group.items.length && group.items.length > 0;
                    const groupPartialOn =
                      groupEnabledCount > 0 && groupEnabledCount < group.items.length;

                    return (
                      <div key={group.subGroup || "default"} className="px-5 py-3 space-y-2">
                        {group.subGroup && (
                          <div className="flex items-center justify-between gap-3 pb-1.5 border-b border-dashed border-gray-200">
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-brand-gold" />
                              <span className="text-[13px] sm:text-[11px] font-semibold uppercase tracking-wider text-brand-navy">
                                {group.subGroup}
                              </span>
                              <span className="text-[12px] sm:text-[10px] text-gray-400 tabular-nums">
                                ({groupEnabledCount}/{group.items.length})
                              </span>
                            </div>
                            <ToggleSwitch
                              size="sm"
                              checked={groupAllOn}
                              indeterminate={groupPartialOn}
                              disabled={isSaving}
                              ariaLabel={`Comută toate opțiunile pentru ${group.subGroup}`}
                              onChange={(nextVal) => handleToggleSubGroup(group.items, nextVal)}
                            />
                          </div>
                        )}

                        <div className="divide-y divide-gray-100/80">
                          {group.items.map((item) => {
                            const isEnabled = Boolean(config.toggles[item.id]);
                            return (
                              <div
                                key={item.id}
                                onClick={() => !isSaving && handleToggleItem(item.id, !isEnabled)}
                                className="py-2.5 flex items-start justify-between gap-4 cursor-pointer group hover:bg-slate-50/70 -mx-2 px-2 rounded-lg transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div
                                    className={`text-[13px] sm:text-xs font-medium transition-colors ${
                                      isEnabled ? "text-brand-navy" : "text-gray-500"
                                    }`}
                                  >
                                    {item.label}
                                  </div>
                                  <p className="text-[13px] sm:text-[11px] text-gray-400 mt-0.5 leading-relaxed">
                                    {item.promptSnippet}
                                  </p>
                                </div>
                                <div className="pt-0.5 shrink-0">
                                  <ToggleSwitch
                                    size="sm"
                                    checked={isEnabled}
                                    disabled={isSaving}
                                    ariaLabel={item.label}
                                    onChange={(nextVal) => handleToggleItem(item.id, nextVal)}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapsible Assembled Prompt Preview */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setShowPromptPreview((prev) => !prev)}
          className="w-full px-5 py-3 bg-gray-50/70 hover:bg-gray-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Code2 size={15} className="text-brand-gold" />
            <span className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              Previzualizare Prompt AI Generat Dinamic
            </span>
            <span className="text-[13px] sm:text-[11px] text-gray-500">
              ({promptPreview.enabledCount} reguli incluse)
            </span>
          </div>
          {showPromptPreview ? (
            <ChevronDown size={15} className="text-gray-400" />
          ) : (
            <ChevronRight size={15} className="text-gray-400" />
          )}
        </button>
        {showPromptPreview && (
          <div className="p-4 bg-brand-navy/[0.02] border-t border-gray-100">
            <pre className="text-[13px] sm:text-[11px] leading-relaxed text-slate-700 whitespace-pre-wrap font-mono bg-white border border-gray-200 rounded-lg p-3.5 max-h-72 overflow-y-auto">
              {promptPreview.prompt}
            </pre>
          </div>
        )}
      </div>

      {/* Bottom Save Footer */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-[13px] sm:text-[11px] text-gray-500">
          <Sparkles size={13} className="text-brand-gold" />
          <span>
            Promptul final este asamblat dinamic pe server din opțiunile active ale agenției.
          </span>
        </div>
        <button
          type="submit"
          disabled={isSaving}
          className="h-[48px] sm:h-9 px-4 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] sm:text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
        >
          {isSaving ? (
            <>
              <Loader2 size={14} className="animate-spin text-brand-gold" />
              <span>Se salvează...</span>
            </>
          ) : (
            <>
              <Save size={14} className="text-brand-gold" />
              <span>Salvează modificările</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
};
